import { resolveElementOverlaps } from '../../connectors/AutoLayoutEngine';
import { validateAndRepairBindings } from '../../connectors/BindingValidator';
import {
  computeCollisionFreeEdgeLabels,
  routeMultiChannelConnectors,
  routeObstacleAvoidingElbow,
} from '../../connectors/ElbowRouting';
import type { BaseElement, BoundingBox, Point } from '../../core/types';
import { bumpElementVersion } from '../../elements/BaseElement';
import { boundsCenter, getElementBounds, getGroupBounds } from '../../geometry/Bounds';
import { lineIntersectsBox } from '../../geometry/Intersections';
import { getAbsolutePoints } from '../../geometry/LinearGeometry';
import { translateElement } from '../../geometry/TransformGeometry';
import { rerouteElbowConnector, type InvisibleStagingCanvas } from '../staging/StagingCanvas';
import { applyFinalVisualPolishPass } from './visualPolishHeuristics';
import type {
  CanvasContextAnalysis,
  ExecutionPlanUpdateReport,
  LayoutOptimizationReport,
} from './types';

function countEdgeNodeCrossings(elements: BaseElement[]): number {
  const active = elements.filter((e) => !e.isDeleted);
  const nodes = active.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const edges = active.filter(
    (e) =>
      (e.type === 'arrow' || e.type === 'line') &&
      !(e.customData && typeof e.customData === 'object' && (e.customData as { chartPrimitive?: unknown }).chartPrimitive),
  );
  let crossings = 0;

  for (const edge of edges) {
    const pts = getAbsolutePoints(edge);
    if (pts.length < 2) continue;
    const sId = edge.startBinding?.elementId;
    const eId = edge.endBinding?.elementId;
    for (const node of nodes) {
      if (node.id === sId || node.id === eId) continue;
      const nb = getElementBounds(node);
      const shrunk: BoundingBox = {
        x: nb.x + 5,
        y: nb.y + 5,
        width: Math.max(4, nb.width - 10),
        height: Math.max(4, nb.height - 10),
      };
      for (let i = 0; i < pts.length - 1; i += 1) {
        if (lineIntersectsBox(pts[i], pts[i + 1], shrunk)) {
          crossings += 1;
          break;
        }
      }
    }
  }
  return crossings;
}

function separateParallelConnectors(
  elements: BaseElement[],
  generatedIds: Set<string>,
): { elements: BaseElement[]; adjustedCount: number } {
  const edgesByPair = new Map<string, BaseElement[]>();
  for (const el of elements) {
    if (el.isDeleted || !generatedIds.has(el.id)) continue;
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    const a = el.startBinding?.elementId ?? '';
    const b = el.endBinding?.elementId ?? '';
    if (!a || !b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const list = edgesByPair.get(key) ?? [];
    list.push(el);
    edgesByPair.set(key, list);
  }

  let adjustedCount = 0;
  const replacements = new Map<string, BaseElement>();

  for (const group of edgesByPair.values()) {
    if (group.length < 2) continue;
    group.forEach((edge, idx) => {
      const pts = getAbsolutePoints(edge);
      if (pts.length < 2) return;
      const offset = (idx - (group.length - 1) / 2) * 16;
      if (Math.abs(offset) < 1) return;

      const p0 = pts[0];
      const pLast = pts[pts.length - 1];
      const horizontal = Math.abs(pLast.x - p0.x) >= Math.abs(pLast.y - p0.y);

      let newPts: Point[];
      if (pts.length === 2) {
        const midX = (p0.x + pLast.x) / 2;
        const midY = (p0.y + pLast.y) / 2;
        newPts = horizontal
          ? [p0, { x: midX, y: midY + offset }, pLast]
          : [p0, { x: midX + offset, y: midY }, pLast];
      } else {
        newPts = pts.map((pt, i) => {
          if (i === 0 || i === pts.length - 1) return pt;
          return horizontal
            ? { x: pt.x, y: pt.y + offset }
            : { x: pt.x + offset, y: pt.y };
        });
      }

      const origin = newPts[0];
      replacements.set(
        edge.id,
        bumpElementVersion({
          ...edge,
          x: origin.x,
          y: origin.y,
          points: newPts.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
        }),
      );
      adjustedCount += 1;
    });
  }

  if (adjustedCount === 0) return { elements, adjustedCount: 0 };
  return {
    elements: elements.map((el) => replacements.get(el.id) ?? el),
    adjustedCount,
  };
}

/**
 * Stage 15 — Advanced Layout Optimization
 * Performs global alignment, sibling dimension normalization, parallel connector separation,
 * obstacle-avoiding connector routing, accurate frame bounding boxes, overlap elimination,
 * and natural destination canvas fit.
 */
export function runStage15AdvancedLayoutOptimization(options: {
  staging: InvisibleStagingCanvas;
  context: CanvasContextAnalysis;
  planUpdate: ExecutionPlanUpdateReport;
  executionMode?: 'diagram' | 'chart' | 'tool_plan';
}): LayoutOptimizationReport {
  const { staging, context, planUpdate, executionMode } = options;
  if (executionMode === 'tool_plan') {
    return {
      appliedDirectives: [],
      alignedCount: 0,
      resizedToMatchCount: 0,
      reroutedEdgesCount: 0,
      crossingCountBefore: 0,
      crossingCountAfter: 0,
      overlapsRemaining: 0,
      finalGeneratedBounds: staging.getGeneratedBoundingBox(),
      fitsDestinationNaturally: true,
    };
  }
  const appliedDirectives: string[] = [];
  let alignedCount = 0;
  let resizedToMatchCount = 0;
  let reroutedEdgesCount = 0;

  const directives = new Map(
    planUpdate.optimizationDirectives.map((d) => [d.kind, d]),
  );

  const beforeElements = staging.getAllElements(true);
  const crossingCountBefore = countEdgeNodeCrossings(beforeElements);

  const isChartPrim = (el: BaseElement) =>
    Boolean(el.customData && typeof el.customData === 'object' && (el.customData as { chartPrimitive?: unknown }).chartPrimitive);

  // 1. Align rows/columns within 16px tolerance (only if not already clean)
  if (!directives.get('global_align')?.alreadySucceeded) {
    const genNodes = staging
      .getGeneratedElements()
      .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier' && !isChartPrim(e));

    const rowBuckets: BaseElement[][] = [];
    for (const n of genNodes) {
      const bucket = rowBuckets.find((b) => Math.abs(b[0].y - n.y) <= 16);
      if (bucket) bucket.push(n);
      else rowBuckets.push([n]);
    }
    const updates: Array<{ id: string; patch: { y: number } }> = [];
    for (const bucket of rowBuckets) {
      if (bucket.length < 2) continue;
      const minH = Math.min(...bucket.map((e) => e.height));
      const maxH = Math.max(...bucket.map((e) => e.height));
      // Align by centerY only when card heights are similar; otherwise snap clean top edge
      if (maxH - minH <= 24) {
        const avgCenterY = Math.round(
          bucket.reduce((s, e) => s + e.y + e.height / 2, 0) / bucket.length,
        );
        for (const e of bucket) {
          const targetY = Math.round(avgCenterY - e.height / 2);
          if (Math.abs(targetY - e.y) >= 2 && Math.abs(targetY - e.y) <= 18) {
            updates.push({ id: e.id, patch: { y: targetY } });
            alignedCount += 1;
          }
        }
      } else {
        const avgTopY = Math.round(bucket.reduce((s, e) => s + e.y, 0) / bucket.length);
        for (const e of bucket) {
          if (Math.abs(avgTopY - e.y) >= 2 && Math.abs(avgTopY - e.y) <= 16) {
            updates.push({ id: e.id, patch: { y: avgTopY } });
            alignedCount += 1;
          }
        }
      }
    }
    if (updates.length > 0) {
      staging.batchUpdateElements(updates);
      appliedDirectives.push('global_align');
    }
  }

  // 2. Normalize sibling card heights in same row when difference is minor cosmetic drift (< 28px)
  if (!directives.get('normalize_sibling_sizes')?.alreadySucceeded) {
    const genNodes = staging
      .getGeneratedElements()
      .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier' && !isChartPrim(e));

    const rows: BaseElement[][] = [];
    for (const n of genNodes) {
      const r = rows.find((b) => Math.abs((b[0].y + b[0].height / 2) - (n.y + n.height / 2)) <= 24);
      if (r) r.push(n);
      else rows.push([n]);
    }
    const updates: Array<{ id: string; patch: { height: number } }> = [];
    for (const r of rows) {
      if (r.length < 2) continue;
      const maxH = Math.max(...r.map((e) => e.height));
      const minH = Math.min(...r.map((e) => e.height));
      if (maxH - minH > 4 && maxH - minH <= 28) {
        for (const e of r) {
          if (e.height < maxH) {
            updates.push({ id: e.id, patch: { height: maxH } });
            resizedToMatchCount += 1;
          }
        }
      }
    }
    if (updates.length > 0) {
      staging.batchUpdateElements(updates);
      appliedDirectives.push('normalize_sibling_sizes');
    }
  }

  // 3. Ensure zero overlaps among generated elements & preserved user elements
  {
    const preservedSet = new Set(staging.getPreservedIds());
    const preservedSnap = new Map(staging.getPreservedElements().map((e) => [e.id, e]));
    const all = staging.getAllElements(true);
    const resolved = resolveElementOverlaps(all, undefined, 28);
    const preservedNodeBoxes = Array.from(preservedSnap.values())
      .filter((e) => e.type !== 'frame')
      .map((e) => getElementBounds(e));

    const safe = resolved.map((el) => {
      if (preservedSet.has(el.id)) return preservedSnap.get(el.id) ?? el;
      if (staging.isGeneratedId(el.id) && el.type !== 'frame' && el.type !== 'arrow' && el.type !== 'line') {
        let b = getElementBounds(el);
        for (const pb of preservedNodeBoxes) {
          const overlaps = !(
            b.x + b.width + 24 <= pb.x ||
            pb.x + pb.width + 24 <= b.x ||
            b.y + b.height + 24 <= pb.y ||
            pb.y + pb.height + 24 <= b.y
          );
          if (overlaps) {
            const dx = pb.x + pb.width + 36 - b.x;
            b = { ...b, x: b.x + dx };
            el = translateElement(el, dx, 0);
          }
        }
      }
      return el;
    });
    staging.replaceStagingElements(safe);
    appliedDirectives.push('zero_overlap_enforcement');
  }

  // 4. Fit naturally into destination canvas if generated composition collides with preserved scene bounds
  const genBoxNow = staging.getGeneratedBoundingBox();
  let fitsDestinationNaturally = true;
  if (genBoxNow && context.sceneBounds && context.preservedElementIds.length > 0) {
    const sb = context.sceneBounds;
    const collidesPreservedScene = !(
      genBoxNow.x + genBoxNow.width + 28 <= sb.x ||
      sb.x + sb.width + 28 <= genBoxNow.x ||
      genBoxNow.y + genBoxNow.height + 28 <= sb.y ||
      sb.y + sb.height + 28 <= genBoxNow.y
    );

    if (collidesPreservedScene && context.recommendedOrigin.relation !== 'viewport') {
      const shiftX = Math.round(sb.x + sb.width + 72 - genBoxNow.x);
      if (shiftX > 0) {
        const genIds = new Set(staging.getGeneratedIds());
        const shifted = staging.getAllElements(true).map((el) =>
          !el.isDeleted && genIds.has(el.id) ? translateElement(el, shiftX, 0) : el,
        );
        staging.replaceStagingElements(shifted);
        appliedDirectives.push('fit_to_destination');
      }
    }
  }

  // 5 & 6. Recalculate accurate frame bounding boxes AND enforce non-overlapping section frames, then route edges
  {
    const all = staging.getAllElements(true);
    const frameUpdates: Array<{
      id: string;
      patch: { x: number; y: number; width: number; height: number; name?: string };
    }> = [];
    const emptyFrameIds: string[] = [];
    for (const frame of all) {
      if (frame.isDeleted || frame.type !== 'frame' || !staging.isGeneratedId(frame.id)) continue;
      const children = all.filter(
        (c) => !c.isDeleted && c.frameId === frame.id && c.type !== 'frame' && c.type !== 'arrow' && c.type !== 'line',
      );
      const box = getGroupBounds(children);
      if (!box) {
        emptyFrameIds.push(frame.id);
        continue;
      }
      const pad = 38;
      const headerPad = 28;
      frameUpdates.push({
        id: frame.id,
        patch: {
          x: Math.round(box.x - pad),
          y: Math.round(box.y - pad - headerPad),
          width: Math.round(box.width + pad * 2),
          height: Math.round(box.height + pad * 2 + headerPad),
          ...(!(frame.name && frame.name.trim()) ? { name: 'Sekcja' } : {}),
        },
      });
    }
    if (emptyFrameIds.length > 0) {
      staging.batchDeleteElements(emptyFrameIds);
    }
    if (frameUpdates.length > 0) {
      staging.batchUpdateElements(frameUpdates);
      appliedDirectives.push('tighten_frames');
    }

    // Separate any remaining overlapping frames cleanly along X (keeping children together)
    const afterTight = staging.getAllElements(true);
    const genFrames = afterTight
      .filter((f) => !f.isDeleted && f.type === 'frame' && staging.isGeneratedId(f.id))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    if (genFrames.length >= 2) {
      const frameShifts = new Map<string, number>();
      const minGap = 48;
      const curBoxes = genFrames.map((f) => ({ id: f.id, x: f.x, y: f.y, width: f.width, height: f.height }));
      for (let i = 0; i < curBoxes.length; i += 1) {
        for (let j = i + 1; j < curBoxes.length; j += 1) {
          const a = curBoxes[i];
          const b = curBoxes[j];
          const ovX = Math.min(a.x + a.width + minGap, b.x + b.width + minGap) - Math.max(a.x, b.x);
          const ovY = Math.min(a.y + a.height + minGap, b.y + b.height + minGap) - Math.max(a.y, b.y);
          if (ovX > 0 && ovY > 0) {
            const dx = Math.round(a.x + a.width + minGap - b.x);
            if (dx > 0) {
              b.x += dx;
              frameShifts.set(b.id, (frameShifts.get(b.id) ?? 0) + dx);
            }
          }
        }
      }
      if (frameShifts.size > 0) {
        const shiftedAll = afterTight.map((el) => {
          if (el.isDeleted) return el;
          const dx =
            el.type === 'frame'
              ? frameShifts.get(el.id) ?? 0
              : el.frameId
                ? frameShifts.get(el.frameId) ?? 0
                : 0;
          return dx !== 0 ? translateElement(el, dx, 0) : el;
        });
        staging.replaceStagingElements(shiftedAll);
        appliedDirectives.push('separate_frames');
      }
    }
  }

  // Re-route connectors cleanly after final frame/node placement with port spread, obstacle avoidance & parallel lanes
  {
    const all = staging.getAllElements(true);
    const genSet = new Set(staging.getGeneratedIds());
    const rerouted = all.map((el) => {
      if (!el.isDeleted && genSet.has(el.id) && (el.type === 'arrow' || el.type === 'line') && !isChartPrim(el)) {
        reroutedEdgesCount += 1;
        return rerouteElbowConnector(el, all);
      }
      return el;
    });

    const sep = separateParallelConnectors(rerouted, genSet);
    const multiLan = routeMultiChannelConnectors(sep.elements, 18);
    const repaired = validateAndRepairBindings(multiLan);
    staging.replaceStagingElements(computeCollisionFreeEdgeLabels(repaired));
    if (reroutedEdgesCount > 0) appliedDirectives.push('optimize_edge_routing');
    if (sep.adjustedCount > 0) appliedDirectives.push('separate_parallel_edges');
  }

  const polished = applyFinalVisualPolishPass(
    staging.getAllElements(true),
    staging.getGeneratedIds(),
  );
  if (polished.snappedColumnsCount > 0 || polished.fittedFontCount > 0 || polished.paddedFramesCount > 0) {
    staging.replaceStagingElements(polished.elements);
    alignedCount += polished.snappedColumnsCount;
    appliedDirectives.push('visual_polish_typography');
  }

  // Final guaranteed frame separation AFTER visual polish (handles any re-padding cleanly)
  {
    const cur = staging.getAllElements(true);
    const genSet = new Set(staging.getGeneratedIds());
    const minGap = 48;
    const frames = cur
      .filter((f) => !f.isDeleted && f.type === 'frame' && genSet.has(f.id))
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map((f) => ({ id: f.id, x: f.x, y: f.y, width: f.width, height: f.height }));

    if (frames.length >= 2) {
      const accShiftX = new Map<string, number>();
      for (let pass = 0; pass < 6; pass += 1) {
        let changed = false;
        frames.sort((a, b) => a.x - b.x || a.y - b.y);
        for (let i = 0; i < frames.length; i += 1) {
          for (let j = i + 1; j < frames.length; j += 1) {
            const a = frames[i];
            const b = frames[j];
            const ovX = Math.min(a.x + a.width + minGap, b.x + b.width + minGap) - Math.max(a.x, b.x);
            const ovY = Math.min(a.y + a.height + minGap, b.y + b.height + minGap) - Math.max(a.y, b.y);
            if (ovX > 0 && ovY > 0) {
              const dx = Math.max(minGap, Math.round(a.x + a.width + minGap - b.x));
              b.x += dx;
              accShiftX.set(b.id, (accShiftX.get(b.id) ?? 0) + dx);
              changed = true;
            }
          }
        }
        if (!changed) break;
      }

      if (accShiftX.size > 0) {
        let separated = cur.map((el) => {
          if (el.isDeleted) return el;
          const dx =
            el.type === 'frame'
              ? accShiftX.get(el.id) ?? 0
              : el.frameId
                ? accShiftX.get(el.frameId) ?? 0
                : 0;
          return dx !== 0 ? translateElement(el, dx, 0) : el;
        });
        separated = separated.map((el) => {
          if (!el.isDeleted && genSet.has(el.id) && (el.type === 'arrow' || el.type === 'line') && !isChartPrim(el)) {
            return rerouteElbowConnector(el, separated);
          }
          return el;
        });
        const sep = separateParallelConnectors(separated, genSet);
        const multiLan = routeMultiChannelConnectors(sep.elements, 18);
        const repaired = validateAndRepairBindings(multiLan);
        staging.replaceStagingElements(computeCollisionFreeEdgeLabels(repaired));
        appliedDirectives.push('final_frame_separation');
      }
    }
  }

  const afterElements = staging.getAllElements(true);
  const crossingCountAfter = countEdgeNodeCrossings(afterElements);

  // Count remaining overlaps among generated nodes
  const genNodesFinal = staging
    .getGeneratedElements()
    .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier' && !isChartPrim(e));
  let overlapsRemaining = 0;
  for (let i = 0; i < genNodesFinal.length; i += 1) {
    const a = getElementBounds(genNodesFinal[i]);
    for (let j = i + 1; j < genNodesFinal.length; j += 1) {
      const b = getElementBounds(genNodesFinal[j]);
      const ovl = !(
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      );
      if (ovl) overlapsRemaining += 1;
    }
  }

  // Unused imports check guard
  void boundsCenter;
  void routeObstacleAvoidingElbow;

  return {
    appliedDirectives,
    alignedCount,
    resizedToMatchCount,
    reroutedEdgesCount,
    crossingCountBefore,
    crossingCountAfter,
    overlapsRemaining,
    finalGeneratedBounds: staging.getGeneratedBoundingBox(),
    fitsDestinationNaturally,
  };
}
