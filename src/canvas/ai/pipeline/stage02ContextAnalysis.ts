import type { BaseElement, BoundingBox } from '../../core/types';
import { getElementBounds, getGroupBounds } from '../../geometry/Bounds';
import { getSmartBlockPayload } from '../../smart/types';
import { recommendDesignTheme } from '../../smart/themesAndPresets';
import { findFreeSpace, formatSpatialContextForAi, getViewportWorldBounds, type AgentCanvasState } from '../canvasTools';
import { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type {
  CanvasContextAnalysis,
  CanvasStyleProfile,
  IntentAnalysisResult,
  VisibleCanvasStateInput,
} from './types';

function pickMode<T>(items: T[], fallback: T): T {
  if (items.length === 0) return fallback;
  const counts = new Map<T, number>();
  let best = items[0];
  let bestCount = 0;
  for (const item of items) {
    const next = (counts.get(item) ?? 0) + 1;
    counts.set(item, next);
    if (next > bestCount) {
      bestCount = next;
      best = item;
    }
  }
  return best;
}

function analyzeStyleProfile(
  activeElements: BaseElement[],
  visibleState: VisibleCanvasStateInput,
): CanvasStyleProfile {
  const shapes = activeElements.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const strokes = shapes.map((e) => e.strokeColor).filter(Boolean);
  const fills = shapes
    .map((e) => e.backgroundColor)
    .filter((bg) => Boolean(bg) && bg !== 'transparent');
  const fonts = shapes
    .map((e) => e.fontFamily)
    .filter(Boolean) as NonNullable<BaseElement['fontFamily']>[];
  const fontSizes = shapes
    .map((e) => e.fontSize)
    .filter((v): v is number => typeof v === 'number');
  const roughnessList = shapes.map((e) => e.roughness);
  const fillStyles = shapes.map((e) => e.fillStyle);
  const strokeWidths = shapes.map((e) => e.strokeWidth);

  const usesSmartBlocks = shapes.some((e) => Boolean(getSmartBlockPayload(e)));
  const usesHtmlWidgets = shapes.some((e) =>
    Boolean((e.customData as { frontendCode?: { enabled?: boolean } } | undefined)?.frontendCode?.enabled),
  );

  const paletteColors = Array.from(new Set([...strokes, ...fills])).slice(0, 12);

  return {
    theme: visibleState.theme,
    dominantStroke: pickMode(strokes, visibleState.theme === 'dark' ? '#e2e8f0' : '#1e293b'),
    dominantFill: pickMode(fills, visibleState.theme === 'dark' ? '#1e293b' : '#ffffff'),
    dominantFontFamily: pickMode(fonts, 'helvetica'),
    dominantFontSize: pickMode(fontSizes, 14),
    dominantRoughness: pickMode(roughnessList, usesSmartBlocks ? 0.35 : 0.6),
    dominantFillStyle: pickMode(fillStyles, 'solid'),
    dominantStrokeWidth: pickMode(strokeWidths, 1.75),
    usesSmartBlocks,
    usesHtmlWidgets,
    paletteColors,
  };
}

/**
 * Stage 02 — Canvas Context Analysis & Isolated Snapshot Creation
 * Inspects visible elements, frames, groups, connections, existing anchor matches,
 * unframed items, theme harmony, and non-colliding free space slots, then initializes InvisibleStagingCanvas.
 */
export function runStage02ContextAnalysis(
  visibleState: VisibleCanvasStateInput,
  intent: IntentAnalysisResult,
): { context: CanvasContextAnalysis; staging: InvisibleStagingCanvas } {
  const promptLow = intent.rawPrompt.toLowerCase();
  const targetTokens = new Set<string>(
    (intent.incrementalDirective?.targets ?? []).map((t) => t.toLowerCase()),
  );
  const matchedMutableIds = visibleState.elements
    .filter((e) => {
      if (e.isDeleted || e.locked) return false;
      const smart = getSmartBlockPayload(e);
      const lbl = String(smart?.props.title ?? e.text ?? e.name ?? '').toLowerCase().trim();
      if (!lbl) return false;
      for (const tgt of targetTokens) {
        if (lbl.includes(tgt) || tgt.includes(lbl)) return true;
      }
      return Boolean(intent.incrementalDirective && promptLow.includes(lbl) && lbl.length >= 3);
    })
    .map((e) => e.id);

  const editableIds =
    intent.editScope === 'organize_existing' || intent.editScope === 'retheme_existing'
      ? visibleState.elements.filter((e) => !e.isDeleted && !e.locked).map((e) => e.id)
      : intent.editScope === 'modify_selected'
        ? Array.from(new Set([...visibleState.selectedIds, ...matchedMutableIds]))
        : matchedMutableIds;

  const staging = new InvisibleStagingCanvas(visibleState, {
    allowedEditablePreservedIds: editableIds,
  });

  const allElements = staging.getAllElements(true);
  const active = allElements.filter((e) => !e.isDeleted);
  const deletedCount = allElements.length - active.length;

  const existingFrames = active
    .filter((e) => e.type === 'frame')
    .map((f) => ({
      id: f.id,
      name: f.name || f.text || 'Frame',
      box: getElementBounds(f),
      childIds: active.filter((c) => c.frameId === f.id && c.id !== f.id).map((c) => c.id),
    }));

  const groupMap = new Map<string, BaseElement[]>();
  for (const el of active) {
    for (const gid of el.groupIds) {
      const list = groupMap.get(gid) ?? [];
      list.push(el);
      groupMap.set(gid, list);
    }
  }
  const existingGroups = Array.from(groupMap.entries()).map(([groupId, members]) => ({
    groupId,
    memberIds: members.map((m) => m.id),
    box: getGroupBounds(members),
  }));

  const existingConnections = active
    .filter((e) => e.type === 'arrow' || e.type === 'line' || e.type === 'bezier')
    .map((c) => ({
      id: c.id,
      fromId: c.startBinding?.elementId ?? null,
      toId: c.endBinding?.elementId ?? null,
      label: c.text || undefined,
    }));

  const existingNodesSummary = active
    .filter((e) => e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier')
    .map((el) => {
      const smart = getSmartBlockPayload(el);
      const label = smart
        ? String(smart.props.title ?? el.text ?? smart.shapeId)
        : (el.text || el.name || el.type).trim();
      return {
        id: el.id,
        type: el.type,
        shapeId: smart?.shapeId,
        label,
        box: getElementBounds(el),
        frameId: el.frameId,
        locked: el.locked,
        selected: visibleState.selectedIds.includes(el.id),
      };
    });

  // Match existing elements mentioned by label or quoted name in prompt
  const promptLower = intent.rawPrompt.toLowerCase();
  const matchedExistingNodeIds = existingNodesSummary
    .filter((node) => {
      if (node.selected) return true;
      const lbl = node.label.trim().toLowerCase();
      if (lbl.length >= 3 && promptLower.includes(lbl)) return true;
      return intent.requestedEntities.some((ent) => lbl.includes(ent.toLowerCase()));
    })
    .map((n) => n.id);

  const unframedNodeIds = active
    .filter((e) => e.type !== 'frame' && !e.frameId)
    .map((e) => e.id);

  const sceneBounds: BoundingBox | null = getGroupBounds(active);
  const viewportBounds = getViewportWorldBounds(
    visibleState.camera,
    visibleState.viewportWidth,
    visibleState.viewportHeight,
  );

  const agentCanvasState: AgentCanvasState = {
    elements: active,
    selectedIds: visibleState.selectedIds,
    camera: visibleState.camera,
    viewportWidth: visibleState.viewportWidth,
    viewportHeight: visibleState.viewportHeight,
    theme: visibleState.theme,
    activeTool: visibleState.activeTool,
  };

  // Scale requested free-space box with prompt complexity so enterprise multi-tier diagrams never land cramped
  const estW = intent.complexity === 'enterprise' ? 920 : intent.complexity === 'complex' ? 760 : 620;
  const estH = intent.complexity === 'enterprise' ? 540 : 420;

  const vpSlot = findFreeSpace(agentCanvasState, estW, estH, { relation: 'viewport' });
  const rightSceneSlot = findFreeSpace(agentCanvasState, estW, estH, { relation: 'right_of_scene' });
  const belowSceneSlot = findFreeSpace(agentCanvasState, estW, estH, { relation: 'below_scene' });
  const hasSel = visibleState.selectedIds.length > 0;
  const rightSelSlot = hasSel
    ? findFreeSpace(agentCanvasState, 460, 320, { relation: 'right_of_selection' })
    : undefined;
  const belowSelSlot = hasSel
    ? findFreeSpace(agentCanvasState, 460, 320, { relation: 'below_selection' })
    : undefined;

  let recommendedOrigin: CanvasContextAnalysis['recommendedOrigin'] = {
    x: vpSlot.x,
    y: vpSlot.y,
    relation: 'viewport',
  };

  if (active.length === 0) {
    recommendedOrigin = {
      x: Math.round(viewportBounds.centerX - Math.round(estW * 0.5)),
      y: Math.round(viewportBounds.centerY - Math.round(estH * 0.45)),
      relation: 'viewport',
    };
  } else if (
    hasSel &&
    rightSelSlot &&
    (intent.editScope === 'modify_selected' || intent.editScope === 'extend_existing')
  ) {
    recommendedOrigin = {
      x: rightSelSlot.x,
      y: rightSelSlot.y,
      relation: 'right_of_selection',
    };
  } else if (/(poniżej|below|pod spodem|under|na dole)/i.test(intent.rawPrompt)) {
    recommendedOrigin = {
      x: belowSceneSlot.x,
      y: belowSceneSlot.y,
      relation: 'below_scene',
    };
  } else if (active.length > 0) {
    recommendedOrigin = {
      x: rightSceneSlot.x,
      y: rightSceneSlot.y,
      relation: 'right_of_scene',
    };
  }

  const styleProfile = analyzeStyleProfile(active, visibleState);
  const recommendedTheme = recommendDesignTheme(
    `${intent.styleHints.requestedThemeId ?? ''} ${intent.rawPrompt} ${intent.diagramType}`,
  );

  const context: CanvasContextAnalysis = {
    watermark: staging.getWatermark(),
    activeCount: active.length,
    deletedCount,
    selectedIds: [...visibleState.selectedIds],
    preservedElementIds: staging.getPreservedIds(),
    existingFrames,
    existingGroups,
    existingConnections,
    existingNodesSummary,
    sceneBounds,
    viewportBounds,
    recommendedOrigin,
    availableSpaceSlots: {
      viewport: vpSlot,
      rightOfScene: rightSceneSlot,
      belowScene: belowSceneSlot,
      rightOfSelection: rightSelSlot,
      belowSelection: belowSelSlot,
    },
    styleProfile,
    existingLabels: existingNodesSummary.map((n) => n.label).filter(Boolean),
    matchedExistingNodeIds,
    unframedNodeIds,
    recommendedDesignThemeId: intent.styleHints.requestedThemeId ?? recommendedTheme.id,
    semanticSceneSummary: formatSpatialContextForAi(agentCanvasState),
  };

  return { context, staging };
}
