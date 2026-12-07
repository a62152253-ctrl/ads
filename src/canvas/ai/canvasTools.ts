import { computeBoundEndpoint, createEndBinding, syncBoundArrows } from '../connectors/ArrowBinding';
import {
  autoLayoutElements,
  resolveElementOverlaps,
  type AutoLayoutDirection as EngineAutoLayoutDirection,
} from '../connectors/AutoLayoutEngine';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import { importChartFromDelimitedData, type ChartKind } from '../connectors/ChartImporter';
import { routeElbowPoints, routeObstacleAvoidingElbow } from '../connectors/ElbowRouting';
import { importMermaidToElements } from '../connectors/MermaidImporter';
import type {
  AutoLayoutDirection,
  BaseElement,
  BezierNode,
  BlendMode,
  BoundingBox,
  CameraState,
  CustomShapeKind,
  ElementType,
  FillStyle,
  HorizontalConstraint,
  ImageCropShape,
  Point,
  RedactMode,
  StepPreset,
  StrokeStyle,
  ThemeMode,
  ToolId,
  VectorEffectsSpec,
  VerticalConstraint,
} from '../core/types';
import { alignSelectedElements, type AlignmentKind } from '../editing/AlignmentEngine';
import { distributeSelectedElements } from '../editing/DistributionEngine';
import { duplicateGridPattern, duplicateSelectedElements } from '../editing/DuplicateManager';
import {
  applyFrameAutoLayout,
  applyFrameConstraintsOnResize,
  createComponentMaster,
  detachComponentInstance,
  generateElementCssSnippet,
  generateElementSvgSnippet,
  instantiateComponent,
  syncComponentInstances,
} from '../editing/FigmaDesignEngine';
import { bumpElementVersion, generateElementId, generateSeed } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { createBezierElement, createLinearElement } from '../elements/LinearElement';
import { booleanCombineElements, morphShapeElement, type MorphTargetType } from '../geometry/BooleanOps';
import { boundsCenter, getElementBounds, getGroupBounds, getPointsBounds } from '../geometry/Bounds';
import { sampleBezierSegments } from '../geometry/CurveGeometry';
import { splitPolygonByLine, splitPolylineByLine } from '../geometry/Intersections';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import { getElementOutlinePolygon } from '../geometry/ShapeGeometry';
import { rotateElementAroundPoint, translateElement } from '../geometry/TransformGeometry';
import { flipSelectedElements } from '../selection/FlipController';
import { groupElements, ungroupElements } from '../selection/GroupManager';
import { reorderElements, type ZOrderAction } from '../selection/ZOrderManager';
import { updateElementFrontendCode } from '../smart/codeBridge';
import {
  applyDesignThemeToElements,
  createSmartElement,
  DESIGN_THEMES,
  getAllSmartManifests,
  getSmartShapeManifest,
  getSmartWorldPorts,
  instantiateSmartTemplate,
  registerCustomCodeBlock,
  SMART_TEMPLATES,
  updateSmartElementProps,
} from '../smart/coreRegistry';
import { getSmartBlockPayload } from '../smart/types';
import { computeFitToContentCamera } from '../viewport/FitToContent';
import { validateAndSanitizeHtmlCss } from './staging/ComponentAdapter';
import { OffscreenVisualInspector } from './staging/OffscreenInspector';
import { rerouteElbowConnector } from './staging/StagingCanvas';
import { analyzeGraphTopology, evaluateDiagramQualityScorecard } from './pipeline/diagramEvaluators';
import { buildNotesElements, type AiNoteKind } from './noteGenerator';
import { repairAndParseJsonObject } from './jsonRepair';
import { compileSvgToCanvasElements } from './svgIllustrationCompiler';
import { checkAiToolPermission, validateToolCallArgs } from './toolSchemas';

const VALID_CANVAS_TOOL_IDS = new Set<ToolId>([
  'select', 'lasso', 'hand', 'zoom',
  'rectangle', 'diamond', 'ellipse', 'triangle', 'polygon', 'star', 'arc', 'callout', 'custom',
  'arrow', 'connector', 'line', 'bezier',
  'pencil', 'pen', 'brush', 'marker', 'calligraphy', 'spray', 'freedraw',
  'text', 'note', 'step', 'tape', 'redact',
  'image', 'crop', 'frame', 'embeddable',
  'eyedropper', 'painter', 'bucket', 'knife', 'eraser', 'measure', 'screenshot', 'laser',
]);

const TOOL_ID_ALIASES: Record<string, ToolId> = {
  slice: 'knife',
  scissors: 'knife',
  cutter: 'knife',
  ruler: 'measure',
  distance: 'measure',
  selection: 'select',
  pointer: 'select',
  cursor: 'select',
  pan: 'hand',
  highlight: 'marker',
  highlighter: 'marker',
  fill: 'bucket',
  paint_bucket: 'bucket',
  format_painter: 'painter',
  eyedrop: 'eyedropper',
  picker: 'eyedropper',
  capture: 'screenshot',
  png: 'screenshot',
  spoiler: 'tape',
  blur: 'redact',
  censor: 'redact',
  embed: 'embeddable',
  sticky: 'note',
};

export { PUTER_CANVAS_TOOLS, type PuterToolDefinition } from './canvasToolDefinitions';

export interface AgentCanvasState {
  elements: BaseElement[];
  selectedIds: string[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  theme: ThemeMode;
  activeTool?: ToolId;
}

export interface ToolExecutionLog {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface AgentExecutionContext {
  state: AgentCanvasState;
  refMap: Map<string, string>;
  lastCreatedIds: string[];
  logs: ToolExecutionLog[];
  changedElements: boolean;
  changedCamera: boolean;
  changedTheme: boolean;
  changedTool: boolean;
  changedSelection: boolean;
  allowLocked?: boolean;
  allowedTools?: Set<string>;
}

export type PlacementRelation =
  | 'viewport'
  | 'right_of_scene'
  | 'below_scene'
  | 'right_of_selection'
  | 'below_selection'
  | 'inside_frame';

export function createAgentExecutionContext(initial: AgentCanvasState): AgentExecutionContext {
  return {
    state: {
      ...initial,
      elements: [...initial.elements],
      selectedIds: [...initial.selectedIds],
      camera: { ...initial.camera },
    },
    refMap: new Map(),
    lastCreatedIds: [],
    logs: [],
    changedElements: false,
    changedCamera: false,
    changedTheme: false,
    changedTool: false,
    changedSelection: false,
  };
}

export function getViewportWorldBounds(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
): BoundingBox & { centerX: number; centerY: number } {
  const zoom = Math.max(0.05, camera.zoom || 1);
  const w = Math.max(320, viewportWidth || 1280) / zoom;
  const h = Math.max(240, viewportHeight || 720) / zoom;
  const x = -(camera.scrollX || 0) / zoom;
  const y = -(camera.scrollY || 0) / zoom;
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.round(h),
    centerX: Math.round(x + w / 2),
    centerY: Math.round(y + h / 2),
  };
}

function boxesOverlap(a: BoundingBox, b: BoundingBox, pad = 20): boolean {
  return !(
    a.x + a.width + pad <= b.x
    || b.x + b.width + pad <= a.x
    || a.y + a.height + pad <= b.y
    || b.y + b.height + pad <= a.y
  );
}

function normMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function resolveElementId(
  refOrId: string | undefined,
  ctx: AgentExecutionContext,
): string | null {
  if (!refOrId) return null;
  const trimmed = refOrId.trim();
  if (!trimmed) return null;
  const mapped = ctx.refMap.get(trimmed);
  if (mapped) return mapped;

  const active = ctx.state.elements.filter((el) => !el.isDeleted);
  const exact = active.find((el) => el.id === trimmed);
  if (exact) return exact.id;

  const lower = normMatchText(trimmed);
  if (lower === 'selected' || lower === 'zaznaczony') {
    if (ctx.state.selectedIds.length > 0) return ctx.state.selectedIds[0];
  }
  const nonArrow = active.filter((el) => el.type !== 'arrow' && el.type !== 'line' && el.type !== 'frame');
  const pool = nonArrow.length > 0 ? nonArrow : active;
  if (lower === 'last' || lower === 'ostatni') {
    return pool[pool.length - 1]?.id ?? null;
  }
  if (lower === 'first' || lower === 'pierwszy') {
    return pool[0]?.id ?? null;
  }
  if (lower === 'leftmost' || lower === 'lewy' || lower === 'po lewej') {
    return [...pool].sort((a, b) => a.x - b.x)[0]?.id ?? null;
  }
  if (lower === 'rightmost' || lower === 'prawy' || lower === 'po prawej') {
    return [...pool].sort((a, b) => (b.x + b.width) - (a.x + a.width))[0]?.id ?? null;
  }
  if (lower === 'topmost' || lower === 'gorny' || lower === 'najwyzszy') {
    return [...pool].sort((a, b) => a.y - b.y)[0]?.id ?? null;
  }
  if (lower === 'bottommost' || lower === 'dolny' || lower === 'najnizszy') {
    return [...pool].sort((a, b) => (b.y + b.height) - (a.y + a.height))[0]?.id ?? null;
  }

  const labelOf = (el: BaseElement) => {
    const smart = getSmartBlockPayload(el);
    return normMatchText(String(smart?.props?.title ?? el.text ?? el.name ?? ''));
  };

  const exactTitle = active.find((el) => labelOf(el) === lower);
  if (exactTitle) return exactTitle.id;

  const prefixTitle = active.find((el) => {
    const t = labelOf(el);
    return t && (t.startsWith(lower) || lower.startsWith(t));
  });
  if (prefixTitle) return prefixTitle.id;

  const subTitle = active.find((el) => {
    const t = labelOf(el);
    return t && t.includes(lower);
  });
  if (subTitle) return subTitle.id;

  const byShapeId = active.find((el) => {
    const smart = getSmartBlockPayload(el);
    return smart?.shapeId && normMatchText(smart.shapeId).includes(lower);
  });
  return byShapeId ? byShapeId.id : null;
}

export function findFreeSpace(
  state: AgentCanvasState,
  width: number,
  height: number,
  options?: {
    relation?: PlacementRelation;
    anchorId?: string;
    frameId?: string;
    padding?: number;
  },
): { x: number; y: number } {
  const w = Math.max(40, width);
  const h = Math.max(30, height);
  const pad = options?.padding ?? 28;
  const active = state.elements.filter((el) => !el.isDeleted);
  const nonFrames = active.filter((el) => el.type !== 'frame');
  const vp = getViewportWorldBounds(state.camera, state.viewportWidth, state.viewportHeight);
  const relation = options?.relation ?? 'viewport';

  if (relation === 'inside_frame' && options?.frameId) {
    const frame = active.find((el) => el.id === options.frameId && el.type === 'frame');
    if (frame) {
      const fb = getElementBounds(frame);
      const innerEls = nonFrames.filter((el) => el.frameId === frame.id);
      const startX = fb.x + 24;
      const startY = fb.y + 38;
      const innerBoxes = innerEls.map((el) => getElementBounds(el));
      for (let row = 0; row < 10; row += 1) {
        for (let col = 0; col < 10; col += 1) {
          const cx = startX + col * (w + pad);
          const cy = startY + row * (h + pad);
          if (cx + w > fb.x + fb.width - 16 && col > 0) break;
          const cand = { x: cx, y: cy, width: w, height: h };
          if (!innerBoxes.some((b) => boxesOverlap(cand, b, 16))) {
            return { x: Math.round(cx), y: Math.round(cy) };
          }
        }
      }
      return { x: Math.round(startX), y: Math.round(startY) };
    }
  }

  const anchorEls = options?.anchorId
    ? active.filter((el) => el.id === options.anchorId)
    : active.filter((el) => state.selectedIds.includes(el.id));
  const anchorBox = getGroupBounds(anchorEls);
  const sceneBox = getGroupBounds(active);

  let startX = vp.centerX - w / 2;
  let startY = vp.centerY - h / 2;

  if ((relation === 'right_of_selection') && anchorBox) {
    startX = anchorBox.x + anchorBox.width + 80;
    startY = anchorBox.y;
  } else if ((relation === 'below_selection') && anchorBox) {
    startX = anchorBox.x;
    startY = anchorBox.y + anchorBox.height + 80;
  } else if (relation === 'right_of_scene' && sceneBox) {
    startX = sceneBox.x + sceneBox.width + 90;
    startY = sceneBox.y;
  } else if (relation === 'below_scene' && sceneBox) {
    startX = sceneBox.x;
    startY = sceneBox.y + sceneBox.height + 90;
  }

  const obstacles = nonFrames.map((el) => getElementBounds(el));
  const collides = (cx: number, cy: number) =>
    obstacles.some((b) => boxesOverlap({ x: cx, y: cy, width: w, height: h }, b, pad));

  if (!collides(startX, startY)) {
    return { x: Math.round(startX), y: Math.round(startY) };
  }

  const stepX = w + pad + 20;
  const stepY = h + pad + 20;

  if (relation === 'right_of_scene' || relation === 'right_of_selection') {
    for (let k = 1; k <= 18; k += 1) {
      const cy = startY + (k % 2 === 0 ? (k / 2) * stepY : -Math.ceil(k / 2) * stepY);
      if (!collides(startX, cy)) return { x: Math.round(startX), y: Math.round(cy) };
      if (!collides(startX + k * stepX, startY)) {
        return { x: Math.round(startX + k * stepX), y: Math.round(startY) };
      }
    }
  }

  if (relation === 'below_scene' || relation === 'below_selection') {
    for (let k = 1; k <= 18; k += 1) {
      const cx = startX + k * stepX;
      if (!collides(cx, startY)) return { x: Math.round(cx), y: Math.round(startY) };
      if (!collides(startX, startY + k * stepY)) {
        return { x: Math.round(startX), y: Math.round(startY + k * stepY) };
      }
    }
  }

  // Concentric grid spiral outward around start coordinate
  for (let radius = 1; radius <= 10; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const cx = startX + dx * stepX;
        const cy = startY + dy * stepY;
        if (!collides(cx, cy)) {
          return { x: Math.round(cx), y: Math.round(cy) };
        }
      }
    }
  }

  return {
    x: Math.round(sceneBox ? sceneBox.x + sceneBox.width + 90 : startX),
    y: Math.round(sceneBox ? sceneBox.y : startY),
  };
}

export function formatSpatialContextForAi(state: AgentCanvasState): string {
  const active = state.elements.filter((el) => !el.isDeleted);
  const vp = getViewportWorldBounds(state.camera, state.viewportWidth, state.viewportHeight);
  const sceneBox = getGroupBounds(active);
  const selectedEls = active.filter((el) => state.selectedIds.includes(el.id));
  const selBox = getGroupBounds(selectedEls);

  const rightOfScene = findFreeSpace(state, 220, 110, { relation: 'right_of_scene' });
  const belowScene = findFreeSpace(state, 220, 110, { relation: 'below_scene' });
  const viewportSlot = findFreeSpace(state, 220, 110, { relation: 'viewport' });

  const labelById = new Map<string, string>();
  const boxById = new Map<string, BoundingBox>();
  const typeCounts = new Map<string, number>();

  for (const el of active) {
    boxById.set(el.id, getElementBounds(el));
    typeCounts.set(el.type, (typeCounts.get(el.type) ?? 0) + 1);
    const smart = getSmartBlockPayload(el);
    const lbl = smart
      ? `${String(smart.props.title ?? el.text ?? smart.shapeId)}`
      : (el.text || el.name || el.url || el.type).trim().replace(/\n+/g, ' / ');
    labelById.set(el.id, lbl.slice(0, 48));
  }

  const headerLines = [
    `Motyw: ${state.theme} | Aktywne narzędzie UI: ${state.activeTool ?? 'select'} | Liczba aktywnych elementów: ${active.length}`,
    `Widok ekranu (world coords): x=${vp.x}..${vp.x + vp.width}, y=${vp.y}..${vp.y + vp.height}, środek=(${vp.centerX}, ${vp.centerY}), zoom=${Number(state.camera.zoom.toFixed(2))}`,
    sceneBox
      ? `Zajęty obszar sceny: x=${Math.round(sceneBox.x)}..${Math.round(sceneBox.x + sceneBox.width)}, y=${Math.round(sceneBox.y)}..${Math.round(sceneBox.y + sceneBox.height)}`
      : 'Scena jest obecnie pusta (brak elementów).',
    `Sugerowane wolne miejsca (bez kolizji): w_widoku=(${viewportSlot.x}, ${viewportSlot.y}), po_prawej_sceny=(${rightOfScene.x}, ${rightOfScene.y}), poniżej_sceny=(${belowScene.x}, ${belowScene.y})`,
  ];

  if (active.length > 0) {
    const breakdown = Array.from(typeCounts.entries())
      .map(([t, c]) => `${t}:${c}`)
      .join(', ');
    headerLines.push(`Rozkład typów narzędzi/obiektów: ${breakdown}`);
  }

  if (selBox && selectedEls.length > 0) {
    const rightSel = findFreeSpace(state, 220, 110, { relation: 'right_of_selection' });
    const belowSel = findFreeSpace(state, 220, 110, { relation: 'below_selection' });
    headerLines.push(
      `Zaznaczone (${selectedEls.length}): [${selectedEls.map((e) => `${e.id}(${labelById.get(e.id) ?? e.type})`).join(', ')}] box=(${Math.round(selBox.x)},${Math.round(selBox.y)},${Math.round(selBox.width)}x${Math.round(selBox.height)}) | obok=(${rightSel.x},${rightSel.y}) poniżej=(${belowSel.x},${belowSel.y})`,
    );
  }

  // Topology, flows, frames, overlaps & spatial ordering understanding
  if (active.length > 0) {
    const frames = active.filter((e) => e.type === 'frame');
    if (frames.length > 0) {
      const frameSummary = frames
        .slice(0, 10)
        .map((f) => {
          const kids = active.filter((c) => c.frameId === f.id && c.id !== f.id).map((c) => labelById.get(c.id) ?? c.id);
          return `"${labelById.get(f.id) ?? 'Frame'}"[${f.id}]: [${kids.slice(0, 8).join(', ')}${kids.length > 8 ? ', ...' : ''}]`;
        })
        .join(' | ');
      headerLines.push(`Ramki (sekcje): ${frameSummary}`);
    }

    const connectors = active.filter((e) => e.type === 'arrow' || e.type === 'line');
    if (connectors.length > 0) {
      const flowDesc = connectors
        .slice(0, 22)
        .map((c) => {
          const from = c.startBinding?.elementId ? `"${labelById.get(c.startBinding.elementId) ?? c.startBinding.elementId}"` : '(luźny start)';
          const to = c.endBinding?.elementId ? `"${labelById.get(c.endBinding.elementId) ?? c.endBinding.elementId}"` : '(luźny koniec)';
          return `${from}${c.text ? ` --[${c.text}]--> ` : ' --> '}${to}`;
        })
        .join('; ');
      headerLines.push(`Przepływy/połączenia (${connectors.length}): ${flowDesc}`);
    }

    const topo = analyzeGraphTopology(active);
    const shapeNodes = active.filter(
      (e) =>
        e.type !== 'frame' &&
        e.type !== 'arrow' &&
        e.type !== 'line' &&
        e.type !== 'bezier' &&
        !(e.customData && typeof e.customData === 'object' && (e.customData as { chartPrimitive?: unknown }).chartPrimitive),
    );

    if (topo.brokenEdgeIds.length > 0) {
      headerLines.push(`Uwaga — zerwane/niepodpięte łączniki: [${topo.brokenEdgeIds.slice(0, 8).join(', ')}]`);
    }
    if (topo.orphanNodeIds.length > 0 && shapeNodes.length > 1) {
      const isoLabels = topo.orphanNodeIds.slice(0, 8).map((id) => `"${labelById.get(id) ?? id}"`);
      headerLines.push(`Elementy bez połączeń (${topo.orphanNodeIds.length}): ${isoLabels.join(', ')}`);
    }
    if (topo.hasCycles && topo.cycleSample.length > 0) {
      const cycLabels = topo.cycleSample.map((id) => `"${labelById.get(id) ?? id}"`);
      headerLines.push(`Cykle przepływu: ${cycLabels.join(' -> ')}`);
    }

    // Detect pairwise collisions among non-chart shape nodes
    const overlapPairs: string[] = [];
    for (let i = 0; i < Math.min(shapeNodes.length, 32); i += 1) {
      const a = shapeNodes[i];
      const ba = boxById.get(a.id)!;
      for (let j = i + 1; j < Math.min(shapeNodes.length, 32); j += 1) {
        const b = shapeNodes[j];
        const bb = boxById.get(b.id)!;
        if (boxesOverlap(ba, bb, 0)) {
          overlapPairs.push(`"${labelById.get(a.id)}"<->"${labelById.get(b.id)}"`);
          if (overlapPairs.length >= 6) break;
        }
      }
      if (overlapPairs.length >= 6) break;
    }
    if (overlapPairs.length > 0) {
      headerLines.push(`Wykryte kolizje/nachodzenie: ${overlapPairs.join(', ')}`);
    }
  }

  // Put selected, frames, and smart blocks first so critical context stays visible
  const sorted = [...active].sort((a, b) => {
    const aSel = state.selectedIds.includes(a.id) ? 0 : 1;
    const bSel = state.selectedIds.includes(b.id) ? 0 : 1;
    if (aSel !== bSel) return aSel - bSel;
    const aFrame = a.type === 'frame' ? 0 : 1;
    const bFrame = b.type === 'frame' ? 0 : 1;
    return aFrame - bFrame;
  });

  const itemLines: string[] = [];
  for (const el of sorted.slice(0, 65)) {
    const b = boxById.get(el.id) ?? getElementBounds(el);
    const smart = getSmartBlockPayload(el);
    const label = smart
      ? `${String(smart.props.title ?? el.text ?? '')}${smart.props.subtitle ? ` — ${String(smart.props.subtitle)}` : ''}`
      : (el.text || el.name || '').trim().replace(/\n+/g, ' / ');
    const isSel = state.selectedIds.includes(el.id) ? ' SELECTED' : '';
    const isLock = el.locked ? ' LOCKED' : '';
    const frameRef = el.frameId ? ` frame=${el.frameId}` : '';
    const smartInfo = smart ? ` smart=${smart.shapeId}` : '';
    const extraTags: string[] = [];
    if (el.customKind) extraTags.push(`kind=${el.customKind}`);
    if (el.stepPreset) extraTags.push(`step=${el.stepPreset}`);
    if (el.redactMode) extraTags.push(`redact=${el.redactMode}`);
    if (el.type === 'tape') extraTags.push(el.revealed ? 'revealed=true' : 'spoiler=hidden');
    if (el.url) extraTags.push(`url=${el.url}`);
    if (el.angle) extraTags.push(`rot=${Math.round((el.angle * 180) / Math.PI)}deg`);
    if (el.polygonSides && (el.type === 'polygon' || el.type === 'star')) extraTags.push(`sides=${el.polygonSides}`);
    if (typeof el.cornerRadius === 'number' && el.cornerRadius > 0) extraTags.push(`rx=${el.cornerRadius}`);
    if (el.blendMode && el.blendMode !== 'source-over') extraTags.push(`blend=${el.blendMode}`);
    if (el.isMask) extraTags.push('MASK');
    if (el.isComponentMaster) extraTags.push('COMPONENT_MASTER');
    else if (el.componentId) extraTags.push(`instanceOf=${el.componentId}`);
    if (el.autoLayout && el.autoLayout.direction !== 'none') extraTags.push(`autoLayout=${el.autoLayout.direction}`);
    if (el.prototypeLink?.targetFrameId) extraTags.push(`proto->${el.prototypeLink.targetFrameId}`);
    if ((el.customData as { frontendCode?: { enabled?: boolean } } | undefined)?.frontendCode?.enabled) {
      extraTags.push('htmlCss=on');
    }
    const extraStr = extraTags.length > 0 ? ` ${extraTags.join(' ')}` : '';
    const bindInfo =
      el.type === 'arrow' || el.type === 'line'
        ? ` link=${el.startBinding?.elementId ?? '?'}->${el.endBinding?.elementId ?? '?'}`
        : '';

    itemLines.push(
      `- id="${el.id}" type=${el.type}${smartInfo}${extraStr}${isSel}${isLock}${frameRef}${bindInfo} box=(${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}x${Math.round(b.height)}) bg=${el.backgroundColor} stroke=${el.strokeColor} fill=${el.fillStyle}${label ? ` label="${label.slice(0, 90)}"` : ''}`,
    );
  }

  if (sorted.length > 65) {
    itemLines.push(`... oraz ${sorted.length - 65} kolejnych elementów (użyj narzędzia get_canvas_state z filtrem).`);
  }

  return `${headerLines.join('\n')}\n\nElementy na tablicy:\n${itemLines.join('\n') || '(brak)'}`;
}

export function buildCatalogPromptSummary(): string {
  const grouped = new Map<string, string[]>();
  for (const m of getAllSmartManifests()) {
    const list = grouped.get(m.category) ?? [];
    list.push(`${m.id}(${m.defaultSize.width}x${m.defaultSize.height})`);
    grouped.set(m.category, list);
  }
  const catLines = Array.from(grouped.entries()).map(
    ([cat, items]) => `- ${cat}: ${items.join(', ')}`,
  );
  const tplLines = SMART_TEMPLATES.map(
    (t) => `${t.id} („${t.title}”)`,
  ).join(', ');
  return `Szablony Smart (8): ${tplLines}\nWszystkie bloki Smart (100):\n${catLines.join('\n')}`;
}


function resolvePlacementCoords(
  args: Record<string, unknown>,
  width: number,
  height: number,
  ctx: AgentExecutionContext,
): { x: number; y: number } {
  if (typeof args.x === 'number' && typeof args.y === 'number') {
    return { x: args.x, y: args.y };
  }
  const relation = (args.placement as PlacementRelation | undefined) ?? 'viewport';
  const anchorId = resolveElementId(args.anchorId as string | undefined, ctx) ?? undefined;
  const frameId = resolveElementId(args.frameId as string | undefined, ctx) ?? undefined;
  const effectiveRelation: PlacementRelation =
    frameId && !args.placement ? 'inside_frame' : relation;
  const slot = findFreeSpace(ctx.state, width, height, {
    relation: effectiveRelation,
    anchorId,
    frameId,
  });
  return {
    x: typeof args.x === 'number' ? args.x : slot.x,
    y: typeof args.y === 'number' ? args.y : slot.y,
  };
}

function addCreatedElements(
  ctx: AgentExecutionContext,
  added: BaseElement[],
  refAlias?: string,
  prepend = false,
): void {
  if (added.length === 0) return;
  if (prepend) {
    ctx.state.elements.unshift(...added);
  } else {
    ctx.state.elements.push(...added);
  }
  const nonFrames = added.filter((e) => e.type !== 'frame').map((e) => e.id);
  ctx.lastCreatedIds.push(...nonFrames);
  ctx.changedElements = true;
  if (refAlias && refAlias.trim()) {
    ctx.refMap.set(refAlias.trim(), added[0].id);
  }
}

function getTargetPortPoint(
  el: BaseElement,
  towardsPoint: Point,
): Point {
  const ports = getSmartWorldPorts(el);
  if (ports.length > 0) {
    let best = ports[0];
    let bestDist = Infinity;
    for (const port of ports) {
      const d = Math.hypot(port.point.x - towardsPoint.x, port.point.y - towardsPoint.y);
      if (d < bestDist) {
        bestDist = d;
        best = port;
      }
    }
    return best.point;
  }
  return computeBoundEndpoint(el, towardsPoint);
}

function resolveTargetIds(
  args: Record<string, unknown>,
  ctx: AgentExecutionContext,
): string[] {
  const rawIds = Array.isArray(args.ids)
    ? args.ids
    : Array.isArray(args.targetIds)
      ? args.targetIds
      : typeof args.targetId === 'string' && args.targetId.trim()
        ? [args.targetId]
        : typeof args.elementId === 'string' && args.elementId.trim()
          ? [args.elementId]
          : null;
  if (rawIds && rawIds.length > 0) {
    const out: string[] = [];
    for (const token of rawIds) {
      const s = String(token ?? '').trim();
      if (!s) continue;
      if (s === 'selected') {
        ctx.state.selectedIds.forEach((id) => {
          if (!out.includes(id)) out.push(id);
        });
      } else {
        const resolved = resolveElementId(s, ctx);
        if (resolved && !out.includes(resolved)) out.push(resolved);
      }
    }
    return out;
  }
  if (ctx.state.selectedIds.length > 0) return [...ctx.state.selectedIds];
  return [...ctx.lastCreatedIds];
}

export function executeCanvasToolCall(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: AgentExecutionContext,
): Record<string, unknown> {
  const record = (ok: boolean, summary: string, extra?: Record<string, unknown>) => {
    ctx.logs.push({ tool: name, ok, summary });
    return { ok, summary, ...(extra ?? {}) };
  };

  const schemaCheck = validateToolCallArgs(name, rawArgs);
  if (!schemaCheck.ok) {
    return record(false, schemaCheck.error ?? 'Błędne argumenty narzędzia AI.', {
      validationError: schemaCheck.error,
      ...(schemaCheck.repairHint ? { repairHint: schemaCheck.repairHint } : {}),
    });
  }
  const args = schemaCheck.data;

  const permCheck = checkAiToolPermission(
    name,
    args,
    ctx.state.elements,
    ctx.refMap,
    ctx.state.selectedIds,
    ctx.lastCreatedIds,
    { allowLocked: ctx.allowLocked, allowedTools: ctx.allowedTools },
  );
  if (!permCheck.allowed) {
    return record(false, permCheck.reason ?? 'Brak uprawnień AI (chroniony element).', {
      lockedIds: permCheck.lockedIds,
    });
  }

  switch (name) {
    case 'get_canvas_state': {
      const active = ctx.state.elements.filter((el) => !el.isDeleted);
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const frameFilter = resolveElementId(args.frameId as string | undefined, ctx);
      const filtered = active.filter((el) => {
        if (args.selectedOnly && !ctx.state.selectedIds.includes(el.id)) return false;
        if (frameFilter && el.frameId !== frameFilter) return false;
        if (q) {
          const smart = getSmartBlockPayload(el);
          const hay = `${el.id} ${el.type} ${smart?.shapeId ?? ''} ${smart?.props?.title ?? ''} ${el.text ?? ''} ${el.name ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      const vp = getViewportWorldBounds(ctx.state.camera, ctx.state.viewportWidth, ctx.state.viewportHeight);
      const compactMode = filtered.length > 50 || Boolean(args.compact);
      const prioritized = compactMode
        ? [...filtered].sort((a, b) => {
            const aSel = ctx.state.selectedIds.includes(a.id) ? 0 : 1;
            const bSel = ctx.state.selectedIds.includes(b.id) ? 0 : 1;
            if (aSel !== bSel) return aSel - bSel;
            const ab = getElementBounds(a);
            const bb = getElementBounds(b);
            const aInVp = !(ab.x + ab.width < vp.x || ab.x > vp.x + vp.width || ab.y + ab.height < vp.y || ab.y > vp.y + vp.height) ? 0 : 1;
            const bInVp = !(bb.x + bb.width < vp.x || bb.x > vp.x + vp.width || bb.y + bb.height < vp.y || bb.y > vp.y + vp.height) ? 0 : 1;
            return aInVp - bInVp;
          })
        : filtered;

      const items = prioritized.slice(0, compactMode ? 45 : 60).map((el) => {
        const b = getElementBounds(el);
        const smart = getSmartBlockPayload(el);
        if (compactMode) {
          return {
            id: el.id,
            type: el.type,
            shapeId: smart?.shapeId,
            label: String(smart?.props?.title ?? el.text ?? el.name ?? '').slice(0, 60) || undefined,
            x: Math.round(b.x),
            y: Math.round(b.y),
            width: Math.round(b.width),
            height: Math.round(b.height),
            frameId: el.frameId ?? undefined,
            selected: ctx.state.selectedIds.includes(el.id) || undefined,
            locked: el.locked || undefined,
          };
        }
        return {
          id: el.id,
          type: el.type,
          shapeId: smart?.shapeId,
          title: smart?.props?.title,
          text: el.text || el.name || undefined,
          x: Math.round(b.x),
          y: Math.round(b.y),
          width: Math.round(b.width),
          height: Math.round(b.height),
          frameId: el.frameId ?? undefined,
          cornerRadius: el.cornerRadius,
          blendMode: el.blendMode,
          clipContent: el.clipContent,
          autoLayout: el.autoLayout,
          constraints: el.constraints,
          isComponentMaster: el.isComponentMaster,
          componentId: el.componentId,
          isMask: el.isMask,
          prototypeLink: el.prototypeLink,
          effects: el.effects,
          selected: ctx.state.selectedIds.includes(el.id),
          locked: el.locked,
        };
      });
      return record(true, `Odczytano stan tablicy (${items.length}/${active.length} el.${compactMode ? ', tryb kompaktowy' : ''})`, {
        totalActive: active.length,
        compacted: compactMode,
        selectedIds: ctx.state.selectedIds,
        viewport: vp,
        elements: items,
      });
    }

    case 'find_free_space': {
      const w = Number(args.width) || 200;
      const h = Number(args.height) || 100;
      const anchorId = resolveElementId(args.anchorId as string | undefined, ctx) ?? undefined;
      const frameId = resolveElementId(args.frameId as string | undefined, ctx) ?? undefined;
      const pos = findFreeSpace(ctx.state, w, h, {
        relation: (args.relation as PlacementRelation | undefined) ?? 'viewport',
        anchorId,
        frameId,
      });
      return record(true, `Wolne miejsce dla ${w}x${h}: (${pos.x}, ${pos.y})`, pos);
    }

    case 'list_smart_blocks': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const cat = typeof args.category === 'string' ? args.category.trim() : '';
      const matches = getAllSmartManifests()
        .filter((m) => {
          if (cat && m.category !== cat) return false;
          if (!q) return true;
          const hay = `${m.id} ${m.title} ${m.category} ${m.tags.join(' ')}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 35)
        .map((m) => ({
          id: m.id,
          title: m.title,
          category: m.category,
          defaultSize: m.defaultSize,
          propKeys: m.propsSchema.map((p) => p.key),
        }));
      const templates = args.includeTemplates === false
        ? []
        : SMART_TEMPLATES.map((t) => ({ id: t.id, title: t.title, category: t.category }));
      return record(true, `Znaleziono ${matches.length} bloków Smart`, { blocks: matches, templates });
    }

    case 'create_shape': {
      const type = String(args.type || 'rectangle') as ElementType;
      const supportedCustomKinds = new Set([
        'heart',
        'cloud',
        'callout',
        'bolt',
        'shield',
        'hexagon',
        'database',
        'gear',
      ]);
      const rawCustomKind = args.customKind ?? args.customShape;
      if (type === 'custom' && rawCustomKind !== undefined && !supportedCustomKinds.has(String(rawCustomKind))) {
        return record(
          false,
          `Nieobsługiwany customKind "${String(rawCustomKind)}". Kształt custom obsługuje wyłącznie: heart, cloud, callout, bolt, shield, hexagon, database, gear. Do rysowania obiektów, zwierząt (np. kot) i ilustracji użyj narzędzia draw_svg_illustration(svg="<svg ...>...</svg>")!`,
        );
      }
      const rawInlineHtml =
        typeof args.html === 'string'
          ? args.html
          : typeof args.frontendHtml === 'string'
            ? args.frontendHtml
            : '';
      const rawInlineCss =
        typeof args.css === 'string'
          ? args.css
          : typeof args.frontendCss === 'string'
            ? args.frontendCss
            : '';
      const hasInlineHtml = Boolean(rawInlineHtml.trim());
      let validatedInlineCode: { html: string; css: string } | null = null;
      if (hasInlineHtml) {
        const inlineCheck = validateAndSanitizeHtmlCss(rawInlineHtml, rawInlineCss);
        if (!inlineCheck.valid) {
          return record(false, `Kod HTML/CSS odrzucony przez walidator: ${inlineCheck.issues.join('; ')}`);
        }
        validatedInlineCode = {
          html: inlineCheck.sanitizedHtml,
          css: inlineCheck.sanitizedCss,
        };
      }

      const defW =
        type === 'frame'
          ? 520
          : type === 'embeddable'
            ? 380
            : type === 'text'
              ? 220
              : type === 'note'
                ? 216
                : type === 'step'
                  ? 44
                  : type === 'tape' || type === 'redact'
                    ? 200
                    : type === 'star' || type === 'polygon' || type === 'arc'
                      ? 140
                      : hasInlineHtml
                        ? 292
                        : 180;
      const defH =
        type === 'frame'
          ? 360
          : type === 'embeddable'
            ? 240
            : type === 'text'
              ? 48
              : type === 'note'
                ? 160
                : type === 'step'
                  ? 44
                  : type === 'tape'
                    ? 46
                    : type === 'redact'
                      ? 90
                      : type === 'star' || type === 'polygon' || type === 'arc'
                        ? 140
                        : hasInlineHtml
                          ? 248
                          : 96;

      let width = Number(args.width) || defW;
      let height = Number(args.height) || defH;
      let pos: { x: number; y: number } | null = null;
      let resolvedTail: Point | undefined =
        typeof args.tailX === 'number' && typeof args.tailY === 'number'
          ? { x: args.tailX, y: args.tailY }
          : undefined;

      const targetId = resolveElementId(args.targetId as string | undefined, ctx);
      const targetEl = targetId
        ? ctx.state.elements.find((e) => !e.isDeleted && e.id === targetId)
        : undefined;

      if (targetEl) {
        const tb = getElementBounds(targetEl);
        if (type === 'step') {
          const corner = String(args.corner || 'top-right');
          const offset = 10;
          pos = {
            x: Math.round(corner.includes('left') ? tb.x - offset : tb.x + tb.width - width + offset),
            y: Math.round(corner.includes('top') ? tb.y - offset : tb.y + tb.height - height + offset),
          };
        } else if (type === 'redact' || type === 'tape') {
          width = Number(args.width) || Math.round(tb.width + 8);
          height = Number(args.height) || (type === 'tape' ? Math.min(48, Math.round(tb.height)) : Math.round(tb.height + 8));
          pos = {
            x: Math.round(tb.x - 4),
            y: Math.round(type === 'tape' ? tb.y + tb.height / 2 - height / 2 : tb.y - 4),
          };
        } else if (type === 'callout') {
          pos = resolvePlacementCoords({ ...args, placement: args.placement ?? 'right_of_selection', anchorId: targetEl.id }, width, height, ctx);
          resolvedTail = {
            x: Math.round(tb.x + tb.width / 2 - pos.x),
            y: Math.round(tb.y + tb.height / 2 - pos.y),
          };
        }
      }

      if (!pos) {
        pos = resolvePlacementCoords(args, width, height, ctx);
      }

      const frameId = resolveElementId(args.frameId as string | undefined, ctx) ?? targetEl?.frameId ?? null;
      const stepText =
        typeof args.stepValue === 'string'
          ? args.stepValue
          : typeof args.text === 'string'
            ? args.text
            : undefined;
      const embedUrl =
        typeof args.url === 'string'
          ? args.url
          : typeof args.link === 'string'
            ? args.link
            : undefined;

      const el = createElement({
        type,
        x: pos.x,
        y: pos.y,
        width,
        height,
        text: type === 'step' ? stepText : (typeof args.text === 'string' ? args.text : undefined),
        name: typeof args.name === 'string' ? args.name : undefined,
        url: embedUrl,
        link: typeof args.link === 'string' ? args.link : undefined,
        customKind: (args.customKind ?? args.customShape) as CustomShapeKind | undefined,
        polygonSides: typeof args.polygonSides === 'number' ? Math.max(3, Math.min(16, Math.round(args.polygonSides))) : undefined,
        starInnerRatio: typeof args.starInnerRatio === 'number' ? Math.max(0.15, Math.min(0.9, args.starInnerRatio)) : undefined,
        startAngle: typeof args.startAngle === 'number' ? args.startAngle : undefined,
        endAngle: typeof args.endAngle === 'number' ? args.endAngle : undefined,
        tailPoint: resolvedTail,
        stepPreset: args.stepPreset as StepPreset | undefined,
        redactMode: args.redactMode as RedactMode | undefined,
        revealed: typeof args.revealed === 'boolean' ? args.revealed : undefined,
        cropShape: args.cropShape as ImageCropShape | undefined,
        angle: typeof args.rotationDeg === 'number' ? (args.rotationDeg * Math.PI) / 180 : undefined,
        opacity: typeof args.opacity === 'number' ? Math.max(0, Math.min(100, args.opacity)) : undefined,
        backgroundColor: typeof args.backgroundColor === 'string' ? args.backgroundColor : undefined,
        strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : undefined,
        fillStyle: args.fillStyle as FillStyle | undefined,
        strokeStyle: args.strokeStyle as StrokeStyle | undefined,
        strokeWidth: typeof args.strokeWidth === 'number' ? args.strokeWidth : undefined,
        fontSize: typeof args.fontSize === 'number' ? args.fontSize : undefined,
        roundness:
          typeof args.roundness === 'boolean'
            ? args.roundness
            : typeof args.cornerRadius === 'number'
              ? args.cornerRadius > 0
              : undefined,
        cornerRadius: typeof args.cornerRadius === 'number' ? Math.max(0, args.cornerRadius) : undefined,
        blendMode: typeof args.blendMode === 'string' ? (args.blendMode as BlendMode) : undefined,
        clipContent: typeof args.clipContent === 'boolean' ? args.clipContent : undefined,
        isMask: typeof args.isMask === 'boolean' ? args.isMask : undefined,
        lineHeight: typeof args.lineHeight === 'number' ? args.lineHeight : undefined,
        letterSpacing: typeof args.letterSpacing === 'number' ? args.letterSpacing : undefined,
        effects:
          args.gradientStartColor || args.shadowBlur || args.softBlurPx
            ? {
                ...(args.gradientStartColor && args.gradientEndColor
                  ? {
                      gradientType: 'linear' as const,
                      gradientAngleDeg: typeof args.gradientAngleDeg === 'number' ? args.gradientAngleDeg : 135,
                      gradientStartColor: String(args.gradientStartColor),
                      gradientEndColor: String(args.gradientEndColor),
                    }
                  : {}),
                ...(typeof args.shadowBlur === 'number' && args.shadowBlur > 0
                  ? {
                      shadowColor: typeof args.shadowColor === 'string' ? args.shadowColor : 'rgba(15,23,42,0.22)',
                      shadowBlur: args.shadowBlur,
                      shadowOffsetX: 0,
                      shadowOffsetY: 4,
                    }
                  : {}),
                ...(typeof args.softBlurPx === 'number' && args.softBlurPx > 0
                  ? { softBlurPx: args.softBlurPx }
                  : {}),
              }
            : undefined,
        frameId,
      });
      let finalEl = el;
      let savedCustomBlockId: string | undefined;
      if (validatedInlineCode) {
        finalEl = updateElementFrontendCode(finalEl, {
          enabled: true,
          html: validatedInlineCode.html,
          css: validatedInlineCode.css,
        });
        finalEl = {
          ...finalEl,
          customData: {
            ...(finalEl.customData ?? {}),
            isCustomCodeElement: true,
          },
        };
        const blockTitleArg =
          typeof args.saveAsCustomBlock === 'string' && args.saveAsCustomBlock.trim()
            ? args.saveAsCustomBlock.trim()
            : args.saveAsCustomBlock === true
              ? (typeof args.text === 'string' && args.text.trim()) || (typeof args.name === 'string' && args.name.trim()) || 'Custom UI Block'
              : '';
        if (blockTitleArg) {
          const manifest = registerCustomCodeBlock({
            title: blockTitleArg,
            width: finalEl.width,
            height: finalEl.height,
            html: validatedInlineCode.html,
            css: validatedInlineCode.css,
          });
          savedCustomBlockId = manifest.id;
        }
      }
      addCreatedElements(ctx, [finalEl], typeof args.ref === 'string' ? args.ref : undefined);
      return record(
        true,
        validatedInlineCode
          ? `Utworzono custom element w Code Edit (${Math.round(finalEl.x)}, ${Math.round(finalEl.y)})${savedCustomBlockId ? ` + zapisano w katalogu jako ${savedCustomBlockId}` : ''}`
          : `Utworzono ${type} (${Math.round(finalEl.x)}, ${Math.round(finalEl.y)})`,
        {
          id: finalEl.id,
          type: finalEl.type,
          ...(savedCustomBlockId ? { savedCustomBlockId } : {}),
        ref: args.ref,
        x: Math.round(el.x),
        y: Math.round(el.y),
        width: Math.round(el.width),
        height: Math.round(el.height),
      });
    }

    case 'draw_freehand_or_bezier': {
      const strokeType = String(args.type ?? args.brushType ?? 'pen') as ElementType;
      let worldPts: Point[] = Array.isArray(args.points)
        ? args.points
            .filter((p) => p && typeof p === 'object')
            .map((p) => {
              const pt = p as { x?: unknown; y?: unknown; pressure?: unknown };
              return {
                x: Number(pt.x) || 0,
                y: Number(pt.y) || 0,
                pressure: typeof pt.pressure === 'number' ? pt.pressure : 0.6,
              };
            })
        : [];

      const targetId = resolveElementId(args.annotateTargetId as string | undefined, ctx);
      const targetEl = targetId
        ? ctx.state.elements.find((e) => !e.isDeleted && e.id === targetId)
        : undefined;

      if (worldPts.length < 2 && targetEl) {
        const tb = getElementBounds(targetEl);
        const gesture = String(args.gestureKind || 'circle');
        if (gesture === 'underline') {
          const y = tb.y + tb.height + 10;
          worldPts = [
            { x: tb.x - 4, y, pressure: 0.5 },
            { x: tb.x + tb.width * 0.35, y: y - 3, pressure: 0.7 },
            { x: tb.x + tb.width * 0.7, y: y + 2, pressure: 0.7 },
            { x: tb.x + tb.width + 6, y: y - 1, pressure: 0.4 },
          ];
        } else if (gesture === 'strike') {
          worldPts = [
            { x: tb.x - 8, y: tb.y + tb.height / 2 + 4, pressure: 0.7 },
            { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2, pressure: 0.8 },
            { x: tb.x + tb.width + 8, y: tb.y + tb.height / 2 - 4, pressure: 0.6 },
          ];
        } else if (gesture === 'bracket_right') {
          const rx = tb.x + tb.width + 14;
          worldPts = [
            { x: rx - 8, y: tb.y, pressure: 0.5 },
            { x: rx + 2, y: tb.y + tb.height * 0.25, pressure: 0.65 },
            { x: rx + 6, y: tb.y + tb.height * 0.5, pressure: 0.8 },
            { x: rx + 2, y: tb.y + tb.height * 0.75, pressure: 0.65 },
            { x: rx - 8, y: tb.y + tb.height, pressure: 0.5 },
          ];
        } else {
          // Hand-drawn / bezier loop encircling the target node
          const cx = tb.x + tb.width / 2;
          const cy = tb.y + tb.height / 2;
          const rx = tb.width / 2 + 16;
          const ry = tb.height / 2 + 14;
          worldPts = Array.from({ length: 17 }, (_, idx) => {
            const theta = (idx / 16) * Math.PI * 2;
            const jitter = idx % 2 === 0 ? 1 : 0.97;
            return {
              x: Math.round(cx + Math.cos(theta) * rx * jitter),
              y: Math.round(cy + Math.sin(theta) * ry * jitter),
              pressure: 0.65,
            };
          });
        }
      }

      if (worldPts.length < 2) {
        const slot = resolvePlacementCoords(args, 200, 80, ctx);
        worldPts = [
          { x: slot.x, y: slot.y + 40, pressure: 0.6 },
          { x: slot.x + 80, y: slot.y + 12, pressure: 0.75 },
          { x: slot.x + 180, y: slot.y + 42, pressure: 0.6 },
        ];
      }

      const bounds = getPointsBounds(worldPts);
      const origin = worldPts[0];
      const frameId = resolveElementId(args.frameId as string | undefined, ctx) ?? targetEl?.frameId ?? null;
      const defaultColor =
        strokeType === 'marker'
          ? '#facc15'
          : strokeType === 'spray'
            ? '#ec4899'
            : ctx.state.theme === 'dark'
              ? '#e2e8f0'
              : '#1e293b';

      let el: BaseElement;
      if (strokeType === 'bezier') {
        const nodes: BezierNode[] = worldPts.map((p, idx) => {
          const prev = worldPts[Math.max(0, idx - 1)];
          const next = worldPts[Math.min(worldPts.length - 1, idx + 1)];
          const tx = (next.x - prev.x) * 0.22;
          const ty = (next.y - prev.y) * 0.22;
          return {
            x: p.x - origin.x,
            y: p.y - origin.y,
            inX: idx === 0 && !args.closed ? 0 : -tx,
            inY: idx === 0 && !args.closed ? 0 : -ty,
            outX: idx === worldPts.length - 1 && !args.closed ? 0 : tx,
            outY: idx === worldPts.length - 1 && !args.closed ? 0 : ty,
          };
        });
        el = createBezierElement({
          type: 'bezier',
          x: origin.x,
          y: origin.y,
          width: Math.max(8, bounds.width),
          height: Math.max(8, bounds.height),
          bezierNodes: nodes,
          closed: Boolean(args.closed),
          strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : defaultColor,
          backgroundColor: typeof args.backgroundColor === 'string' ? args.backgroundColor : 'transparent',
          strokeWidth: typeof args.strokeWidth === 'number' ? args.strokeWidth : 2.5,
          opacity: typeof args.opacity === 'number' ? args.opacity : 100,
          frameId,
        });
      } else {
        el = createElement({
          type: strokeType,
          x: origin.x,
          y: origin.y,
          width: Math.max(8, bounds.width),
          height: Math.max(8, bounds.height),
          points: worldPts.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y, pressure: p.pressure })),
          strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : defaultColor,
          strokeWidth:
            typeof args.strokeWidth === 'number'
              ? args.strokeWidth
              : strokeType === 'marker'
                ? 14
                : strokeType === 'brush'
                  ? 8
                  : strokeType === 'spray'
                    ? 12
                    : 2.5,
          opacity:
            typeof args.opacity === 'number'
              ? args.opacity
              : strokeType === 'marker'
                ? 42
                : 100,
          roughness: typeof args.roughness === 'number' ? args.roughness : 0.4,
          frameId,
        });
      }

      addCreatedElements(ctx, [el], typeof args.ref === 'string' ? args.ref : undefined);
      return record(true, `Narysowano ścieżkę narzędziem ${strokeType} (${worldPts.length} pkt.)`, {
        id: el.id,
        type: strokeType,
        pointCount: worldPts.length,
      });
    }

    case 'create_smart_block': {
      const requestedShape = String(args.shapeId || 'flow.process').trim();
      const manifest = getSmartShapeManifest(requestedShape);
      if (!manifest) {
        return record(false, `Nieznany shapeId: ${requestedShape}`, {
          error: `Unknown shapeId "${requestedShape}". Call list_smart_blocks first.`,
        });
      }
      const width = Number(args.width) || manifest.defaultSize.width;
      const height = Number(args.height) || manifest.defaultSize.height;
      const pos = resolvePlacementCoords(args, width, height, ctx);
      const frameId = resolveElementId(args.frameId as string | undefined, ctx);
      const extraProps =
        args.props && typeof args.props === 'object' ? (args.props as Record<string, unknown>) : {};
      const mergedProps: Record<string, unknown> = {
        ...extraProps,
        ...(typeof args.title === 'string' ? { title: args.title } : {}),
        ...(typeof args.subtitle === 'string' ? { subtitle: args.subtitle } : {}),
      };
      const el = createSmartElement(requestedShape, pos.x, pos.y, {
        width,
        height,
        props: mergedProps,
        backgroundColor: typeof args.backgroundColor === 'string' ? args.backgroundColor : undefined,
        strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : undefined,
        frameId: frameId ?? null,
      });
      addCreatedElements(ctx, [el], typeof args.ref === 'string' ? args.ref : undefined);
      return record(true, `Dodano Smart Block ${manifest.title} (${Math.round(el.x)}, ${Math.round(el.y)})`, {
        id: el.id,
        shapeId: requestedShape,
        ref: args.ref,
        x: Math.round(el.x),
        y: Math.round(el.y),
        width: Math.round(el.width),
        height: Math.round(el.height),
      });
    }

    case 'insert_smart_template': {
      const templateId = String(args.templateId || '').trim();
      const tpl = SMART_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) {
        return record(false, `Nieznany szablon: ${templateId}`, {
          error: `Available templates: ${SMART_TEMPLATES.map((t) => t.id).join(', ')}`,
        });
      }
      const preview = instantiateSmartTemplate(tpl, 0, 0);
      const box = getGroupBounds(preview) ?? { x: -450, y: -220, width: 900, height: 440 };
      const pos = resolvePlacementCoords(args, box.width, box.height, ctx);
      const els = instantiateSmartTemplate(tpl, pos.x + box.width / 2, pos.y + box.height / 2);
      addCreatedElements(ctx, els);
      return record(true, `Wstawiono szablon „${tpl.title}” (${els.length} el.)`, {
        templateId,
        createdIds: els.map((e) => e.id),
      });
    }

    case 'create_sticky_notes': {
      const rawNotes = Array.isArray(args.notes) ? args.notes : [];
      const cleanNotes = rawNotes
        .filter((n) => n && typeof n === 'object')
        .slice(0, 12)
        .map((n, idx) => {
          const item = n as Record<string, unknown>;
          const prio = typeof item.priority === 'string' ? item.priority.toUpperCase() : undefined;
          const tags = Array.isArray(item.tags)
            ? item.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 3)
            : undefined;
          return {
            kind: (String(item.kind || 'idea') as AiNoteKind),
            title: String(item.title ?? `Notatka ${idx + 1}`).trim(),
            body: String(item.body ?? item.title ?? '').trim(),
            priority: (prio === 'P0' || prio === 'P1' || prio === 'P2' ? prio : undefined) as 'P0' | 'P1' | 'P2' | undefined,
            tags,
          };
        });
      if (cleanNotes.length === 0) {
        return record(false, 'Brak notatek do utworzenia.');
      }
      const cols = cleanNotes.length <= 2 ? cleanNotes.length : cleanNotes.length === 4 ? 2 : 3;
      const rows = Math.ceil(cleanNotes.length / cols);
      const estW = cols * 288 + 64;
      const estH = rows * 210 + 64;
      const anchorId = resolveElementId(args.anchorId as string | undefined, ctx);
      const anchorEl = anchorId
        ? ctx.state.elements.find((e) => e.id === anchorId && !e.isDeleted) ?? null
        : null;
      const pos = resolvePlacementCoords(args, estW, estH, ctx);
      const rawLayoutMode = typeof args.layoutMode === 'string' ? args.layoutMode : undefined;
      const layoutMode =
        rawLayoutMode === 'swot' || rawLayoutMode === 'kanban' || rawLayoutMode === 'retro' || rawLayoutMode === 'grid'
          ? rawLayoutMode
          : 'auto';
      const built = buildNotesElements(String(args.boardTitle || 'Notatki AI'), cleanNotes, {
        originX: pos.x,
        originY: pos.y,
        wrapInFrame: args.wrapInFrame !== false,
        connectArrows: Boolean(args.connectArrows),
        anchorElement: anchorEl,
        layoutMode,
        asCustomHtmlCards: Boolean(args.asCustomHtmlCards),
        theme: ctx.state.theme,
      });
      addCreatedElements(ctx, built);
      return record(true, `Utworzono ${cleanNotes.length} notatek (${Math.round(pos.x)}, ${Math.round(pos.y)})`, {
        createdIds: built.map((e) => e.id),
      });
    }

    case 'connect_elements': {
      const fromResolved = resolveElementId(String(args.fromId || ''), ctx);
      const toResolved = resolveElementId(String(args.toId || ''), ctx);
      const active = ctx.state.elements.filter((el) => !el.isDeleted);
      const fromEl = active.find((el) => el.id === fromResolved);
      const toEl = active.find((el) => el.id === toResolved);
      if (!fromEl || !toEl) {
        return record(false, `Nie znaleziono elementów do połączenia (${String(args.fromId)} -> ${String(args.toId)})`);
      }

      const fromCenter = boundsCenter(getElementBounds(fromEl));
      const toCenter = boundsCenter(getElementBounds(toEl));
      const pStart = getTargetPortPoint(fromEl, toCenter);
      const pEnd = getTargetPortPoint(toEl, fromCenter);
      const elbowed = Boolean(args.elbowed);
      const absPoints = elbowed ? routeElbowPoints(pStart, pEnd, fromEl, toEl) : [pStart, pEnd];
      const origin = absPoints[0];

      const connector = createLinearElement({
        type: args.type === 'line' ? 'line' : 'arrow',
        x: origin.x,
        y: origin.y,
        width: pEnd.x - origin.x,
        height: pEnd.y - origin.y,
        points: absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
        startBinding: createEndBinding(fromEl, pStart),
        endBinding: createEndBinding(toEl, pEnd),
        elbowed,
        strokeStyle: args.dashed ? 'dashed' : 'solid',
        strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : '#475569',
        startArrowhead: (args.startArrowhead as BaseElement['startArrowhead']) ?? 'none',
        endArrowhead: args.type === 'line'
          ? 'none'
          : ((args.endArrowhead as BaseElement['endArrowhead']) ?? 'arrow'),
        text: typeof args.label === 'string' ? args.label : undefined,
      });

      addCreatedElements(ctx, [connector]);
      return record(true, `Połączono ${fromEl.id} -> ${toEl.id}`, {
        id: connector.id,
        fromId: fromEl.id,
        toId: toEl.id,
      });
    }

    case 'update_elements': {
      const updates = Array.isArray(args.updates) ? args.updates : [];
      if (updates.length === 0) return record(false, 'Brak aktualizacji do wykonania.');

      const movedIds = new Set<string>();
      const updatedIds: string[] = [];

      for (const rawU of updates) {
        if (!rawU || typeof rawU !== 'object') continue;
        const u = rawU as Record<string, unknown>;
        const rawTargetStr = String(u.id || '').trim();
        const expandedIds: string[] =
          rawTargetStr.toLowerCase() === 'selected' && ctx.state.selectedIds.length > 0
            ? [...ctx.state.selectedIds]
            : rawTargetStr.toLowerCase() === 'all'
              ? ctx.state.elements.filter((el) => !el.isDeleted && el.type !== 'frame').map((el) => el.id)
              : (() => {
                  const single = resolveElementId(rawTargetStr, ctx);
                  return single ? [single] : [];
                })();

        for (const targetId of expandedIds) {
        const idx = ctx.state.elements.findIndex((el) => el.id === targetId && !el.isDeleted);
        if (idx === -1) continue;
        if (ctx.state.elements[idx].locked && !ctx.allowLocked) continue;

        let cur = ctx.state.elements[idx];
        const dx = typeof u.x === 'number' ? u.x - cur.x : (typeof u.dx === 'number' ? u.dx : 0);
        const dy = typeof u.y === 'number' ? u.y - cur.y : (typeof u.dy === 'number' ? u.dy : 0);
        if (dx !== 0 || dy !== 0) {
          cur = translateElement(cur, dx, dy);
          movedIds.add(cur.id);
        }

        const patch: Partial<BaseElement> = {};
        const resizedThisItem =
          (typeof u.width === 'number' && u.width > 8) ||
          (typeof u.height === 'number' && u.height > 8);
        if (typeof u.width === 'number' && u.width > 8) patch.width = u.width;
        if (typeof u.height === 'number' && u.height > 8) patch.height = u.height;
        if (typeof u.rotationDeg === 'number' && Number.isFinite(u.rotationDeg)) {
          patch.angle = (u.rotationDeg * Math.PI) / 180;
        }
        if (typeof u.elbowed === 'boolean') patch.elbowed = u.elbowed;
        if (typeof u.startArrowhead === 'string') {
          patch.startArrowhead = u.startArrowhead as BaseElement['startArrowhead'];
        }
        if (typeof u.endArrowhead === 'string') {
          patch.endArrowhead = u.endArrowhead as BaseElement['endArrowhead'];
        }
        if (resizedThisItem) {
          movedIds.add(cur.id);
        }
        if (typeof u.text === 'string') patch.text = u.text;
        if (typeof u.name === 'string') patch.name = u.name;
        if (typeof u.backgroundColor === 'string') patch.backgroundColor = u.backgroundColor;
        if (typeof u.strokeColor === 'string') patch.strokeColor = u.strokeColor;
        if (typeof u.fillStyle === 'string') patch.fillStyle = u.fillStyle as FillStyle;
        if (typeof u.strokeStyle === 'string') patch.strokeStyle = u.strokeStyle as StrokeStyle;
        if (typeof u.fontSize === 'number') patch.fontSize = u.fontSize;
        if (typeof u.fontFamily === 'string') patch.fontFamily = u.fontFamily as BaseElement['fontFamily'];
        if (typeof u.strokeWidth === 'number') patch.strokeWidth = u.strokeWidth;
        if (typeof u.opacity === 'number') patch.opacity = Math.max(0, Math.min(100, u.opacity));
        if (typeof u.cornerRadius === 'number') {
          patch.cornerRadius = Math.max(0, u.cornerRadius);
          patch.roundness = u.cornerRadius > 0;
        }
        if (typeof u.blendMode === 'string') patch.blendMode = u.blendMode as BlendMode;
        if (typeof u.clipContent === 'boolean') patch.clipContent = u.clipContent;
        if (typeof u.isMask === 'boolean') patch.isMask = u.isMask;
        if (typeof u.lineHeight === 'number') patch.lineHeight = u.lineHeight;
        if (typeof u.letterSpacing === 'number') patch.letterSpacing = u.letterSpacing;
        if (u.gradientStartColor || u.shadowBlur || u.softBlurPx) {
          const prevEff = cur.effects ?? {};
          const nextEff: VectorEffectsSpec = { ...prevEff };
          if (typeof u.gradientStartColor === 'string' && typeof u.gradientEndColor === 'string') {
            nextEff.gradientType = 'linear';
            nextEff.gradientAngleDeg = typeof u.gradientAngleDeg === 'number' ? u.gradientAngleDeg : (prevEff.gradientAngleDeg ?? 135);
            nextEff.gradientStartColor = u.gradientStartColor;
            nextEff.gradientEndColor = u.gradientEndColor;
          }
          if (typeof u.shadowBlur === 'number') {
            nextEff.shadowBlur = u.shadowBlur;
            nextEff.shadowColor = typeof u.shadowColor === 'string' ? u.shadowColor : (prevEff.shadowColor ?? 'rgba(15,23,42,0.22)');
            nextEff.shadowOffsetX = prevEff.shadowOffsetX ?? 0;
            nextEff.shadowOffsetY = prevEff.shadowOffsetY ?? 4;
          }
          if (typeof u.softBlurPx === 'number') nextEff.softBlurPx = u.softBlurPx;
          patch.effects = nextEff;
        }
        if (typeof u.prototypeTargetFrameId === 'string') {
          const targetF = resolveElementId(u.prototypeTargetFrameId, ctx) ?? u.prototypeTargetFrameId;
          patch.prototypeLink = targetF ? { targetFrameId: targetF, trigger: 'click', transition: 'slide' } : null;
        }
        if (typeof u.locked === 'boolean') patch.locked = u.locked;
        if (typeof u.frameId === 'string') {
          patch.frameId = resolveElementId(u.frameId, ctx) ?? u.frameId;
        }

        if (Object.keys(patch).length > 0) {
          cur = bumpElementVersion({ ...cur, ...patch });
        }
        if (u.smartProps && typeof u.smartProps === 'object') {
          cur = updateSmartElementProps(cur, u.smartProps as Record<string, unknown>);
        }
        const rawInlineUpdHtml =
          typeof u.html === 'string'
            ? u.html
            : typeof u.frontendHtml === 'string'
              ? u.frontendHtml
              : '';
        if (rawInlineUpdHtml.trim()) {
          const rawInlineUpdCss =
            typeof u.css === 'string'
              ? u.css
              : typeof u.frontendCss === 'string'
                ? u.frontendCss
                : '';
          const check = validateAndSanitizeHtmlCss(rawInlineUpdHtml, rawInlineUpdCss);
          if (check.valid) {
            cur = updateElementFrontendCode(cur, {
              enabled: true,
              html: check.sanitizedHtml,
              css: check.sanitizedCss,
            });
            cur = {
              ...cur,
              customData: { ...(cur.customData ?? {}), isCustomCodeElement: true },
            };
          }
        }

        ctx.state.elements[idx] = cur;
        updatedIds.push(cur.id);
        }
      }

      if (movedIds.size > 0) {
        ctx.state.elements = syncBoundArrows(ctx.state.elements, movedIds);
      }
      if (updatedIds.length > 0) ctx.changedElements = true;
      return record(
        updatedIds.length > 0,
        updatedIds.length > 0 ? `Zaktualizowano ${updatedIds.length} el.` : 'Nie znaleziono pasujących elementów.',
        { updatedIds },
      );
    }

    case 'delete_elements': {
      const toDelete = new Set<string>(resolveTargetIds(args, ctx));
      if (Array.isArray(args.ids) && args.ids.some((id) => String(id).trim().toLowerCase() === 'all')) {
        ctx.state.elements.forEach((el) => {
          if (!el.isDeleted && (!el.locked || ctx.allowLocked)) toDelete.add(el.id);
        });
      }
      if (toDelete.size === 0) return record(false, 'Brak wskazanych elementów do usunięcia.');

      let count = 0;
      const deletedSet = new Set<string>();
      const mapped = ctx.state.elements.map((el) => {
        if (!el.isDeleted && toDelete.has(el.id) && (!el.locked || ctx.allowLocked)) {
          count += 1;
          deletedSet.add(el.id);
          return bumpElementVersion({ ...el, isDeleted: true });
        }
        return el;
      });
      ctx.state.elements = validateAndRepairBindings(
        mapped.map((el) => {
          if (el.isDeleted) return el;
          const sCleared = el.startBinding && deletedSet.has(el.startBinding.elementId) ? null : el.startBinding;
          const eCleared = el.endBinding && deletedSet.has(el.endBinding.elementId) ? null : el.endBinding;
          return sCleared !== el.startBinding || eCleared !== el.endBinding
            ? { ...el, startBinding: sCleared, endBinding: eCleared }
            : el;
        }),
      );
      ctx.state.selectedIds = ctx.state.selectedIds.filter((id) => !deletedSet.has(id));
      if (count > 0) {
        ctx.changedElements = true;
        ctx.changedSelection = true;
      }
      return record(count > 0, `Usunięto ${count} elementów.`, { deletedIds: Array.from(deletedSet) });
    }

    case 'set_element_frontend_code': {
      const targetId = resolveElementId(String(args.elementId || ''), ctx);
      if (!targetId) {
        return record(false, `Nie znaleziono elementu ${String(args.elementId)}`);
      }
      const idx = ctx.state.elements.findIndex((el) => el.id === targetId && !el.isDeleted);
      if (idx === -1) return record(false, 'Element nie istnieje.');
      const validation = validateAndSanitizeHtmlCss(
        typeof args.html === 'string' ? args.html : '',
        typeof args.css === 'string' ? args.css : '',
      );
      if (!validation.valid) {
        return record(false, `Kod HTML/CSS odrzucony przez walidator: ${validation.issues.join('; ')}`);
      }
      let updatedEl = updateElementFrontendCode(ctx.state.elements[idx], {
        html: validation.sanitizedHtml,
        css: validation.sanitizedCss,
        enabled: args.enabled !== false,
      });
      if (typeof args.width === 'number' && args.width >= 60) {
        updatedEl = { ...updatedEl, width: Math.min(1200, Math.round(args.width)) };
      }
      if (typeof args.height === 'number' && args.height >= 40) {
        updatedEl = { ...updatedEl, height: Math.min(1200, Math.round(args.height)) };
      }
      if (typeof args.title === 'string' && args.title.trim()) {
        updatedEl = { ...updatedEl, text: args.title.trim() };
      }
      updatedEl = {
        ...updatedEl,
        customData: {
          ...(updatedEl.customData ?? {}),
          isCustomCodeElement: true,
        },
      };
      ctx.state.elements[idx] = updatedEl;
      let savedCustomBlockId: string | undefined;
      if (
        (typeof args.saveAsCustomBlock === 'string' && args.saveAsCustomBlock.trim()) ||
        args.saveAsCustomBlock === true
      ) {
        const blockTitle =
          typeof args.saveAsCustomBlock === 'string' && args.saveAsCustomBlock.trim()
            ? args.saveAsCustomBlock.trim()
            : updatedEl.text?.trim() || 'Custom AI Element';
        const manifest = registerCustomCodeBlock({
          title: blockTitle,
          width: updatedEl.width,
          height: updatedEl.height,
          html: validation.sanitizedHtml,
          css: validation.sanitizedCss,
        });
        savedCustomBlockId = manifest.id;
      }
      ctx.changedElements = true;
      return record(
        true,
        `Ustawiono zsanityzowany kod HTML+CSS na elemencie ${targetId}${savedCustomBlockId ? ` (zapisano w katalogu: ${savedCustomBlockId})` : ''}`,
        { id: targetId, ...(savedCustomBlockId ? { savedCustomBlockId } : {}) },
      );
    }

    case 'arrange_elements': {
      const rawIds = Array.isArray(args.ids) && args.ids.length > 0 ? args.ids : null;
      const targetIds = rawIds
        ? rawIds
            .map((id) => resolveElementId(String(id), ctx))
            .filter((id): id is string => Boolean(id))
        : ctx.state.selectedIds.length > 0
          ? [...ctx.state.selectedIds]
          : [...ctx.lastCreatedIds];

      if (targetIds.length === 0) {
        return record(false, 'Brak elementów do uporządkowania.');
      }

      let next = ctx.state.elements;
      if (args.align) {
        next = alignSelectedElements(next, targetIds, args.align as AlignmentKind);
      }
      if (args.distribute) {
        next = distributeSelectedElements(next, targetIds, args.distribute as 'horizontal' | 'vertical');
      }
      if (args.groupAction === 'group') {
        next = groupElements(next, targetIds);
      } else if (args.groupAction === 'ungroup') {
        next = ungroupElements(next, targetIds);
      }
      if (args.zOrder) {
        next = reorderElements(next, targetIds, args.zOrder as ZOrderAction);
      }
      if (typeof args.wrapInFrameTitle === 'string' && args.wrapInFrameTitle.trim()) {
        const targets = next.filter((el) => !el.isDeleted && targetIds.includes(el.id));
        const box = getGroupBounds(targets);
        if (box) {
          const pad = 28;
          const frame = createElement({
            type: 'frame',
            x: box.x - pad,
            y: box.y - pad - 10,
            width: box.width + pad * 2,
            height: box.height + pad * 2 + 10,
            name: args.wrapInFrameTitle.trim(),
            strokeColor: '#6965db',
            backgroundColor: 'rgba(105, 101, 219, 0.04)',
          });
          const set = new Set(targetIds);
          next = [frame, ...next.map((el) => (set.has(el.id) ? { ...el, frameId: frame.id } : el))];
        }
      }

      ctx.state.elements = next;
      ctx.changedElements = true;
      return record(true, `Uporządkowano ${targetIds.length} el.`, { targetIds });
    }

    case 'import_mermaid': {
      const code = String(args.code || '').trim();
      const parsed = importMermaidToElements(code);
      if (parsed.error || parsed.elements.length === 0) {
        return record(false, parsed.error || 'Nie udało się sparsować diagramu Mermaid.');
      }
      const box = getGroupBounds(parsed.elements) ?? { x: 0, y: 0, width: 600, height: 320 };
      const pos = resolvePlacementCoords(args, box.width, box.height, ctx);
      const dx = pos.x - box.x;
      const dy = pos.y - box.y;
      const placed = parsed.elements.map((el) => translateElement(el, dx, dy));
      addCreatedElements(ctx, placed);
      return record(true, `Zaimportowano diagram Mermaid (${placed.length} el.)`, {
        createdIds: placed.map((e) => e.id),
      });
    }

    case 'import_chart': {
      const csv = String(args.csv || '').trim();
      const allowedKinds = new Set<ChartKind>(['bar', 'line', 'pie', 'area', 'donut', 'radar', 'funnel', 'stacked_bar']);
      const reqKind = String(args.kind || 'bar').trim().toLowerCase() as ChartKind;
      const kind = allowedKinds.has(reqKind) ? reqKind : 'bar';
      const pos = resolvePlacementCoords(args, 460, 320, ctx);
      const imported = importChartFromDelimitedData(csv, kind, pos.x, pos.y);
      if (imported.error || imported.elements.length === 0) {
        return record(false, imported.error || 'Nie udało się wygenerować wykresu z danych.');
      }
      addCreatedElements(ctx, imported.elements);
      return record(true, `Utworzono wykres ${kind} (${imported.elements.length} el.)`, {
        createdIds: imported.elements.map((e) => e.id),
      });
    }

    case 'control_viewport': {
      const active = ctx.state.elements.filter((el) => !el.isDeleted);
      if (Array.isArray(args.selectIds)) {
        ctx.state.selectedIds = args.selectIds
          .map((id) => resolveElementId(String(id), ctx))
          .filter((id): id is string => Boolean(id));
        ctx.changedSelection = true;
      } else if (args.selectByFilter && typeof args.selectByFilter === 'object') {
        const f = args.selectByFilter as {
          type?: unknown;
          query?: unknown;
          frameId?: unknown;
          box?: { x?: unknown; y?: unknown; width?: unknown; height?: unknown };
        };
        const filterFrame = typeof f.frameId === 'string' ? resolveElementId(f.frameId, ctx) : null;
        const filterType = typeof f.type === 'string' ? f.type.trim().toLowerCase() : '';
        const filterQ = typeof f.query === 'string' ? f.query.trim().toLowerCase() : '';
        const filterBox =
          f.box && typeof f.box.x === 'number' && typeof f.box.y === 'number'
            ? {
                x: f.box.x,
                y: f.box.y,
                width: Math.max(10, Number(f.box.width) || 300),
                height: Math.max(10, Number(f.box.height) || 300),
              }
            : null;
        ctx.state.selectedIds = active
          .filter((el) => {
            if (filterType && el.type.toLowerCase() !== filterType) return false;
            if (filterFrame && el.frameId !== filterFrame) return false;
            if (filterQ) {
              const smart = getSmartBlockPayload(el);
              const hay = `${el.text ?? ''} ${el.name ?? ''} ${smart?.shapeId ?? ''} ${smart?.props?.title ?? ''}`.toLowerCase();
              if (!hay.includes(filterQ)) return false;
            }
            if (filterBox && !boxesOverlap(getElementBounds(el), filterBox, 0)) return false;
            return true;
          })
          .map((el) => el.id);
        ctx.changedSelection = true;
      }
      const rawZoomAct = typeof args.zoomAction === 'string' ? args.zoomAction.trim() : '';
      const cameraAct =
        typeof args.cameraAction === 'string' && args.cameraAction !== 'none'
          ? args.cameraAction
          : rawZoomAct === 'fit'
            ? 'fit_all'
            : rawZoomAct === 'focus_ids'
              ? 'fit_selection'
              : rawZoomAct;

      if (cameraAct === 'fit_all') {
        ctx.state.camera = computeFitToContentCamera(
          active,
          ctx.state.viewportWidth,
          ctx.state.viewportHeight,
        );
        ctx.changedCamera = true;
      } else if (cameraAct === 'fit_selection') {
        const sel = active.filter((el) => ctx.state.selectedIds.includes(el.id));
        ctx.state.camera = computeFitToContentCamera(
          sel.length > 0 ? sel : active,
          ctx.state.viewportWidth,
          ctx.state.viewportHeight,
        );
        ctx.changedCamera = true;
      } else if (cameraAct === 'pan_to' && typeof args.x === 'number' && typeof args.y === 'number') {
        const zoom = typeof args.zoom === 'number' && args.zoom > 0.1
          ? Math.min(4, Math.max(0.15, args.zoom))
          : ctx.state.camera.zoom || 1;
        ctx.state.camera = {
          zoom,
          scrollX: (ctx.state.viewportWidth || 1280) / 2 - args.x * zoom,
          scrollY: (ctx.state.viewportHeight || 720) / 2 - args.y * zoom,
        };
        ctx.changedCamera = true;
      } else if (
        cameraAct === 'set_zoom' ||
        cameraAct === 'zoom_in' ||
        cameraAct === 'zoom_out' ||
        cameraAct === 'reset'
      ) {
        const oldCam = ctx.state.camera;
        const oldZoom = Math.max(0.1, oldCam.zoom || 1);
        const vw = ctx.state.viewportWidth || 1280;
        const vh = ctx.state.viewportHeight || 720;
        const centerWorldX = (vw / 2 - oldCam.scrollX) / oldZoom;
        const centerWorldY = (vh / 2 - oldCam.scrollY) / oldZoom;
        const nextZoom =
          cameraAct === 'reset'
            ? 1
            : cameraAct === 'zoom_in'
              ? Math.min(4, oldZoom * 1.25)
              : cameraAct === 'zoom_out'
                ? Math.max(0.15, oldZoom * 0.8)
                : typeof args.zoom === 'number' && args.zoom > 0
                  ? Math.min(4, Math.max(0.15, args.zoom))
                  : oldZoom;
        ctx.state.camera = {
          zoom: nextZoom,
          scrollX: vw / 2 - centerWorldX * nextZoom,
          scrollY: vh / 2 - centerWorldY * nextZoom,
        };
        ctx.changedCamera = true;
      }
      if (args.theme === 'light' || args.theme === 'dark') {
        ctx.state.theme = args.theme;
        ctx.changedTheme = true;
      }
      if (typeof args.activeTool === 'string' && args.activeTool.trim()) {
        const rawTool = args.activeTool.trim().toLowerCase();
        const mappedTool = VALID_CANVAS_TOOL_IDS.has(rawTool as ToolId)
          ? (rawTool as ToolId)
          : TOOL_ID_ALIASES[rawTool];
        if (!mappedTool) {
          return record(false, `Nieobsługiwane narzędzie activeTool "${args.activeTool}".`);
        }
        ctx.state.activeTool = mappedTool;
        ctx.changedTool = true;
      }
      return record(true, 'Zaktualizowano widok / narzędzie AI.', {
        camera: ctx.state.camera,
        theme: ctx.state.theme,
        activeTool: ctx.state.activeTool,
        selectedIds: ctx.state.selectedIds,
      });
    }

    case 'auto_layout_elements': {
      const rawIds = Array.isArray(args.ids)
        ? args.ids.map((id) => resolveElementId(String(id), ctx)).filter((id): id is string => Boolean(id))
        : undefined;
      const dir = (typeof args.direction === 'string' ? args.direction : 'LR') as EngineAutoLayoutDirection;
      const arranged = autoLayoutElements(ctx.state.elements, rawIds?.length ? rawIds : undefined, {
        direction: dir,
        gapX: typeof args.gapX === 'number' ? args.gapX : undefined,
        gapY: typeof args.gapY === 'number' ? args.gapY : undefined,
        resizeFrames: args.resizeFrames !== false,
      });
      ctx.state.elements = arranged;
      ctx.changedElements = true;
      return record(true, `Ułożono diagram automatycznie (${dir})`, { direction: dir });
    }

    case 'apply_design_theme': {
      const themeId = String(args.themeId || 'indigo_pro').trim();
      if (!DESIGN_THEMES.some((t) => t.id === themeId)) {
        return record(false, `Nieznany motyw "${themeId}". Dostępne: ${DESIGN_THEMES.map((t) => t.id).join(', ')}`);
      }
      const rawIds = Array.isArray(args.ids)
        ? args.ids.map((id) => resolveElementId(String(id), ctx)).filter((id): id is string => Boolean(id))
        : undefined;
      ctx.state.elements = applyDesignThemeToElements(
        ctx.state.elements,
        themeId,
        rawIds?.length ? rawIds : undefined,
      );
      ctx.changedElements = true;
      return record(true, `Zastosowano motyw „${themeId}”`, { themeId });
    }

    case 'duplicate_elements': {
      const rawIds = Array.isArray(args.ids) && args.ids.length > 0
        ? args.ids.map((id) => resolveElementId(String(id), ctx)).filter((id): id is string => Boolean(id))
        : ctx.state.selectedIds.length > 0
          ? ctx.state.selectedIds
          : ctx.lastCreatedIds;
      if (rawIds.length === 0) {
        return record(false, 'Brak elementów do zduplikowania.');
      }
      const res =
        typeof args.rows === 'number' || typeof args.cols === 'number'
          ? duplicateGridPattern(
              ctx.state.elements,
              rawIds,
              Number(args.rows) || 1,
              Number(args.cols) || 2,
              Number(args.dx) || 28,
              Number(args.dy) || 28,
            )
          : duplicateSelectedElements(
              ctx.state.elements,
              rawIds,
              typeof args.dx === 'number' ? args.dx : 32,
              typeof args.dy === 'number' ? args.dy : 32,
            );
      ctx.state.elements = res.nextElements;
      ctx.lastCreatedIds.push(...res.duplicatedIds);
      ctx.changedElements = true;
      return record(true, `Zduplikowano ${res.duplicatedIds.length} el.`, {
        createdIds: res.duplicatedIds,
      });
    }

    case 'morph_element': {
      const targetId = resolveElementId(String(args.elementId || ''), ctx);
      if (!targetId) return record(false, `Nie znaleziono elementu ${String(args.elementId)}`);
      const idx = ctx.state.elements.findIndex((el) => el.id === targetId && !el.isDeleted);
      if (idx === -1) return record(false, 'Element nie istnieje.');
      const targetType = String(args.targetType || 'rectangle') as MorphTargetType;
      ctx.state.elements[idx] = morphShapeElement(ctx.state.elements[idx], targetType);
      ctx.changedElements = true;
      return record(true, `Przekształcono kształt ${targetId} -> ${targetType}`, { id: targetId, targetType });
    }

    case 'audit_diagram_quality': {
      const inspector = new OffscreenVisualInspector();
      const rawIds = Array.isArray(args.ids)
        ? args.ids.map((id) => resolveElementId(String(id), ctx)).filter((id): id is string => Boolean(id))
        : undefined;
      const report = inspector.inspect({
        elements: ctx.state.elements,
        files: {},
        theme: ctx.state.theme,
        targetGeneratedIds: rawIds?.length ? rawIds : undefined,
      });
      inspector.dispose();
      return record(true, `Ocena jakości tablicy: ${report.visualScore}/100 (${report.issues.length} uwag)`, {
        visualScore: report.visualScore,
        passed: report.passed,
        metrics: report.metrics,
        issues: report.issues.slice(0, 20),
      });
    }

    case 'fix_overlaps_and_routing': {
      const minGap = typeof args.minGap === 'number' ? Math.max(12, args.minGap) : 28;
      let next = resolveElementOverlaps(ctx.state.elements, undefined, minGap);
      next = next.map((el) =>
        !el.isDeleted && (el.type === 'arrow' || el.type === 'line')
          ? rerouteElbowConnector(el, next)
          : el,
      );
      ctx.state.elements = validateAndRepairBindings(next);
      ctx.changedElements = true;
      return record(true, 'Rozwiązano kolizje i zoptymalizowano trasowanie łączników.');
    }

    case 'batch_create_diagram': {
      const rawNodes = Array.isArray(args.nodes) ? args.nodes : [];
      if (rawNodes.length === 0) return record(false, 'Brak węzłów w batch_create_diagram.');
      const dir = (args.direction === 'TD' || args.direction === 'grid' ? args.direction : 'LR') as EngineAutoLayoutDirection;
      const estW = dir === 'TD' ? 420 : Math.min(1200, rawNodes.length * 260);
      const estH = dir === 'TD' ? Math.min(1000, rawNodes.length * 160) : 340;
      const origin = findFreeSpace(ctx.state, estW, estH, {
        relation: (args.placement as PlacementRelation | undefined) ?? 'viewport',
      });

      const createdNodes: BaseElement[] = [];
      const refToId = new Map<string, string>();
      rawNodes.forEach((rn, idx) => {
        if (!rn || typeof rn !== 'object') return;
        const item = rn as Record<string, unknown>;
        const ref = String(item.ref || `n${idx + 1}`).trim();
        const title = String(item.title || ref);
        const subtitle = typeof item.subtitle === 'string' ? item.subtitle : undefined;
        const shapeId = typeof item.shapeId === 'string' && getSmartShapeManifest(item.shapeId)
          ? item.shapeId
          : 'arch.microservice';
        const nx = dir === 'TD' ? origin.x + (idx % 2) * 260 : origin.x + idx * 270;
        const ny = dir === 'TD' ? origin.y + idx * 145 : origin.y + (idx % 2) * 140;
        const nodeEl = createSmartElement(shapeId, nx, ny, {
          props: { title, ...(subtitle ? { subtitle } : {}) },
        });
        createdNodes.push(nodeEl);
        refToId.set(ref, nodeEl.id);
        ctx.refMap.set(ref, nodeEl.id);
      });

      const nodeMap = new Map(createdNodes.map((n) => [n.id, n]));
      const rawEdges = Array.isArray(args.edges) ? args.edges : [];
      const createdArrows: BaseElement[] = [];
      for (const re of rawEdges) {
        if (!re || typeof re !== 'object') continue;
        const eObj = re as Record<string, unknown>;
        const fromId = refToId.get(String(eObj.from || '').trim()) ?? resolveElementId(String(eObj.from || ''), ctx);
        const toId = refToId.get(String(eObj.to || '').trim()) ?? resolveElementId(String(eObj.to || ''), ctx);
        if (!fromId || !toId || fromId === toId) continue;
        const fromEl = nodeMap.get(fromId) ?? ctx.state.elements.find((e) => e.id === fromId);
        const toEl = nodeMap.get(toId) ?? ctx.state.elements.find((e) => e.id === toId);
        if (!fromEl || !toEl) continue;

        const pStart = getTargetPortPoint(fromEl, boundsCenter(getElementBounds(toEl)));
        const pEnd = getTargetPortPoint(toEl, boundsCenter(getElementBounds(fromEl)));
        const pts = routeObstacleAvoidingElbow(pStart, pEnd, fromEl, toEl, createdNodes);
        const orig = pts[0];
        createdArrows.push(
          createLinearElement({
            type: 'arrow',
            x: orig.x,
            y: orig.y,
            points: pts.map((p) => ({ x: p.x - orig.x, y: p.y - orig.y })),
            startBinding: createEndBinding(fromEl, pStart),
            endBinding: createEndBinding(toEl, pEnd),
            elbowed: true,
            strokeStyle: eObj.dashed ? 'dashed' : 'solid',
            strokeColor: '#334155',
            endArrowhead: 'arrow',
            text: typeof eObj.label === 'string' ? eObj.label : undefined,
          }),
        );
      }

      const combined = [...ctx.state.elements, ...createdNodes, ...createdArrows];
      const laidOut = autoLayoutElements(
        combined,
        createdNodes.map((n) => n.id),
        { direction: dir },
      );

      let finalElements = validateAndRepairBindings(laidOut);
      if (args.wrapInFrame !== false) {
        const placedNodes = finalElements.filter((e) => createdNodes.some((cn) => cn.id === e.id));
        const box = getGroupBounds(placedNodes);
        if (box) {
          const frame = createElement({
            type: 'frame',
            x: Math.round(box.x - 32),
            y: Math.round(box.y - 54),
            width: Math.round(box.width + 64),
            height: Math.round(box.height + 86),
            name: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Diagram AI',
            strokeColor: '#6965db',
            backgroundColor: 'rgba(105, 101, 219, 0.05)',
          });
          const idSet = new Set([...createdNodes.map((n) => n.id), ...createdArrows.map((a) => a.id)]);
          finalElements = [
            frame,
            ...finalElements.map((e) => (idSet.has(e.id) ? { ...e, frameId: frame.id } : e)),
          ];
        }
      }

      ctx.state.elements = finalElements;
      ctx.lastCreatedIds.push(...createdNodes.map((n) => n.id), ...createdArrows.map((a) => a.id));
      ctx.changedElements = true;
      return record(true, `Utworzono diagram batch (${createdNodes.length} węzłów, ${createdArrows.length} krawędzi)`, {
        createdIds: createdNodes.map((n) => n.id),
      });
    }

    case 'align_elements_smart': {
      const targetIds = resolveTargetIds(args, ctx);
      if (targetIds.length < 2) {
        return record(false, 'Wskaż co najmniej 2 elementy do wyrównania.');
      }
      const mode = String(args.mode ?? 'left');
      if (mode === 'distribute_h' || mode === 'distribute_v') {
        ctx.state.elements = distributeSelectedElements(
          ctx.state.elements,
          targetIds,
          mode === 'distribute_h' ? 'horizontal' : 'vertical',
        );
      } else if (mode === 'grid') {
        const cols = Math.max(1, Math.min(8, Number(args.columns ?? 3)));
        const gap = Math.max(16, Number(args.gap ?? 28));
        const idSet = new Set(targetIds);
        const targets = ctx.state.elements.filter((e) => !e.isDeleted && idSet.has(e.id));
        const originX = Math.min(...targets.map((t) => t.x));
        const originY = Math.min(...targets.map((t) => t.y));
        const colW = Math.max(...targets.map((t) => t.width), 160);
        const rowH = Math.max(...targets.map((t) => t.height), 90);
        const posMap = new Map<string, { x: number; y: number }>();
        targets.forEach((el, idx) => {
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          posMap.set(el.id, { x: Math.round(originX + c * (colW + gap)), y: Math.round(originY + r * (rowH + gap)) });
        });
        ctx.state.elements = validateAndRepairBindings(
          ctx.state.elements.map((el) => {
            const p = posMap.get(el.id);
            return p ? bumpElementVersion({ ...el, x: p.x, y: p.y }) : el;
          }),
        );
      } else {
        ctx.state.elements = alignSelectedElements(
          ctx.state.elements,
          targetIds,
          mode as AlignmentKind,
        );
      }
      ctx.changedElements = true;
      return record(true, `Wyrównano ${targetIds.length} elementów (${mode}).`);
    }

    case 'group_into_frame': {
      const targetIds = resolveTargetIds(args, ctx).filter((id) => {
        const found = ctx.state.elements.find((e) => e.id === id);
        return found && found.type !== 'frame';
      });
      if (targetIds.length === 0) {
        return record(false, 'Brak elementów do zamknięcia w ramce.');
      }
      const idSet = new Set(targetIds);
      const targets = ctx.state.elements.filter((e) => !e.isDeleted && idSet.has(e.id));
      const bounds = getGroupBounds(targets);
      if (!bounds) {
        return record(false, 'Nie można wyznaczyć granic zaznaczenia.');
      }
      const pad = Math.max(20, Number(args.padding ?? 32));
      const frame = createElement({
        type: 'frame',
        x: Math.round(bounds.x - pad),
        y: Math.round(bounds.y - pad - 20),
        width: Math.round(bounds.width + pad * 2),
        height: Math.round(bounds.height + pad * 2 + 20),
        name: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Sekcja AI',
        strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : '#6965db',
        backgroundColor: 'rgba(105, 101, 219, 0.05)',
      });
      ctx.state.elements = [
        frame,
        ...ctx.state.elements.map((e) => (idSet.has(e.id) ? bumpElementVersion({ ...e, frameId: frame.id }) : e)),
      ];
      ctx.lastCreatedIds.push(frame.id);
      ctx.changedElements = true;
      return record(true, `Zamknięto ${targets.length} elementów w ramce "${frame.name}".`, {
        createdIds: [frame.id],
      });
    }

    case 'create_smart_grid': {
      const cards = Array.isArray(args.cards) ? args.cards : [];
      if (cards.length === 0) return record(false, 'Lista cards jest pusta.');
      const cols = Math.max(1, Math.min(6, Number(args.columns ?? 3)));
      const gap = 28;
      const cellW = 220;
      const cellH = 112;
      const rows = Math.ceil(cards.length / cols);
      const totalW = cols * cellW + (cols - 1) * gap;
      const totalH = rows * cellH + (rows - 1) * gap;
      const origin = resolvePlacementCoords(args, totalW, totalH, ctx);
      const created: BaseElement[] = [];
      cards.forEach((rawCard, idx) => {
        const card = rawCard as { title?: string; subtitle?: string; shapeId?: string };
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const x = Math.round(origin.x + c * (cellW + gap));
        const y = Math.round(origin.y + r * (cellH + gap));
        const shapeId = typeof card.shapeId === 'string' ? card.shapeId : 'flow.process';
        created.push(
          createSmartElement(shapeId, x, y, {
            title: String(card.title ?? `Karta ${idx + 1}`),
            subtitle: card.subtitle ? String(card.subtitle) : '',
          }),
        );
      });
      if (args.wrapInFrame !== false) {
        const frame = createElement({
          type: 'frame',
          x: Math.round(origin.x - 28),
          y: Math.round(origin.y - 52),
          width: Math.round(totalW + 56),
          height: Math.round(totalH + 80),
          name: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Siatka Smart',
          strokeColor: '#4f46e5',
          backgroundColor: 'rgba(79, 70, 229, 0.05)',
        });
        created.forEach((el) => {
          el.frameId = frame.id;
        });
        addCreatedElements(ctx, [frame, ...created]);
      } else {
        addCreatedElements(ctx, created);
      }
      return record(true, `Utworzono siatkę ${cards.length} kart (${cols} kol.).`, {
        createdIds: created.map((c) => c.id),
      });
    }

    case 'connect_sequence_chain': {
      const rawIds = Array.isArray(args.nodeIds) ? args.nodeIds : [];
      const labels = Array.isArray(args.labels) ? args.labels : [];
      const resolvedIds = rawIds
        .map((id) => resolveElementId(String(id), ctx))
        .filter((id): id is string => Boolean(id));
      if (resolvedIds.length < 2) {
        return record(false, 'Wymagane są minimum 2 istniejące węzły do połączenia sekwencji.');
      }
      const arrows: BaseElement[] = [];
      for (let i = 0; i < resolvedIds.length - 1; i++) {
        const fromEl = ctx.state.elements.find((e) => e.id === resolvedIds[i]);
        const toEl = ctx.state.elements.find((e) => e.id === resolvedIds[i + 1]);
        if (!fromEl || !toEl) continue;
        const p1 = getTargetPortPoint(fromEl, boundsCenter(getElementBounds(toEl)));
        const p2 = getTargetPortPoint(toEl, boundsCenter(getElementBounds(fromEl)));
        const arrow = createLinearElement('arrow', p1, {
          strokeStyle: args.dashed ? 'dashed' : 'solid',
          strokeColor: '#334155',
          endArrowhead: 'arrow',
          elbowed: args.elbowed !== false,
          text: typeof labels[i] === 'string' ? String(labels[i]) : undefined,
        });
        const worldPts = routeObstacleAvoidingElbow(
          p1,
          p2,
          fromEl,
          toEl,
          ctx.state.elements,
        );
        const originPt = worldPts[0] ?? p1;
        arrow.x = originPt.x;
        arrow.y = originPt.y;
        arrow.points = worldPts.map((pt) => ({ x: pt.x - originPt.x, y: pt.y - originPt.y }));
        const lastPt = worldPts[worldPts.length - 1] ?? p2;
        arrow.width = lastPt.x - originPt.x;
        arrow.height = lastPt.y - originPt.y;
        arrow.startBinding = createEndBinding(fromEl, p1, ctx.state.elements);
        arrow.endBinding = createEndBinding(toEl, p2, ctx.state.elements);
        arrows.push(arrow);
      }
      ctx.state.elements = validateAndRepairBindings([...ctx.state.elements, ...arrows]);
      ctx.lastCreatedIds.push(...arrows.map((a) => a.id));
      ctx.changedElements = true;
      return record(true, `Połączono sekwencyjnie ${resolvedIds.length} elementów (${arrows.length} strzałek).`, {
        createdIds: arrows.map((a) => a.id),
      });
    }

    case 'inspect_canvas_health': {
      const scorecard = evaluateDiagramQualityScorecard(ctx.state.elements);
      const topology = analyzeGraphTopology(ctx.state.elements);
      return record(true, `Wynik jakości sceny: ${scorecard.overall}/100 (${scorecard.issues.length} uwag).`, {
        data: {
          scorecard,
          nodeCount: topology.nodeIds.length,
          edgeCount: topology.edgeIds.length,
          brokenEdges: topology.brokenEdgeIds.length,
          cycles: topology.hasCycles,
        },
      });
    }

    case 'convert_notes_to_diagram': {
      const notes = ctx.state.elements.filter((e) => !e.isDeleted && e.type === 'note');
      if (notes.length === 0) {
        return record(false, 'Brak karteczek (note) na tablicy do konwersji.');
      }
      const origin = findFreeSpace(ctx.state, notes.length * 250, 220, { relation: 'right_of_scene' });
      const createdNodes: BaseElement[] = [];
      const createdArrows: BaseElement[] = [];
      notes.slice(0, 12).forEach((note, idx) => {
        const lines = (note.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
        const heading = (lines[0] ?? `Krok ${idx + 1}`).replace(/^[💡✅⚠📌❓]\s*/, '').slice(0, 42);
        const subtitle = lines.slice(1).join(' ').slice(0, 56);
        const shapeId =
          idx === 0 ? 'flow.start' : idx === notes.length - 1 ? 'flow.end' : 'flow.process';
        createdNodes.push(
          createSmartElement(shapeId, origin.x + idx * 250, origin.y, {
            title: heading,
            subtitle,
          }),
        );
      });
      for (let i = 0; i < createdNodes.length - 1; i++) {
        const a = createdNodes[i];
        const b = createdNodes[i + 1];
        createdArrows.push(
          createLinearElement(
            'arrow',
            { x: a.x + a.width, y: a.y + a.height / 2 },
            {
              endArrowhead: 'arrow',
              strokeColor: '#334155',
              elbowed: true,
            },
          ),
        );
        const lastArrow = createdArrows[createdArrows.length - 1];
        lastArrow.points = [
          { x: 0, y: 0 },
          { x: b.x - (a.x + a.width), y: 0 },
        ];
        lastArrow.startBinding = { elementId: a.id, focus: 0, gap: 4 };
        lastArrow.endBinding = { elementId: b.id, focus: 0, gap: 4 };
      }
      const basePool = args.replaceNotes
        ? ctx.state.elements.filter((e) => e.type !== 'note')
        : ctx.state.elements;
      ctx.state.elements = validateAndRepairBindings([...basePool, ...createdNodes, ...createdArrows]);
      ctx.lastCreatedIds.push(...createdNodes.map((n) => n.id), ...createdArrows.map((a) => a.id));
      ctx.changedElements = true;
      return record(true, `Przekonwertowano ${createdNodes.length} notatek na diagram Smart.`, {
        createdIds: createdNodes.map((n) => n.id),
      });
    }

    case 'style_bucket_and_painter': {
      const mode = String(args.mode ?? 'fill');
      const now = Date.now();
      const bumpStyled = (el: BaseElement, patch: Partial<BaseElement>): BaseElement => ({
        ...el,
        ...patch,
        version: (el.version ?? 0) + 1,
        versionNonce: generateSeed(),
        updated: now,
      });

      const extractVisualStyle = (src: BaseElement): Partial<BaseElement> => ({
        strokeColor: src.strokeColor,
        backgroundColor: src.backgroundColor,
        fillStyle: src.fillStyle,
        strokeWidth: src.strokeWidth,
        strokeStyle: src.strokeStyle,
        roughness: src.roughness,
        opacity: src.opacity,
        roundness: src.roundness,
        ...(src.fontSize !== undefined ? { fontSize: src.fontSize } : {}),
        ...(src.fontFamily !== undefined ? { fontFamily: src.fontFamily } : {}),
        ...(src.textAlign !== undefined ? { textAlign: src.textAlign } : {}),
      });

      if (mode === 'sample_palette') {
        const srcIds = resolveTargetIds(
          {
            ids: args.copyStyleFromId ? [args.copyStyleFromId] : args.ids,
            targetId: args.copyStyleFromId ?? args.targetId,
          },
          ctx,
        );
        const src = ctx.state.elements.find((e) => !e.isDeleted && e.id === srcIds[0]);
        if (!src) {
          return record(false, 'Pipeta: nie znaleziono elementu źródłowego do pobrania stylu.');
        }
        return record(true, `Pobrano styl elementu ${src.id} (${src.type}).`, {
          sampledFromId: src.id,
          sampledStyle: extractVisualStyle(src),
        });
      }

      const targetIds = new Set(resolveTargetIds(args, ctx));
      if (targetIds.size === 0) {
        return record(false, 'Wiadro/Malarz: brak elementów docelowych (podaj ids lub zaznacz elementy).');
      }

      let stylePatch: Partial<BaseElement> = {};
      if (mode === 'copy_style') {
        const srcCandidates = resolveTargetIds(
          {
            ids: args.copyStyleFromId ? [args.copyStyleFromId] : undefined,
            targetId: args.copyStyleFromId,
          },
          ctx,
        );
        const src = ctx.state.elements.find((e) => !e.isDeleted && e.id === srcCandidates[0]);
        if (!src) {
          return record(false, 'Malarz: nie znaleziono elementu źródłowego (copyStyleFromId).');
        }
        stylePatch = extractVisualStyle(src);
      } else {
        if (typeof args.backgroundColor === 'string') stylePatch.backgroundColor = args.backgroundColor;
        if (typeof args.strokeColor === 'string') stylePatch.strokeColor = args.strokeColor;
        if (typeof args.fillStyle === 'string') stylePatch.fillStyle = args.fillStyle as BaseElement['fillStyle'];
        if (typeof args.strokeWidth === 'number') stylePatch.strokeWidth = args.strokeWidth;
        if (typeof args.strokeStyle === 'string') stylePatch.strokeStyle = args.strokeStyle as BaseElement['strokeStyle'];
        if (typeof args.roughness === 'number') stylePatch.roughness = args.roughness;
        if (typeof args.opacity === 'number') stylePatch.opacity = Math.max(0, Math.min(100, args.opacity));
        if (typeof args.fontSize === 'number') stylePatch.fontSize = args.fontSize;
        if (typeof args.fontFamily === 'string') stylePatch.fontFamily = args.fontFamily as BaseElement['fontFamily'];
        if (Object.keys(stylePatch).length === 0) {
          stylePatch.fillStyle = 'solid';
        }
      }

      let modifiedCount = 0;
      ctx.state.elements = ctx.state.elements.map((el) => {
        if (el.isDeleted || el.locked || !targetIds.has(el.id)) return el;
        modifiedCount += 1;
        return bumpStyled(el, stylePatch);
      });
      if (modifiedCount === 0) {
        return record(false, 'Żaden odblokowany element nie pasował do zmiany stylu.');
      }
      ctx.changedElements = true;
      return record(
        true,
        `${mode === 'copy_style' ? 'Skopiowano styl malarzem' : 'Wypełniono stylem'} na ${modifiedCount} elementach.`,
        { modifiedCount, targetIds: Array.from(targetIds) },
      );
    }

    case 'knife_split_element': {
      const getBoxForEl = (el: BaseElement) => {
        if (el.points && el.points.length > 0) {
          return getPointsBounds(getAbsolutePoints(el));
        }
        if (el.bezierNodes && el.bezierNodes.length > 0) {
          return getPointsBounds(sampleBezierSegments(el.x, el.y, el.bezierNodes, Boolean(el.closed), 10));
        }
        return {
          x: el.x,
          y: el.y,
          width: Math.max(1, Math.abs(el.width)),
          height: Math.max(1, Math.abs(el.height)),
        };
      };

      const explicitlyTargeted =
        Boolean(args.targetId) || (Array.isArray(args.ids) && args.ids.length > 0) || Boolean(args.direction);
      const explicitIds = explicitlyTargeted ? new Set(resolveTargetIds(args, ctx)) : null;

      const hasExplicitLine =
        typeof args.x1 === 'number' &&
        typeof args.y1 === 'number' &&
        typeof args.x2 === 'number' &&
        typeof args.y2 === 'number';

      if (!hasExplicitLine && (!explicitIds || explicitIds.size === 0)) {
        return record(false, 'Nożyczki: podaj odcinki cięcia (x1,y1,x2,y2) lub targetId + direction.');
      }

      const direction = String(args.direction ?? 'vertical');
      const now = Date.now();
      const splitCount = { done: 0 };
      const createdIds: string[] = [];
      const removedIds = new Set<string>();
      const nextElements: BaseElement[] = [];

      for (const el of ctx.state.elements) {
        if (el.isDeleted || el.locked || (explicitIds && !explicitIds.has(el.id))) {
          nextElements.push(el);
          continue;
        }
        if (el.type === 'frame' || el.type === 'text' || el.type === 'image' || el.type === 'embeddable') {
          nextElements.push(el);
          continue;
        }

        const eb = getBoxForEl(el);
        const cx = eb.x + eb.width / 2;
        const cy = eb.y + eb.height / 2;
        const pad = 24;
        const p1 = hasExplicitLine
          ? { x: Number(args.x1), y: Number(args.y1) }
          : direction === 'horizontal'
            ? { x: eb.x - pad, y: cy }
            : direction === 'diagonal'
              ? { x: eb.x - pad, y: eb.y - pad }
              : { x: cx, y: eb.y - pad };
        const p2 = hasExplicitLine
          ? { x: Number(args.x2), y: Number(args.y2) }
          : direction === 'horizontal'
            ? { x: eb.x + eb.width + pad, y: cy }
            : direction === 'diagonal'
              ? { x: eb.x + eb.width + pad, y: eb.y + eb.height + pad }
              : { x: cx, y: eb.y + eb.height + pad };

        const isPolylineType =
          el.type === 'line' ||
          el.type === 'arrow' ||
          el.type === 'freedraw' ||
          el.type === 'pencil' ||
          el.type === 'pen' ||
          el.type === 'brush' ||
          el.type === 'marker' ||
          el.type === 'calligraphy' ||
          el.type === 'spray' ||
          (el.type === 'bezier' && !el.closed);

        if (isPolylineType) {
          const pts =
            el.type === 'bezier' && el.bezierNodes?.length
              ? sampleBezierSegments(el.x, el.y, el.bezierNodes, false, 14)
              : getAbsolutePoints(el);
          const parts = splitPolylineByLine(pts, p1, p2);
          if (!parts) {
            nextElements.push(el);
            continue;
          }
          removedIds.add(el.id);
          splitCount.done += 1;
          for (const seg of parts) {
            const b = getPointsBounds(seg);
            if (el.type === 'bezier') {
              const piece = createBezierElement({
                type: 'bezier',
                x: b.x,
                y: b.y,
                width: Math.max(1, b.width),
                height: Math.max(1, b.height),
                strokeColor: el.strokeColor,
                backgroundColor: el.backgroundColor,
                fillStyle: el.fillStyle,
                strokeWidth: el.strokeWidth,
                strokeStyle: el.strokeStyle,
                opacity: el.opacity,
                roughness: 0,
                closed: false,
                bezierNodes: seg.map((p) => ({
                  x: p.x - b.x,
                  y: p.y - b.y,
                  inX: 0,
                  inY: 0,
                  outX: 0,
                  outY: 0,
                })),
              });
              createdIds.push(piece.id);
              nextElements.push(piece);
            } else {
              const piece: BaseElement = {
                ...el,
                id: generateElementId(),
                x: b.x,
                y: b.y,
                width: Math.max(1, b.width),
                height: Math.max(1, b.height),
                points: seg.map((p) => ({ x: p.x - b.x, y: p.y - b.y })),
                startBinding: null,
                endBinding: null,
                seed: generateSeed(),
                version: 1,
                versionNonce: generateSeed(),
                updated: now,
              };
              createdIds.push(piece.id);
              nextElements.push(piece);
            }
          }
          continue;
        }

        const poly = getElementOutlinePolygon(el);
        const parts = poly.length >= 3 ? splitPolygonByLine(poly, p1, p2) : null;
        if (!parts) {
          nextElements.push(el);
          continue;
        }
        removedIds.add(el.id);
        splitCount.done += 1;
        for (const subPoly of parts) {
          const b = getPointsBounds(subPoly);
          const piece = createBezierElement({
            type: 'bezier',
            x: b.x,
            y: b.y,
            width: Math.max(1, b.width),
            height: Math.max(1, b.height),
            strokeColor: el.strokeColor,
            backgroundColor: el.backgroundColor,
            fillStyle: el.fillStyle,
            strokeWidth: el.strokeWidth,
            strokeStyle: el.strokeStyle,
            opacity: el.opacity,
            roughness: el.roughness,
            closed: true,
            bezierNodes: subPoly.map((p) => ({
              x: p.x - b.x,
              y: p.y - b.y,
              inX: 0,
              inY: 0,
              outX: 0,
              outY: 0,
            })),
          });
          createdIds.push(piece.id);
          nextElements.push(piece);
        }
      }

      if (splitCount.done === 0) {
        return record(false, 'Nożyczki: linia cięcia nie przecięła żadnego kwalifikującego się elementu.');
      }

      const cleaned = nextElements.map((el) => {
        const sCleared = el.startBinding && removedIds.has(el.startBinding.elementId) ? null : el.startBinding;
        const eCleared = el.endBinding && removedIds.has(el.endBinding.elementId) ? null : el.endBinding;
        return sCleared !== el.startBinding || eCleared !== el.endBinding
          ? { ...el, startBinding: sCleared, endBinding: eCleared }
          : el;
      });
      ctx.state.elements = validateAndRepairBindings(cleaned);
      ctx.lastCreatedIds.push(...createdIds);
      ctx.changedElements = true;
      return record(
        true,
        `Przecięto ${splitCount.done} element(y) na ${createdIds.length} części.`,
        { splitCount: splitCount.done, createdIds, removedIds: Array.from(removedIds) },
      );
    }

    case 'eraser_tool': {
      const explicitIds =
        Boolean(args.targetId) || (Array.isArray(args.ids) && args.ids.length > 0)
          ? new Set(resolveTargetIds(args, ctx))
          : null;
      const area =
        args.area && typeof args.area === 'object'
          ? {
              x: Number((args.area as Record<string, unknown>).x ?? 0),
              y: Number((args.area as Record<string, unknown>).y ?? 0),
              width: Math.max(1, Number((args.area as Record<string, unknown>).width ?? 100)),
              height: Math.max(1, Number((args.area as Record<string, unknown>).height ?? 100)),
            }
          : null;
      const typeFilter = Array.isArray(args.typeFilter)
        ? new Set(args.typeFilter.map((t) => String(t)))
        : null;

      if (!explicitIds && !area && !typeFilter) {
        return record(false, 'Gumka: podaj ids/targetId, prostokąt area lub filtr typeFilter.');
      }

      const erasedIds = new Set<string>();
      let skippedLocked = 0;
      const now = Date.now();

      for (const el of ctx.state.elements) {
        if (el.isDeleted) continue;
        if (typeFilter && !typeFilter.has(el.type)) continue;
        if (explicitIds && !explicitIds.has(el.id)) continue;
        if (area) {
          const pts = el.points?.length
            ? getAbsolutePoints(el)
            : el.bezierNodes?.length
              ? sampleBezierSegments(el.x, el.y, el.bezierNodes, Boolean(el.closed), 8)
              : null;
          const eb = pts?.length
            ? getPointsBounds(pts)
            : { x: el.x, y: el.y, width: Math.abs(el.width), height: Math.abs(el.height) };
          const overlaps =
            eb.x < area.x + area.width &&
            eb.x + eb.width > area.x &&
            eb.y < area.y + area.height &&
            eb.y + eb.height > area.y;
          if (!overlaps) continue;
        }
        if (el.locked) {
          skippedLocked += 1;
          continue;
        }
        erasedIds.add(el.id);
      }

      if (erasedIds.size === 0) {
        return record(
          false,
          skippedLocked > 0
            ? `Gumka: pominięto ${skippedLocked} zablokowanych elementów.`
            : 'Gumka: żaden element nie pasował do kryteriów wymazania.',
        );
      }

      const next = ctx.state.elements.map((el) => {
        if (erasedIds.has(el.id)) {
          return {
            ...el,
            isDeleted: true,
            version: (el.version ?? 0) + 1,
            versionNonce: generateSeed(),
            updated: now,
          };
        }
        const sCleared = el.startBinding && erasedIds.has(el.startBinding.elementId) ? null : el.startBinding;
        const eCleared = el.endBinding && erasedIds.has(el.endBinding.elementId) ? null : el.endBinding;
        return sCleared !== el.startBinding || eCleared !== el.endBinding
          ? { ...el, startBinding: sCleared, endBinding: eCleared }
          : el;
      });

      ctx.state.elements = validateAndRepairBindings(next);
      ctx.changedElements = true;
      return record(true, `Wymazano ${erasedIds.size} elementów.`, {
        erasedIds: Array.from(erasedIds),
        skippedLocked,
      });
    }

    case 'measure_distance': {
      const boxFor = (el: BaseElement) => {
        const pts = el.points?.length
          ? getAbsolutePoints(el)
          : el.bezierNodes?.length
            ? sampleBezierSegments(el.x, el.y, el.bezierNodes, Boolean(el.closed), 8)
            : null;
        return pts?.length
          ? getPointsBounds(pts)
          : { x: el.x, y: el.y, width: Math.abs(el.width), height: Math.abs(el.height) };
      };

      let p1: { x: number; y: number } | null = null;
      let p2: { x: number; y: number } | null = null;
      let centerDist = 0;
      let edgeGap = 0;
      let overlapping = false;

      if (typeof args.fromId === 'string' && typeof args.toId === 'string') {
        const fromId = resolveTargetIds({ targetId: args.fromId }, ctx)[0];
        const toId = resolveTargetIds({ targetId: args.toId }, ctx)[0];
        const elA = ctx.state.elements.find((e) => !e.isDeleted && e.id === fromId);
        const elB = ctx.state.elements.find((e) => !e.isDeleted && e.id === toId);
        if (!elA || !elB) {
          return record(false, 'Miarka: nie znaleziono jednego z elementów (fromId/toId).');
        }
        const bA = boxFor(elA);
        const bB = boxFor(elB);
        const cA = { x: bA.x + bA.width / 2, y: bA.y + bA.height / 2 };
        const cB = { x: bB.x + bB.width / 2, y: bB.y + bB.height / 2 };
        centerDist = Math.hypot(cB.x - cA.x, cB.y - cA.y);
        const gapX = Math.max(0, Math.max(bA.x - (bB.x + bB.width), bB.x - (bA.x + bA.width)));
        const gapY = Math.max(0, Math.max(bA.y - (bB.y + bB.height), bB.y - (bA.y + bA.height)));
        edgeGap = Math.hypot(gapX, gapY);
        overlapping =
          bA.x < bB.x + bB.width &&
          bA.x + bA.width > bB.x &&
          bA.y < bB.y + bB.height &&
          bA.y + bA.height > bB.y;
        p1 = {
          x: Math.max(bA.x, Math.min(bA.x + bA.width, cB.x)),
          y: Math.max(bA.y, Math.min(bA.y + bA.height, cB.y)),
        };
        p2 = {
          x: Math.max(bB.x, Math.min(bB.x + bB.width, cA.x)),
          y: Math.max(bB.y, Math.min(bB.y + bB.height, cA.y)),
        };
      } else if (
        typeof args.x1 === 'number' &&
        typeof args.y1 === 'number' &&
        typeof args.x2 === 'number' &&
        typeof args.y2 === 'number'
      ) {
        p1 = { x: Number(args.x1), y: Number(args.y1) };
        p2 = { x: Number(args.x2), y: Number(args.y2) };
        centerDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        edgeGap = centerDist;
      } else {
        return record(false, 'Miarka: podaj fromId+toId albo współrzędne x1,y1,x2,y2.');
      }

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const spanDist = Math.hypot(dx, dy);
      const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
      const createdIds: string[] = [];

      if (Boolean(args.annotateOnCanvas)) {
        const displayPx = Math.round(edgeGap > 0 ? edgeGap : centerDist);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const line = createLinearElement({
          type: 'line',
          x: minX,
          y: minY,
          width: Math.max(1, Math.abs(dx)),
          height: Math.max(1, Math.abs(dy)),
          points: [
            { x: p1.x - minX, y: p1.y - minY },
            { x: p2.x - minX, y: p2.y - minY },
          ],
          startArrowhead: 'bar',
          endArrowhead: 'bar',
          strokeStyle: 'dashed',
          strokeWidth: 2,
          roughness: 0,
          strokeColor: typeof args.strokeColor === 'string' ? args.strokeColor : '#0284c7',
          text: `${displayPx} px`,
        });
        ctx.state.elements = [...ctx.state.elements, line];
        ctx.lastCreatedIds.push(line.id);
        createdIds.push(line.id);
        ctx.changedElements = true;
      }

      return record(
        true,
        `Pomiar: krawędź-krawędź ${Math.round(edgeGap)} px, środek-środek ${Math.round(centerDist)} px, kąt ${angleDeg}°, kolizja=${overlapping}.`,
        {
          edgeGapPx: Math.round(edgeGap * 10) / 10,
          centerDistancePx: Math.round(centerDist * 10) / 10,
          spanDistancePx: Math.round(spanDist * 10) / 10,
          dx: Math.round(dx * 10) / 10,
          dy: Math.round(dy * 10) / 10,
          angleDeg,
          overlapping,
          createdIds,
        },
      );
    }

    case 'boolean_or_transform': {
      const action = String(args.action ?? '');
      const targetIds = resolveTargetIds(args, ctx);
      if (targetIds.length === 0) {
        return record(false, `Transformacja (${action}): brak elementów docelowych.`);
      }

      if (action === 'boolean_union' || action === 'boolean_subtract' || action === 'boolean_intersect') {
        if (targetIds.length < 2) {
          return record(false, 'Operacja logiczna (boolean) wymaga co najmniej 2 elementów.');
        }
        const mode =
          action === 'boolean_union' ? 'union' : action === 'boolean_subtract' ? 'subtract' : 'intersect';
        let working = [...ctx.state.elements];
        let accId = targetIds[0];
        const createdIds: string[] = [];
        for (let i = 1; i < targetIds.length; i += 1) {
          const res = booleanCombineElements(working, accId, targetIds[i], mode);
          if (!res.createdIds.length) {
            return record(false, `Operacja ${action} nie utworzyła figury wynikowej (brak przecięcia lub pusty wynik).`);
          }
          working = res.nextElements;
          accId = res.createdIds[res.createdIds.length - 1];
          createdIds.push(accId);
        }
        ctx.state.elements = validateAndRepairBindings(working);
        ctx.lastCreatedIds.push(...createdIds);
        ctx.changedElements = true;
        return record(true, `Wykonano ${action} na ${targetIds.length} elementach.`, {
          resultId: accId,
          createdIds,
        });
      }

      if (action === 'flip_horizontal' || action === 'flip_vertical') {
        const flipped = flipSelectedElements(
          ctx.state.elements,
          targetIds,
          action === 'flip_horizontal' ? 'horizontal' : 'vertical',
        );
        ctx.state.elements = validateAndRepairBindings(flipped);
        ctx.changedElements = true;
        return record(true, `Odbito lustrzanie (${action}) ${targetIds.length} element(ów).`, {
          targetIds,
        });
      }

      if (action === 'rotate') {
        const deg = typeof args.rotationDeg === 'number' ? args.rotationDeg : 15;
        const deltaRad = (deg * Math.PI) / 180;
        const aroundGroup = args.aroundGroupCenter !== false;
        const idSet = new Set(targetIds);
        const targets = ctx.state.elements.filter((e) => !e.isDeleted && !e.locked && idSet.has(e.id));
        if (targets.length === 0) {
          return record(false, 'Obrót: wszystkie wskazane elementy są zablokowane lub usunięte.');
        }
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const el of targets) {
          minX = Math.min(minX, el.x);
          minY = Math.min(minY, el.y);
          maxX = Math.max(maxX, el.x + el.width);
          maxY = Math.max(maxY, el.y + el.height);
        }
        const groupPivot = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
        ctx.state.elements = validateAndRepairBindings(
          ctx.state.elements.map((el) => {
            if (el.isDeleted || el.locked || !idSet.has(el.id)) return el;
            const pivot = aroundGroup
              ? groupPivot
              : { x: el.x + el.width / 2, y: el.y + el.height / 2 };
            return rotateElementAroundPoint(el, pivot, deltaRad);
          }),
        );
        ctx.changedElements = true;
        return record(true, `Obrócono ${targets.length} element(ów) o ${deg}°.`, {
          targetIds: targets.map((t) => t.id),
          rotationDeg: deg,
        });
      }

      if (action === 'set_crop_shape') {
        const cropShape = String(args.cropShape ?? 'rounded') as NonNullable<BaseElement['cropShape']>;
        const idSet = new Set(targetIds);
        const now = Date.now();
        let count = 0;
        ctx.state.elements = ctx.state.elements.map((el) => {
          if (el.isDeleted || el.locked || !idSet.has(el.id)) return el;
          count += 1;
          return {
            ...el,
            cropShape,
            version: (el.version ?? 0) + 1,
            versionNonce: generateSeed(),
            updated: now,
          };
        });
        if (count === 0) return record(false, 'Kadrowanie: brak odblokowanych elementów.');
        ctx.changedElements = true;
        return record(true, `Ustawiono kształt kadrowania (${cropShape}) dla ${count} elementów.`, {
          targetIds,
          cropShape,
        });
      }

      if (action === 'toggle_reveal') {
        const idSet = new Set(targetIds);
        const now = Date.now();
        let count = 0;
        ctx.state.elements = ctx.state.elements.map((el) => {
          if (el.isDeleted || el.locked || !idSet.has(el.id)) return el;
          count += 1;
          const nextRevealed = typeof args.revealed === 'boolean' ? args.revealed : !Boolean(el.revealed);
          return {
            ...el,
            revealed: nextRevealed,
            version: (el.version ?? 0) + 1,
            versionNonce: generateSeed(),
            updated: now,
          };
        });
        if (count === 0) return record(false, 'Spoiler/Cenzura: brak odblokowanych elementów.');
        ctx.changedElements = true;
        return record(true, `Przełączono widoczność maski na ${count} elementach.`, { targetIds });
      }

      return record(false, `Nieobsługiwana akcja transformacji: ${action}`);
    }

    case 'draw_svg_illustration': {
      const svgRaw = typeof args.svg === 'string' ? args.svg.trim() : '';
      if (!svgRaw || !/</.test(svgRaw)) {
        return record(false, 'draw_svg_illustration: podaj poprawny kod SVG (<svg viewBox="0 0 260 260">...</svg>).');
      }
      const isBack = args.layerPlacement === 'back';
      const existingNonFrames = ctx.state.elements.filter((e) => !e.isDeleted && e.type !== 'frame');
      const existingSceneBox = existingNonFrames.length > 0 ? getGroupBounds(existingNonFrames) : null;

      let targetW = Math.max(80, Math.min(1400, Number(args.width) || (isBack ? 680 : 260)));
      let targetH = Math.max(80, Math.min(1000, Number(args.height) || (isBack ? 460 : 260)));
      let pos: { x: number; y: number };

      if (isBack && existingSceneBox && (typeof args.x !== 'number' || typeof args.y !== 'number')) {
        targetW = Math.max(
          520,
          Math.min(1400, Number(args.width) || Math.round(existingSceneBox.width + Math.max(320, existingSceneBox.width * 1.4))),
        );
        targetH = Math.max(
          360,
          Math.min(1000, Number(args.height) || Math.round(existingSceneBox.height + Math.max(200, existingSceneBox.height * 0.9))),
        );
        pos = {
          x: typeof args.x === 'number'
            ? args.x
            : Math.round(existingSceneBox.x + existingSceneBox.width / 2 - targetW / 2),
          y: typeof args.y === 'number'
            ? args.y
            : Math.round(existingSceneBox.y + existingSceneBox.height - targetH * 0.86),
        };
      } else {
        pos = resolvePlacementCoords(args, targetW, targetH, ctx);
      }

      const frameId = resolveElementId(args.frameId as string | undefined, ctx);
      const compiled = compileSvgToCanvasElements({
        svg: svgRaw,
        originX: pos.x,
        originY: pos.y,
        targetWidth: targetW,
        targetHeight: targetH,
        defaultStroke: ctx.state.theme === 'dark' ? '#e2e8f0' : '#1e293b',
        roughness: typeof args.roughness === 'number' ? args.roughness : 0,
        frameId,
        renderBehind: isBack,
      });

      if (compiled.elements.length === 0) {
        return record(
          false,
          'draw_svg_illustration: SVG nie zawierało żadnych widocznych prymitywów (<path>, <ellipse>, <circle>, <rect>, <polygon>, <line>).',
        );
      }

      addCreatedElements(
        ctx,
        compiled.elements,
        typeof args.ref === 'string' ? args.ref : undefined,
        isBack,
      );
      return record(
        true,
        `Narysowano spójną ilustrację wektorową (${compiled.elements.length} warstw${isBack ? ', warstwa tła' : ''}) w (${compiled.bounds.x}, ${compiled.bounds.y}).`,
        {
          createdIds: compiled.elements.map((e) => e.id),
          groupId: compiled.groupId,
          partCount: compiled.elements.length,
          bounds: compiled.bounds,
        },
      );
    }

    case 'figma_design_ops': {
      const action = String(args.action || '');
      const targetIds = resolveTargetIds(args, ctx);
      const primaryId =
        resolveElementId(args.frameId as string | undefined, ctx) ??
        resolveElementId(args.targetId as string | undefined, ctx) ??
        targetIds[0] ??
        null;

      if (action === 'set_auto_layout') {
        const frame = primaryId
          ? ctx.state.elements.find((e) => !e.isDeleted && e.id === primaryId && e.type === 'frame')
          : ctx.state.elements.find((e) => !e.isDeleted && e.type === 'frame');
        if (!frame) return record(false, 'set_auto_layout: nie znaleziono docelowej ramki Frame.');
        const dir = (typeof args.direction === 'string' ? args.direction : 'horizontal') as AutoLayoutDirection;
        const spec = {
          direction: dir,
          gap: typeof args.gap === 'number' ? Math.max(0, args.gap) : (frame.autoLayout?.gap ?? 12),
          paddingX: typeof args.paddingX === 'number' ? Math.max(0, args.paddingX) : (frame.autoLayout?.paddingX ?? 16),
          paddingY: typeof args.paddingY === 'number' ? Math.max(0, args.paddingY) : (frame.autoLayout?.paddingY ?? 16),
          alignItems: (typeof args.alignItems === 'string' ? args.alignItems : (frame.autoLayout?.alignItems ?? 'center')) as 'start' | 'center' | 'end' | 'stretch',
          wrap: dir === 'wrap',
        };
        const withSpec = ctx.state.elements.map((e) =>
          e.id === frame.id ? bumpElementVersion({ ...e, autoLayout: spec }) : e,
        );
        ctx.state.elements = dir !== 'none' ? applyFrameAutoLayout(withSpec, frame.id) : withSpec;
        ctx.changedElements = true;
        return record(true, `Ustawiono Auto Layout (${dir}, gap=${spec.gap}px) na ramce "${frame.name || frame.id}".`, { frameId: frame.id });
      }

      if (action === 'wrap_auto_layout') {
        const wrapIds = targetIds.filter((id) => {
          const f = ctx.state.elements.find((e) => e.id === id);
          return f && f.type !== 'frame';
        });
        if (wrapIds.length === 0) return record(false, 'wrap_auto_layout: brak elementów do zamknięcia w Auto-Layout Frame.');
        const targets = ctx.state.elements.filter((e) => !e.isDeleted && wrapIds.includes(e.id));
        const bounds = getGroupBounds(targets);
        if (!bounds) return record(false, 'Nie można policzyć granic zaznaczenia.');
        const dir = (typeof args.direction === 'string' ? args.direction : 'horizontal') as AutoLayoutDirection;
        const padX = typeof args.paddingX === 'number' ? Math.max(0, args.paddingX) : 16;
        const padY = typeof args.paddingY === 'number' ? Math.max(0, args.paddingY) : 16;
        const gap = typeof args.gap === 'number' ? Math.max(0, args.gap) : 12;
        const fid = generateElementId();
        const frame = createElement({
          type: 'frame',
          id: fid,
          x: Math.round(bounds.x - padX),
          y: Math.round(bounds.y - padY),
          width: Math.round(bounds.width + padX * 2),
          height: Math.round(bounds.height + padY * 2),
          name: typeof args.componentName === 'string' ? args.componentName : 'Auto Layout',
          clipContent: true,
          autoLayout: {
            direction: dir,
            gap,
            paddingX: padX,
            paddingY: padY,
            alignItems: (typeof args.alignItems === 'string' ? args.alignItems : 'center') as 'start' | 'center' | 'end' | 'stretch',
            wrap: dir === 'wrap',
          },
        });
        const setIds = new Set(wrapIds);
        const firstIdx = Math.max(0, ctx.state.elements.findIndex((e) => setIds.has(e.id)));
        const tagged = ctx.state.elements.map((e) =>
          setIds.has(e.id) ? bumpElementVersion({ ...e, frameId: fid }) : e,
        );
        const combined = [...tagged.slice(0, firstIdx), frame, ...tagged.slice(firstIdx)];
        ctx.state.elements = applyFrameAutoLayout(combined, fid);
        if (typeof args.ref === 'string') ctx.refMap.set(args.ref, fid);
        ctx.lastCreatedIds.push(fid);
        ctx.changedElements = true;
        return record(true, `Otulono ${wrapIds.length} el. w Auto-Layout Frame (${dir}).`, { frameId: fid });
      }

      if (action === 'set_constraints') {
        if (targetIds.length === 0) return record(false, 'set_constraints: wskaż elementy do zakotwiczenia.');
        const hC = (typeof args.horizontalConstraint === 'string' ? args.horizontalConstraint : 'left') as HorizontalConstraint;
        const vC = (typeof args.verticalConstraint === 'string' ? args.verticalConstraint : 'top') as VerticalConstraint;
        const setIds = new Set(targetIds);
        ctx.state.elements = ctx.state.elements.map((e) =>
          !e.isDeleted && (!e.locked || ctx.allowLocked) && setIds.has(e.id)
            ? bumpElementVersion({ ...e, constraints: { horizontal: hC, vertical: vC } })
            : e,
        );
        ctx.changedElements = true;
        return record(true, `Ustawiono Constraints H=${hC}, V=${vC} dla ${targetIds.length} el.`);
      }

      if (action === 'resize_frame_with_constraints') {
        const frame = primaryId
          ? ctx.state.elements.find((e) => !e.isDeleted && e.id === primaryId && e.type === 'frame')
          : undefined;
        if (!frame) return record(false, 'resize_frame_with_constraints: wskaż istniejącą ramkę Frame.');
        const nextFrame = bumpElementVersion({
          ...frame,
          width: typeof args.width === 'number' && args.width >= 32 ? args.width : frame.width,
          height: typeof args.height === 'number' && args.height >= 32 ? args.height : frame.height,
        });
        ctx.state.elements = applyFrameConstraintsOnResize(ctx.state.elements, frame, nextFrame);
        ctx.changedElements = true;
        return record(true, `Przeskalowano ramkę "${frame.name || frame.id}" do ${nextFrame.width}×${nextFrame.height} z zachowaniem Constraints.`);
      }

      if (action === 'create_component') {
        const idsToWrap = targetIds.length > 0 ? targetIds : (primaryId ? [primaryId] : []);
        const res = createComponentMaster(
          ctx.state.elements,
          idsToWrap,
          typeof args.componentName === 'string' ? args.componentName : undefined,
        );
        if (!res.masterId) return record(false, 'create_component: wybierz elementy do zamiany w komponent.');
        ctx.state.elements = res.elements;
        if (typeof args.ref === 'string') ctx.refMap.set(args.ref, res.masterId);
        ctx.lastCreatedIds.push(res.masterId);
        ctx.changedElements = true;
        return record(true, `Utworzono Komponent Master ❖ (${res.masterId}).`, { masterId: res.masterId });
      }

      if (action === 'instantiate_component') {
        if (!primaryId) return record(false, 'instantiate_component: podaj ID komponentu Master.');
        const ox = typeof args.offsetX === 'number' ? args.offsetX : 48;
        const oy = typeof args.offsetY === 'number' ? args.offsetY : 48;
        const res = instantiateComponent(ctx.state.elements, primaryId, ox, oy);
        if (!res.instanceId) return record(false, 'instantiate_component: nie znaleziono wskazanego komponentu.');
        ctx.state.elements = res.elements;
        if (typeof args.ref === 'string') ctx.refMap.set(args.ref, res.instanceId);
        ctx.lastCreatedIds.push(...res.createdIds);
        ctx.changedElements = true;
        return record(true, `Wstawiono instancję komponentu ◇ (${res.instanceId}).`, { instanceId: res.instanceId, createdIds: res.createdIds });
      }

      if (action === 'sync_components') {
        if (!primaryId) return record(false, 'sync_components: podaj ID komponentu Master.');
        ctx.state.elements = syncComponentInstances(ctx.state.elements, primaryId);
        ctx.changedElements = true;
        return record(true, `Zsynchronizowano instancje komponentu ${primaryId}.`);
      }

      if (action === 'detach_component') {
        if (!primaryId) return record(false, 'detach_component: podaj ID instancji komponentu.');
        ctx.state.elements = detachComponentInstance(ctx.state.elements, primaryId);
        ctx.changedElements = true;
        return record(true, `Odłączono instancję komponentu ${primaryId}.`);
      }

      if (action === 'set_mask') {
        if (targetIds.length === 0) return record(false, 'set_mask: wskaż elementy maskujące.');
        const maskVal = typeof args.isMask === 'boolean' ? args.isMask : true;
        const setIds = new Set(targetIds);
        ctx.state.elements = ctx.state.elements.map((e) =>
          !e.isDeleted && (!e.locked || ctx.allowLocked) && setIds.has(e.id) && e.type !== 'frame'
            ? bumpElementVersion({ ...e, isMask: maskVal })
            : e,
        );
        ctx.changedElements = true;
        return record(true, `Ustawiono isMask=${maskVal} dla ${targetIds.length} el.`);
      }

      if (action === 'set_prototype_link') {
        const srcId = resolveElementId(args.targetId as string | undefined, ctx) ?? targetIds[0];
        const dstFrameId = resolveElementId((args.targetFrameId ?? args.frameId) as string | undefined, ctx);
        if (!srcId) return record(false, 'set_prototype_link: podaj element źródłowy targetId.');
        ctx.state.elements = ctx.state.elements.map((e) =>
          e.id === srcId && (!e.locked || ctx.allowLocked)
            ? bumpElementVersion({
                ...e,
                prototypeLink: dstFrameId
                  ? { targetFrameId: dstFrameId, trigger: 'click', transition: 'slide' }
                  : null,
              })
            : e,
        );
        ctx.changedElements = true;
        return record(true, dstFrameId ? `Połączono prototyp ${srcId} -> ${dstFrameId}.` : `Usunięto link prototypu z ${srcId}.`);
      }

      if (action === 'apply_effects') {
        const applyIds = targetIds.length > 0 ? targetIds : (primaryId ? [primaryId] : []);
        if (applyIds.length === 0) return record(false, 'apply_effects: wskaż elementy docelowe.');
        const setIds = new Set(applyIds);
        ctx.state.elements = ctx.state.elements.map((e) => {
          if (e.isDeleted || (e.locked && !ctx.allowLocked) || !setIds.has(e.id)) return e;
          const prevEff = e.effects ?? {};
          const nextEff: VectorEffectsSpec = { ...prevEff };
          if (typeof args.gradientStartColor === 'string' && typeof args.gradientEndColor === 'string') {
            nextEff.gradientType = 'linear';
            nextEff.gradientAngleDeg = typeof args.gradientAngleDeg === 'number' ? args.gradientAngleDeg : (prevEff.gradientAngleDeg ?? 135);
            nextEff.gradientStartColor = args.gradientStartColor;
            nextEff.gradientEndColor = args.gradientEndColor;
          }
          if (typeof args.shadowBlur === 'number') {
            nextEff.shadowBlur = args.shadowBlur;
            nextEff.shadowColor = typeof args.shadowColor === 'string' ? args.shadowColor : (prevEff.shadowColor ?? 'rgba(15,23,42,0.24)');
            nextEff.shadowOffsetX = 0;
            nextEff.shadowOffsetY = 5;
          }
          if (typeof args.softBlurPx === 'number') nextEff.softBlurPx = args.softBlurPx;
          return bumpElementVersion({
            ...e,
            ...(typeof args.cornerRadius === 'number'
              ? { cornerRadius: Math.max(0, args.cornerRadius), roundness: args.cornerRadius > 0 }
              : {}),
            ...(typeof args.blendMode === 'string' ? { blendMode: args.blendMode as BlendMode } : {}),
            ...(nextEff.gradientStartColor ? { fillStyle: 'solid' as FillStyle } : {}),
            effects: nextEff,
          });
        });
        ctx.changedElements = true;
        return record(true, `Nałożono efekty Figma na ${applyIds.length} el.`);
      }

      if (action === 'inspect_dev_code') {
        const target = primaryId
          ? ctx.state.elements.find((e) => !e.isDeleted && e.id === primaryId)
          : ctx.state.elements.find((e) => !e.isDeleted && ctx.state.selectedIds.includes(e.id));
        if (!target) return record(false, 'inspect_dev_code: nie znaleziono elementu.');
        return record(true, `Wygenerowano kod CSS i SVG dla ${target.id}.`, {
          css: generateElementCssSnippet(target),
          svg: generateElementSvgSnippet(target, ctx.state.elements),
        });
      }

      return record(false, `Nieobsługiwana akcja figma_design_ops: ${action}`);
    }

    default:
      return record(false, `Nieznane narzędzie: ${name}`);
  }
}

export function extractToolCallsFromTextFallback(rawReply: string): Array<{
  name: string;
  args: Record<string, unknown>;
}> {
  const fenced = rawReply.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced ? fenced[1].trim() : rawReply.trim()];
  if (!fenced) {
    const first = rawReply.indexOf('{');
    const last = rawReply.lastIndexOf('}');
    if (first !== -1 && last > first) {
      candidates.push(rawReply.slice(first, last + 1));
    }
  }

  const coerceToolItem = (c: unknown): { name: string; args: Record<string, unknown> } | null => {
    if (!c || typeof c !== 'object') return null;
    const rec = c as {
      name?: unknown;
      tool?: unknown;
      function?: { name?: unknown; arguments?: unknown };
      arguments?: unknown;
      args?: unknown;
    };
    const name = String(rec.function?.name ?? rec.name ?? rec.tool ?? '').trim();
    if (!name) return null;
    const rawArgs = rec.function?.arguments ?? rec.arguments ?? rec.args ?? {};
    let args: Record<string, unknown> = {};
    if (typeof rawArgs === 'string') {
      args = repairAndParseJsonObject(rawArgs) ?? {};
    } else if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
      args = rawArgs as Record<string, unknown>;
    }
    return { name, args };
  };

  for (const src of candidates) {
    const parsed = repairAndParseJsonObject(src);
    if (!parsed) continue;
    const list = parsed.tool_calls ?? parsed.calls ?? parsed.toolActions;
    if (Array.isArray(list)) {
      const mapped = list
        .map(coerceToolItem)
        .filter((item): item is { name: string; args: Record<string, unknown> } => Boolean(item));
      if (mapped.length > 0) return mapped;
    }
    const single = coerceToolItem(parsed);
    if (single) return [single];
  }
  return [];
}
