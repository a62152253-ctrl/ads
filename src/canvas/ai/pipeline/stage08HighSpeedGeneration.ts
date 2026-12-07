import { importChartFromDelimitedData } from '../../connectors/ChartImporter';
import type { BaseElement } from '../../core/types';
import { createElement } from '../../elements/ElementFactory';
import { createSmartElement, getSmartShapeManifest } from '../../smart/coreRegistry';
import { updateElementFrontendCode } from '../../smart/codeBridge';
import { createAgentExecutionContext, executeCanvasToolCall } from '../canvasTools';
import type { InvisibleStagingCanvas, StagingConnectorOptions } from '../staging/StagingCanvas';
import type {
  ComponentAdaptationReport,
  ComponentSelectionReport,
  ExecutionPlan,
  GenerationBatchResult,
  VisualDesignSpec,
} from './types';

/**
 * Stage 08 — High-Speed Canvas Generation (on Invisible Staging Canvas ONLY)
 * Batches frame creation, native/smart element creation, targeted updates, HTML+CSS adaptation attachment,
 * and automatic port-bound connector generation inside staging.
 */
export function runStage08HighSpeedGeneration(options: {
  staging: InvisibleStagingCanvas;
  plan: ExecutionPlan;
  selectionReport: ComponentSelectionReport;
  adaptationReport: ComponentAdaptationReport;
  designSpec: VisualDesignSpec;
}): GenerationBatchResult {
  const { staging, plan, selectionReport, adaptationReport, designSpec } = options;

  const refToElementId: Record<string, string> = {};
  const sectionToFrameId: Record<string, string> = {};
  const edgeRefToElementId: Record<string, string> = {};
  const createdElementIds: string[] = [];
  const updatedElementIds: string[] = [];
  const deletedElementIds: string[] = [];

  if (designSpec.tokens.themeMode !== staging.getTheme()) {
    staging.setTargetTheme(designSpec.tokens.themeMode);
  }

  // Native editable Chart generation path (bars/lines/pies/axes generated from AI chart data)
  if (plan.executionMode === 'chart' && plan.chartSpec) {
    const chartRes = importChartFromDelimitedData(
      plan.chartSpec.csvData,
      plan.chartSpec.kind,
      designSpec.anchorOrigin.x + 28,
      designSpec.anchorOrigin.y + 44,
    );
    const chartGroupId = `grp_chart_${Date.now().toString(36)}`;
    const isDark = designSpec.tokens.themeMode === 'dark';
    const items = chartRes.elements.map((rawEl) => {
      let el = rawEl;
      if (
        isDark &&
        (el.strokeColor === '#0f172a' ||
          el.strokeColor === '#1e293b' ||
          el.strokeColor === '#334155' ||
          el.strokeColor === '#64748b')
      ) {
        el = {
          ...el,
          strokeColor: el.strokeColor === '#64748b' ? '#cbd5e1' : '#f8fafc',
        };
      }
      el = {
        ...el,
        groupIds: [...el.groupIds, chartGroupId],
        customData: {
          ...(el.customData ?? {}),
          chartPrimitive: true,
          chartGroupId,
        },
      };
      return { element: el };
    });

    const chartIds = staging.batchAddElements(items);
    createdElementIds.push(...chartIds);

    if (plan.chartSpec.wrapInFrame !== false && chartIds.length > 0) {
      const frame = staging.wrapGeneratedInFrame(
        chartIds,
        plan.chartSpec.title,
        {
          strokeColor: designSpec.tokens.frameStroke,
          backgroundColor: designSpec.tokens.frameFill,
          padding: 36,
        },
        'sec_chart',
      );
      if (frame) {
        createdElementIds.push(frame.id);
        sectionToFrameId['sec_chart'] = frame.id;
      }
    }

    return {
      refToElementId,
      sectionToFrameId,
      edgeRefToElementId,
      createdElementIds,
      updatedElementIds,
      deletedElementIds,
      batchedOperationCount: staging.getOperationCount(),
      renderCyclesTriggeredOnVisibleCanvas: 0,
    };
  }

  // Direct multi-tool AI plan path inside isolated staging (41 tools: brushes, shapes, masks, knife, bucket, painter, measure, boolean)
  if (plan.executionMode === 'tool_plan' && plan.toolActions && plan.toolActions.length > 0) {
    const execCtx = createAgentExecutionContext({
      elements: staging.getAllElements(true),
      selectedIds: staging.getInitialSelectedIds(),
      camera: staging.getTargetCamera() ?? staging.getInitialCamera(),
      viewportWidth: staging.getViewport().width,
      viewportHeight: staging.getViewport().height,
      theme: staging.getTheme(),
      activeTool: staging.getTargetTool() ?? 'select',
    });

    for (const action of plan.toolActions) {
      if (!action || typeof action.tool !== 'string') continue;
      executeCanvasToolCall(action.tool, action.args ?? {}, execCtx);
    }

    const synced = staging.syncToolExecutionResult({
      elements: execCtx.state.elements,
      selectedIds: execCtx.state.selectedIds,
      theme: execCtx.state.theme,
      activeTool: execCtx.state.activeTool,
      camera: execCtx.state.camera,
      changedTheme: execCtx.changedTheme,
      changedTool: execCtx.changedTool,
      changedCamera: execCtx.changedCamera,
      changedSelection: execCtx.changedSelection,
    });
    createdElementIds.push(...synced.createdIds);
    updatedElementIds.push(...synced.updatedIds);
    deletedElementIds.push(...synced.deletedIds);
    execCtx.refMap.forEach((id, ref) => {
      refToElementId[ref] = id;
    });

    return {
      refToElementId,
      sectionToFrameId,
      edgeRefToElementId,
      createdElementIds,
      updatedElementIds,
      deletedElementIds,
      batchedOperationCount: staging.getOperationCount(),
      renderCyclesTriggeredOnVisibleCanvas: 0,
    };
  }

  // Record existing preserved/update anchor nodes
  for (const node of plan.nodes) {
    if ((node.operation === 'preserve' || node.operation === 'update') && node.existingElementId) {
      refToElementId[node.ref] = node.existingElementId;
    }
  }

  // 1. Batch-create section frames first so child nodes bind cleanly
  const frameItems: Array<{ element: BaseElement; ref?: string }> = [];
  for (const pf of designSpec.frames) {
    const frameEl = createElement({
      type: 'frame',
      x: pf.x,
      y: pf.y,
      width: pf.width,
      height: pf.height,
      name: pf.title,
      text: pf.title,
      strokeColor: pf.strokeColor,
      backgroundColor: pf.backgroundColor,
    });
    frameItems.push({ element: frameEl });
    sectionToFrameId[pf.sectionId] = frameEl.id;
    staging.setSectionFrameId(pf.sectionId, frameEl.id);
  }

  if (frameItems.length > 0) {
    const fIds = staging.batchAddElements(frameItems);
    createdElementIds.push(...fIds);
  }

  const masterFrameId =
    designSpec.frames.length === 1
      ? sectionToFrameId[designSpec.frames[0].sectionId]
      : undefined;

  // Bind preserved editable elements to newly wrapped organize frame when refactor creates a wrapper frame
  if (
    masterFrameId &&
    plan.nodes.length > 0 &&
    plan.nodes.every((n) => n.operation === 'preserve')
  ) {
    const bindUpdates = plan.nodes
      .filter((n) => n.existingElementId)
      .map((n) => ({
        id: n.existingElementId!,
        patch: { frameId: masterFrameId },
      }));
    if (bindUpdates.length > 0) {
      staging.batchUpdateElements(bindUpdates);
      updatedElementIds.push(...bindUpdates.map((u) => u.id));
    }
  }

  // 2. Apply targeted updates/morphs/Code-Edit conversions/deletions on authorized existing nodes if planned
  const updateBatch: Array<{
    id: string;
    dx?: number;
    dy?: number;
    patch?: Partial<BaseElement>;
    smartProps?: Record<string, unknown>;
    frontendCode?: { html?: string; css?: string; enabled?: boolean };
  }> = [];
  const deleteIds: string[] = [];
  for (const node of plan.nodes) {
    if (node.operation === 'update' && node.existingElementId) {
      const existing = staging.getElementById(node.existingElementId);
      if (!existing) continue;
      const rawPatch = { ...(node.updatePatch ?? {}) } as Record<string, unknown>;
      const dx = typeof rawPatch.dx === 'number' ? rawPatch.dx : 0;
      const dy = typeof rawPatch.dy === 'number' ? rawPatch.dy : 0;
      delete rawPatch.dx;
      delete rawPatch.dy;

      const hasSmart = Boolean(
        existing.customData && typeof existing.customData === 'object' && 'smartBlock' in existing.customData,
      );
      const adaptUpd = adaptationReport.adaptations[node.ref];
      const targetSmartManifest = node.preferredShapeId
        ? getSmartShapeManifest(node.preferredShapeId)
        : undefined;
      const prevSmartId = hasSmart
        ? ((existing.customData as { smartBlock?: { shapeId?: string } }).smartBlock?.shapeId ?? undefined)
        : undefined;

      // Support morphing an existing node cleanly to a different Smart Block while keeping ID, coordinates & bindings
      if (targetSmartManifest && node.preferredShapeId && node.preferredShapeId !== prevSmartId) {
        const morphed = createSmartElement(node.preferredShapeId, existing.x, existing.y, {
          width: typeof rawPatch.width === 'number' ? rawPatch.width : Math.max(existing.width, targetSmartManifest.defaultSize.width),
          height: typeof rawPatch.height === 'number' ? rawPatch.height : Math.max(existing.height, targetSmartManifest.defaultSize.height),
          props: {
            title: node.label,
            ...(node.subtitle ? { subtitle: node.subtitle } : {}),
            ...(node.smartPropsPatch ?? {}),
          },
        });
        rawPatch.customData = {
          ...(existing.customData ?? {}),
          ...(morphed.customData ?? {}),
        };
        if (typeof rawPatch.width !== 'number') rawPatch.width = morphed.width;
        if (typeof rawPatch.height !== 'number') rawPatch.height = morphed.height;
      }

      const nextSmartProps: Record<string, unknown> | undefined =
        hasSmart || node.smartPropsPatch
          ? {
              ...(node.smartPropsPatch ?? {}),
              ...(node.label ? { title: node.label } : {}),
              ...(node.subtitle ? { subtitle: node.subtitle } : {}),
            }
          : undefined;

      let nextFrontendCode: { html?: string; css?: string; enabled?: boolean } | undefined;
      if (adaptUpd?.adaptationMode === 'html_css_widget' && adaptUpd.validated && adaptUpd.customHtml) {
        nextFrontendCode = {
          enabled: true,
          html: adaptUpd.customHtml,
          css: adaptUpd.customCss ?? '',
        };
        if (adaptUpd.recommendedSize) {
          if (typeof rawPatch.width !== 'number') {
            rawPatch.width = Math.max(existing.width, adaptUpd.recommendedSize.width);
          }
          if (typeof rawPatch.height !== 'number') {
            rawPatch.height = Math.max(existing.height, adaptUpd.recommendedSize.height);
          }
        }
      } else if (node.customHtml && node.customHtml.trim()) {
        nextFrontendCode = {
          enabled: true,
          html: node.customHtml,
          css: node.customCss ?? '',
        };
      }

      updateBatch.push({
        id: node.existingElementId,
        ...(dx !== 0 ? { dx } : {}),
        ...(dy !== 0 ? { dy } : {}),
        patch: rawPatch as Partial<BaseElement>,
        ...(nextSmartProps ? { smartProps: nextSmartProps } : {}),
        ...(nextFrontendCode ? { frontendCode: nextFrontendCode } : {}),
      });
      updatedElementIds.push(node.existingElementId);
    } else if (node.operation === 'delete' && node.existingElementId) {
      deleteIds.push(node.existingElementId);
    }
  }
  if (updateBatch.length > 0) staging.batchUpdateElements(updateBatch);
  if (deleteIds.length > 0) {
    const removed = staging.batchDeleteElements(deleteIds);
    deletedElementIds.push(...removed);
  }

  // 3. Batch-create all planned new component nodes
  const nodeItems: Array<{ element: BaseElement; ref?: string }> = [];
  const orderedNodes = [...plan.nodes].sort(
    (a, b) => a.layerIndex - b.layerIndex || a.orderInLayer - b.orderInLayer,
  );

  for (const node of orderedNodes) {
    if (node.operation !== 'create') continue;
    const geom = designSpec.nodes[node.ref];
    const sel = selectionReport.selections[node.ref];
    const adapt = adaptationReport.adaptations[node.ref];
    if (!geom || !sel) continue;

    const frameId =
      (node.sectionId ? sectionToFrameId[node.sectionId] : undefined) ??
      masterFrameId ??
      null;

    let el: BaseElement;

    if (sel.matchStrategy === 'sticky_note' || sel.elementType === 'note') {
      const noteText =
        node.subtitle && node.subtitle.trim() && node.subtitle.trim() !== node.label.trim()
          ? `${node.label}\n\n${node.subtitle}`
          : node.label;
      el = createElement({
        type: 'note',
        x: geom.x,
        y: geom.y,
        width: geom.width,
        height: geom.height,
        text: noteText,
        strokeColor: geom.strokeColor,
        backgroundColor: geom.backgroundColor,
        fillStyle: 'solid',
        fontFamily: 'virgil',
        fontSize: geom.fontSize,
        frameId,
      });
    } else if (sel.shapeId && getSmartShapeManifest(sel.shapeId)) {
      const mergedProps = {
        ...sel.selectedProps,
        ...(adapt?.propsPatch ?? {}),
      };
      el = createSmartElement(sel.shapeId, geom.x, geom.y, {
        width: geom.width,
        height: geom.height,
        props: mergedProps,
        style: {
          strokeColor: geom.strokeColor,
          backgroundColor: geom.backgroundColor,
          fillStyle: geom.fillStyle,
          roughness: designSpec.tokens.roughness,
          roundness: geom.roundness,
          fontFamily: geom.fontFamily,
          fontSize: geom.fontSize,
        },
      });
      if (frameId) {
        el = { ...el, frameId };
      }
    } else {
      el = createElement({
        type: sel.elementType,
        x: geom.x,
        y: geom.y,
        width: geom.width,
        height: geom.height,
        text: node.subtitle ? `${node.label}\n${node.subtitle}` : node.label,
        strokeColor: geom.strokeColor,
        backgroundColor: geom.backgroundColor,
        fillStyle: geom.fillStyle,
        strokeWidth: geom.strokeWidth,
        roughness: designSpec.tokens.roughness,
        roundness: geom.roundness,
        fontFamily: geom.fontFamily,
        fontSize: geom.fontSize,
        frameId,
      });
    }

    if (adapt?.adaptationMode === 'html_css_widget' && adapt.validated && adapt.customHtml) {
      el = updateElementFrontendCode(el, {
        enabled: true,
        html: adapt.customHtml,
        css: adapt.customCss ?? '',
      });
      el = {
        ...el,
        width: Math.max(el.width, adapt.recommendedSize?.width ?? el.width),
        height: Math.max(el.height, adapt.recommendedSize?.height ?? el.height),
        customData: {
          ...(el.customData ?? {}),
          isCustomCodeElement: true,
        },
      };
    }

    nodeItems.push({ element: el, ref: node.ref });
    refToElementId[node.ref] = el.id;
  }

  if (nodeItems.length > 0) {
    const nIds = staging.batchAddElements(nodeItems);
    createdElementIds.push(...nIds);
  }

  // 4. Batch-create bound connectors between resolved element IDs
  const connectorSpecs: StagingConnectorOptions[] = [];
  for (const edge of plan.edges) {
    const fromId = refToElementId[edge.fromRef];
    const toId = refToElementId[edge.toRef];
    if (!fromId || !toId || fromId === toId) continue;
    const hint = designSpec.edges[edge.ref];
    const fromFrame = plan.nodes.find((n) => n.ref === edge.fromRef)?.sectionId;
    const resolvedFrameId =
      (fromFrame ? sectionToFrameId[fromFrame] : undefined) ?? masterFrameId ?? null;

    connectorSpecs.push({
      fromId,
      toId,
      label: edge.label,
      type: 'arrow',
      elbowed: hint?.elbowed ?? true,
      dashed: hint?.dashed ?? Boolean(edge.dashed),
      strokeColor: hint?.strokeColor ?? designSpec.tokens.edgePrimary,
      startArrowhead: edge.bidirectional ? 'arrow' : 'none',
      endArrowhead: 'arrow',
      frameId: resolvedFrameId,
      ref: edge.ref,
    });
  }

  const createdEdgeIds = staging.createBoundConnectors(connectorSpecs);
  plan.edges.forEach((edge) => {
    const resolved = staging.getElementIdForRef(edge.ref);
    if (resolved) edgeRefToElementId[edge.ref] = resolved;
  });
  createdElementIds.push(...createdEdgeIds);

  return {
    refToElementId,
    sectionToFrameId,
    edgeRefToElementId,
    createdElementIds,
    updatedElementIds,
    deletedElementIds,
    batchedOperationCount: staging.getOperationCount(),
    renderCyclesTriggeredOnVisibleCanvas: 0,
  };
}
