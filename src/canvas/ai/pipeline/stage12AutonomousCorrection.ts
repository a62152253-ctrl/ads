import { resolveElementOverlaps } from '../../connectors/AutoLayoutEngine';
import { routeMultiChannelConnectors } from '../../connectors/ElbowRouting';
import type { BaseElement } from '../../core/types';
import { bumpElementVersion } from '../../elements/BaseElement';
import { createElement } from '../../elements/ElementFactory';
import { getElementBounds, getGroupBounds } from '../../geometry/Bounds';
import { getFrontendCodePayload } from '../../smart/codeBridge';
import { createSmartElement, getSmartShapeManifest } from '../../smart/coreRegistry';
import { getSmartBlockPayload } from '../../smart/types';
import { validateAndSanitizeHtmlCss } from '../staging/ComponentAdapter';
import { computeContrastRatio } from '../staging/OffscreenInspector';
import { rerouteElbowConnector, type InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type {
  CorrectionExecutionReport,
  CorrectionPlan,
  ExecutionPlan,
} from './types';

/**
 * Stage 12 — Autonomous Correction
 * Executes targeted correction actions inside InvisibleStagingCanvas (including missing node/edge recovery,
 * adaptive text resizing, contrast normalization, parallel channel separation, and checkpointed integrity).
 */
export function runStage12AutonomousCorrection(options: {
  staging: InvisibleStagingCanvas;
  correctionPlan: CorrectionPlan;
  executionPlan: ExecutionPlan;
}): CorrectionExecutionReport {
  const { staging, correctionPlan, executionPlan } = options;
  const modifiedIds = new Set<string>();
  const removedIds = new Set<string>();
  const createdIds = new Set<string>();
  const notes: string[] = [];
  let executedActions = 0;
  let skippedActions = 0;

  let needOverlapPass = false;
  let needBindingRepair = false;
  let needReroutePass = false;
  let needParallelEdgePass = false;
  let needFrameExpandPass = false;
  let needAlignPass = false;

  for (const action of correctionPlan.actions) {
    if (action.targetElementId && !staging.isGeneratedId(action.targetElementId)) {
      if (action.kind !== 'resolve_overlap' && action.kind !== 'expand_frame') {
        skippedActions += 1;
        continue;
      }
    }

    switch (action.kind) {
      case 'create_missing_element': {
        const nodeSpec = executionPlan.nodes.find((n) => n.ref === action.ref);
        if (!nodeSpec) {
          skippedActions += 1;
          break;
        }
        const genBox = staging.getGeneratedBoundingBox();
        const x = genBox ? Math.round(genBox.x + genBox.width + 64) : 160;
        const y = genBox ? Math.round(genBox.y) : 160;
        const el =
          nodeSpec.preferredShapeId && getSmartShapeManifest(nodeSpec.preferredShapeId)
            ? createSmartElement(nodeSpec.preferredShapeId, x, y, {
                props: {
                  title: nodeSpec.label,
                  ...(nodeSpec.subtitle ? { subtitle: nodeSpec.subtitle } : {}),
                },
              })
            : createElement({
                type: nodeSpec.fallbackElementType,
                x,
                y,
                width: 204,
                height: 92,
                text: nodeSpec.label,
              });
        const ids = staging.batchAddElements([{ element: el, ref: nodeSpec.ref }]);
        ids.forEach((id) => createdIds.add(id));
        executedActions += 1;
        needOverlapPass = true;
        notes.push(`Odtworzono brakujący element ${nodeSpec.label}.`);
        break;
      }

      case 'create_missing_edge': {
        const edgeSpec = executionPlan.edges.find((e) => e.ref === action.ref);
        if (!edgeSpec) {
          skippedActions += 1;
          break;
        }
        const fromId =
          staging.getElementIdForRef(edgeSpec.fromRef) ??
          executionPlan.nodes.find((n) => n.ref === edgeSpec.fromRef)?.existingElementId;
        const toId =
          staging.getElementIdForRef(edgeSpec.toRef) ??
          executionPlan.nodes.find((n) => n.ref === edgeSpec.toRef)?.existingElementId;
        if (!fromId || !toId || fromId === toId) {
          skippedActions += 1;
          break;
        }
        const edgeIds = staging.createBoundConnectors([
          {
            fromId,
            toId,
            label: edgeSpec.label,
            type: 'arrow',
            elbowed: edgeSpec.elbowed ?? true,
            dashed: Boolean(edgeSpec.dashed),
            endArrowhead: 'arrow',
            ref: edgeSpec.ref,
          },
        ]);
        edgeIds.forEach((id) => createdIds.add(id));
        executedActions += edgeIds.length > 0 ? 1 : 0;
        needReroutePass = true;
        notes.push(`Odtworzono brakujące połączenie ${edgeSpec.fromRef} -> ${edgeSpec.toRef}.`);
        break;
      }

      case 'resize_to_fit_text': {
        if (!action.targetElementId) {
          skippedActions += 1;
          break;
        }
        const el = staging.getElementById(action.targetElementId);
        if (!el || !staging.isGeneratedId(el.id)) {
          skippedActions += 1;
          break;
        }
        const recW =
          typeof action.params.recommendedWidth === 'number'
            ? Math.max(el.width, Math.min(460, Math.ceil(action.params.recommendedWidth)))
            : Math.ceil(el.width * 1.18);
        const recH =
          typeof action.params.recommendedHeight === 'number'
            ? Math.max(el.height, Math.min(380, Math.ceil(action.params.recommendedHeight)))
            : Math.ceil(el.height * 1.2);
        staging.batchUpdateElements([
          { id: el.id, patch: { width: recW, height: recH } },
        ]);
        modifiedIds.add(el.id);
        executedActions += 1;
        needOverlapPass = true;
        needFrameExpandPass = true;
        needReroutePass = true;
        break;
      }

      case 'fix_contrast': {
        if (!action.targetElementId) {
          skippedActions += 1;
          break;
        }
        const el = staging.getElementById(action.targetElementId);
        if (!el || !staging.isGeneratedId(el.id)) {
          skippedActions += 1;
          break;
        }
        const theme = staging.getTheme();
        const safeBg =
          el.backgroundColor && el.backgroundColor !== 'transparent'
            ? el.backgroundColor
            : theme === 'dark'
              ? '#1e293b'
              : '#ffffff';
        const darkTextRatio = computeContrastRatio('#0f172a', safeBg, theme);
        const lightTextRatio = computeContrastRatio('#f8fafc', safeBg, theme);
        const bestStroke = darkTextRatio >= lightTextRatio ? '#0f172a' : '#f8fafc';
        staging.batchUpdateElements([
          {
            id: el.id,
            patch: { strokeColor: bestStroke, backgroundColor: safeBg, fillStyle: 'solid' },
          },
        ]);
        modifiedIds.add(el.id);
        executedActions += 1;
        break;
      }

      case 'fix_html_css': {
        if (!action.targetElementId) {
          skippedActions += 1;
          break;
        }
        const el = staging.getElementById(action.targetElementId);
        if (!el || !staging.isGeneratedId(el.id)) {
          skippedActions += 1;
          break;
        }
        const payload = getFrontendCodePayload(el);
        if (!payload) {
          skippedActions += 1;
          break;
        }
        const val = validateAndSanitizeHtmlCss(payload.html, payload.css);
        if (val.valid) {
          staging.batchUpdateElements([
            {
              id: el.id,
              frontendCode: {
                enabled: true,
                html: val.sanitizedHtml,
                css: val.sanitizedCss,
              },
            },
          ]);
        } else {
          staging.batchUpdateElements([
            {
              id: el.id,
              frontendCode: { enabled: false, html: '', css: '' },
            },
          ]);
        }
        modifiedIds.add(el.id);
        executedActions += 1;
        break;
      }

      case 'normalize_label': {
        if (!action.targetElementId) {
          skippedActions += 1;
          break;
        }
        const el = staging.getElementById(action.targetElementId);
        if (!el || !staging.isGeneratedId(el.id)) {
          skippedActions += 1;
          break;
        }
        const nextLabel = String(
          action.params.newLabel ?? action.params.defaultLabel ?? 'Component',
        );
        const smart = getSmartBlockPayload(el);
        staging.batchUpdateElements([
          {
            id: el.id,
            patch: { text: nextLabel },
            ...(smart ? { smartProps: { title: nextLabel } } : {}),
          },
        ]);
        modifiedIds.add(el.id);
        executedActions += 1;
        break;
      }

      case 'remove_redundant': {
        if (!action.targetElementId || !staging.isGeneratedId(action.targetElementId)) {
          skippedActions += 1;
          break;
        }
        const del = staging.batchDeleteElements([action.targetElementId]);
        del.forEach((id) => removedIds.add(id));
        executedActions += del.length > 0 ? 1 : 0;
        break;
      }

      case 'resolve_overlap':
        needOverlapPass = true;
        executedActions += 1;
        break;

      case 'repair_binding':
        needBindingRepair = true;
        executedActions += 1;
        break;

      case 'reroute_connector':
        needReroutePass = true;
        executedActions += 1;
        break;

      case 'separate_parallel_edges':
        needParallelEdgePass = true;
        executedActions += 1;
        break;

      case 'expand_frame':
        needFrameExpandPass = true;
        executedActions += 1;
        break;

      case 'align_siblings':
        needAlignPass = true;
        executedActions += 1;
        break;
    }
  }

  // Consolidated geometric passes (never scatter bespoke tool_plan illustrations or multi-layer scenes)
  if (needOverlapPass && executionPlan.executionMode !== 'tool_plan') {
    const allBefore = staging.getAllElements(true);
    const isIllustEl = (el: BaseElement) =>
      Boolean(el.customData && typeof el.customData === 'object' && (el.customData as { illustrationPart?: unknown }).illustrationPart);
    const genNodeIds = staging
      .getGeneratedElements()
      .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier' && !isIllustEl(e))
      .map((e) => e.id);
    if (genNodeIds.length > 0) {
      const resolved = resolveElementOverlaps(allBefore, undefined, 32);
      const preservedSet = new Set(staging.getPreservedIds());
      const preservedSnap = new Map(staging.getPreservedElements().map((e) => [e.id, e]));
      const beforeById = new Map(allBefore.map((e) => [e.id, e]));
      const preservedBounds = Array.from(preservedSnap.values())
        .filter((e) => e.type !== 'frame')
        .map((e) => getElementBounds(e));

      const safeMerged = resolved.map((el) => {
        if (preservedSet.has(el.id)) {
          return preservedSnap.get(el.id) ?? el;
        }
        if (isIllustEl(el)) {
          return beforeById.get(el.id) ?? el;
        }
        if (staging.isGeneratedId(el.id) && el.type !== 'frame' && el.type !== 'arrow' && el.type !== 'line') {
          let b = getElementBounds(el);
          let dxTotal = 0;
          for (const pb of preservedBounds) {
            const overlaps = !(
              b.x + b.width + 28 <= pb.x ||
              pb.x + pb.width + 28 <= b.x ||
              b.y + b.height + 28 <= pb.y ||
              pb.y + pb.height + 28 <= b.y
            );
            if (overlaps) {
              const shiftX = pb.x + pb.width + 36 - b.x;
              dxTotal += shiftX;
              b = { ...b, x: b.x + shiftX };
            }
          }
          if (dxTotal !== 0) {
            modifiedIds.add(el.id);
            return bumpElementVersion({ ...el, x: el.x + dxTotal });
          }
        }
        return el;
      });
      staging.replaceStagingElements(safeMerged);
      needFrameExpandPass = true;
      needReroutePass = true;
    }
  }

  if (needAlignPass) {
    const genNodes = staging
      .getGeneratedElements()
      .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier');
    const rows: BaseElement[][] = [];
    for (const node of genNodes) {
      const targetRow = rows.find((r) => Math.abs(r[0].y - node.y) <= 14);
      if (targetRow) targetRow.push(node);
      else rows.push([node]);
    }
    const updates: Array<{ id: string; patch: { y: number } }> = [];
    for (const r of rows) {
      if (r.length < 2) continue;
      const avgY = Math.round(r.reduce((s, e) => s + e.y, 0) / r.length);
      for (const e of r) {
        if (Math.abs(e.y - avgY) >= 2 && Math.abs(e.y - avgY) <= 14) {
          updates.push({ id: e.id, patch: { y: avgY } });
          modifiedIds.add(e.id);
        }
      }
    }
    if (updates.length > 0) {
      staging.batchUpdateElements(updates);
      needReroutePass = true;
    }
  }

  if (needBindingRepair) {
    staging.repairBindings();
  }

  if (needReroutePass || needParallelEdgePass) {
    let all = staging.getAllElements(true);
    all = all.map((el) => {
      if (!el.isDeleted && staging.isGeneratedId(el.id) && (el.type === 'arrow' || el.type === 'line')) {
        modifiedIds.add(el.id);
        return rerouteElbowConnector(el, all);
      }
      return el;
    });
    if (needParallelEdgePass) {
      all = routeMultiChannelConnectors(all, 16);
    }
    staging.replaceStagingElements(all);
    staging.repairBindings();
  }

  if (needFrameExpandPass) {
    const all = staging.getAllElements(true);
    const updates: Array<{
      id: string;
      patch: { x: number; y: number; width: number; height: number };
    }> = [];
    for (const frame of all) {
      if (frame.isDeleted || frame.type !== 'frame' || !staging.isGeneratedId(frame.id)) continue;
      const children = all.filter(
        (c) => !c.isDeleted && c.frameId === frame.id && c.type !== 'frame',
      );
      const box = getGroupBounds(children);
      if (!box) continue;
      const pad = 34;
      const headerPad = 22;
      updates.push({
        id: frame.id,
        patch: {
          x: Math.round(box.x - pad),
          y: Math.round(box.y - pad - headerPad),
          width: Math.round(box.width + pad * 2),
          height: Math.round(box.height + pad * 2 + headerPad),
        },
      });
      modifiedIds.add(frame.id);
    }
    if (updates.length > 0) {
      staging.batchUpdateElements(updates);
    }
  }

  const integrity = staging.verifyPreservedIntegrity();

  return {
    passNumber: correctionPlan.passNumber,
    executedActions,
    skippedActions,
    modifiedElementIds: Array.from(modifiedIds),
    removedElementIds: Array.from(removedIds),
    createdElementIds: Array.from(createdIds),
    preservedIntegrityOk: integrity.ok,
    notes,
  };
}
