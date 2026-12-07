import type { BaseElement, BoundingBox, Point } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { boundsCenter, getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { rotatePoint } from '../geometry/Vector2';
import { MVP_50_MANIFESTS } from './catalogMvp50';
import { CORE_SMART_TEMPLATES } from './coreTemplates';
import { RENDERER_REGISTRY } from './renderers';
import {
  DESIGN_THEMES,
  PRO_20_MANIFESTS,
  applyDesignThemeToElements,
  type DesignThemePalette,
} from './themesAndPresets';
import {
  getSmartBlockPayload,
  type ShapeInstance,
  type ShapeManifest,
  type ShapeRendererResult,
  type SmartCategoryId,
  type SmartTemplateManifest,
} from './types';

export * from './types';
export {
  DESIGN_THEMES,
  PRO_20_MANIFESTS,
  applyDesignThemeToElements,
  type DesignThemePalette,
};

export const SMART_MANIFESTS: ShapeManifest[] = [
  ...MVP_50_MANIFESTS,
  ...PRO_20_MANIFESTS,
];

export const SMART_TEMPLATES: SmartTemplateManifest[] = [...CORE_SMART_TEMPLATES];

const MANIFEST_MAP = new Map<string, ShapeManifest>(
  SMART_MANIFESTS.map((m) => [m.id, m]),
);
const TEMPLATE_SET = new Set<string>(SMART_TEMPLATES.map((t) => t.id));
const catalogListeners = new Set<() => void>();
const CUSTOM_BLOCKS_STORAGE_KEY = 'excalicanvas_custom_ai_blocks_v1';

function loadPersistedCustomBlocks(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(CUSTOM_BLOCKS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (item && typeof item === 'object' && typeof (item as ShapeManifest).id === 'string') {
        const m = item as ShapeManifest;
        if (!MANIFEST_MAP.has(m.id)) {
          MANIFEST_MAP.set(m.id, m);
          SMART_MANIFESTS.push(m);
        }
      }
    }
  } catch {
    // ignore corrupted custom block storage
  }
}

loadPersistedCustomBlocks();

export function subscribeSmartCatalog(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => catalogListeners.delete(listener);
}

function notifyCatalogListeners(): void {
  for (const fn of catalogListeners) {
    fn();
  }
}

export function registerSmartManifests(manifests: ShapeManifest[]): number {
  let added = 0;
  for (const m of manifests) {
    if (!MANIFEST_MAP.has(m.id)) {
      MANIFEST_MAP.set(m.id, m);
      SMART_MANIFESTS.push(m);
      added += 1;
    }
  }
  if (added > 0) notifyCatalogListeners();
  return added;
}

export function registerCustomCodeBlock(options: {
  id?: string;
  title: string;
  description?: string;
  category?: SmartCategoryId;
  width?: number;
  height?: number;
  html: string;
  css: string;
  tags?: string[];
}): ShapeManifest {
  const cleanTitle = options.title.trim() || 'Custom AI Element';
  const slug = cleanTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'widget';
  const id = (options.id?.trim() || `custom.ai_${slug}`).toLowerCase();
  const existing = MANIFEST_MAP.get(id);
  const nextManifest: ShapeManifest = {
    id,
    version: (existing?.version ?? 0) + 1,
    category: options.category ?? 'ui_saas',
    title: cleanTitle,
    description: options.description?.trim() || `Komponent utworzony w Code Edit: ${cleanTitle}`,
    tags: Array.from(new Set(['custom', 'code-edit', 'ai', ...(options.tags ?? []), ...slug.split('_').filter(Boolean)])),
    isMvp: true,
    isCustomAi: true,
    kind: 'shape',
    defaultSize: {
      width: Math.max(160, Math.min(720, Math.round(options.width ?? 284))),
      height: Math.max(96, Math.min(640, Math.round(options.height ?? 240))),
    },
    minSize: { width: 140, height: 80 },
    defaultStyle: { strokeColor: '#6965db', backgroundColor: '#ffffff', fillStyle: 'solid' },
    resizable: true,
    rotatable: false,
    textSlots: [{ id: 'title', propKey: 'title', label: 'Tytuł', defaultText: cleanTitle }],
    ports: [
      { id: 'top', side: 'top', x: 50, y: 0 },
      { id: 'right', side: 'right', x: 100, y: 50 },
      { id: 'bottom', side: 'bottom', x: 50, y: 100 },
      { id: 'left', side: 'left', x: 0, y: 50 },
    ],
    propsSchema: [
      { key: 'title', type: 'string', label: 'Tytuł', defaultValue: cleanTitle },
    ],
    defaultProps: { uiKind: 'card', title: cleanTitle },
    renderer: 'renderUiMock',
    defaultFrontendCode: {
      enabled: true,
      html: options.html,
      css: options.css,
    },
  };

  MANIFEST_MAP.set(id, nextManifest);
  const idx = SMART_MANIFESTS.findIndex((m) => m.id === id);
  if (idx >= 0) {
    SMART_MANIFESTS[idx] = nextManifest;
  } else {
    SMART_MANIFESTS.push(nextManifest);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const customOnes = SMART_MANIFESTS.filter((m) => m.isCustomAi).slice(-60);
      localStorage.setItem(CUSTOM_BLOCKS_STORAGE_KEY, JSON.stringify(customOnes));
    }
  } catch {
    // ignore quota issues
  }
  notifyCatalogListeners();
  return nextManifest;
}

export function registerSmartTemplates(templates: SmartTemplateManifest[]): number {
  let added = 0;
  for (const tpl of templates) {
    if (!TEMPLATE_SET.has(tpl.id)) {
      TEMPLATE_SET.add(tpl.id);
      SMART_TEMPLATES.push(tpl);
      added += 1;
    }
  }
  if (added > 0) notifyCatalogListeners();
  return added;
}

export function getSmartShapeManifest(shapeId: string): ShapeManifest | undefined {
  return MANIFEST_MAP.get(shapeId);
}

export function getAllSmartManifests(): ShapeManifest[] {
  return SMART_MANIFESTS;
}

export function getAllSmartTemplates(): SmartTemplateManifest[] {
  return SMART_TEMPLATES;
}

export function buildDefaultSmartProps(manifest: ShapeManifest): Record<string, unknown> {
  const props: Record<string, unknown> = { ...(manifest.defaultProps ?? {}) };
  for (const field of manifest.propsSchema) {
    if (props[field.key] === undefined) {
      props[field.key] = field.defaultValue;
    }
  }
  return props;
}

export function elementToShapeInstance(
  el: BaseElement,
  manifest: ShapeManifest,
): ShapeInstance {
  const payload = getSmartBlockPayload(el);
  return {
    id: el.id,
    shapeId: manifest.id,
    x: el.x,
    y: el.y,
    width: Math.abs(el.width) || manifest.defaultSize.width,
    height: Math.abs(el.height) || manifest.defaultSize.height,
    angle: el.angle || 0,
    style: {
      strokeColor: el.strokeColor || '#1e293b',
      backgroundColor: el.backgroundColor || 'transparent',
      fillStyle: el.fillStyle || 'solid',
      strokeWidth: el.strokeWidth || 1.75,
      strokeStyle: el.strokeStyle || 'solid',
      roughness: el.roughness ?? 0.35,
      opacity: el.opacity ?? 100,
      roundness: Boolean(el.roundness),
      fontSize: el.fontSize ?? 14,
      fontFamily: el.fontFamily || 'helvetica',
      textAlign: el.textAlign || 'center',
    },
    props: {
      ...buildDefaultSmartProps(manifest),
      ...(payload?.props ?? {}),
    },
    boundText: el.text,
    seed: el.seed || 1,
    version: el.version || 1,
  };
}

export function evaluateSmartBlock(
  el: BaseElement,
): { manifest: ShapeManifest; instance: ShapeInstance; result: ShapeRendererResult } | null {
  const payload = getSmartBlockPayload(el);
  if (!payload) return null;
  const manifest = getSmartShapeManifest(payload.shapeId);
  if (!manifest) return null;

  const instance = elementToShapeInstance(el, manifest);
  const renderer = RENDERER_REGISTRY[manifest.renderer];
  if (!renderer) return null;

  return {
    manifest,
    instance,
    result: renderer(instance, manifest),
  };
}

export function getSmartWorldPorts(
  el: BaseElement,
): Array<{ id: string; side: 'top' | 'right' | 'bottom' | 'left'; point: Point }> {
  const evaluated = evaluateSmartBlock(el);
  if (!evaluated) return [];

  const center = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  return evaluated.result.ports.map((p) => {
    const raw = { x: el.x + p.x, y: el.y + p.y };
    const worldPt = el.angle ? rotatePoint(raw, center, el.angle) : raw;
    return {
      id: p.id,
      side: p.side,
      point: worldPt,
    };
  });
}

export function createSmartElement(
  shapeId: string,
  x: number,
  y: number,
  overrides?: {
    width?: number;
    height?: number;
    props?: Record<string, unknown>;
    style?: ShapeManifest['defaultStyle'];
    groupIds?: string[];
    [flatPropKey: string]: unknown;
  },
): BaseElement {
  const manifest = getSmartShapeManifest(shapeId);
  if (!manifest) {
    return createElement({
      type: 'rectangle',
      x,
      y,
      width: overrides?.width ?? 180,
      height: overrides?.height ?? 86,
      text: shapeId,
    });
  }

  const flatProps: Record<string, unknown> = {};
  if (overrides) {
    const reserved = new Set(['width', 'height', 'props', 'style', 'groupIds']);
    for (const [k, v] of Object.entries(overrides)) {
      if (!reserved.has(k) && v !== undefined) {
        flatProps[k] = v;
      }
    }
  }

  const props = {
    ...buildDefaultSmartProps(manifest),
    ...flatProps,
    ...(overrides?.props ?? {}),
  };
  const slotKey = manifest.textSlots?.[0]?.propKey ?? 'title';
  const primaryText =
    typeof props[slotKey] === 'string'
      ? (props[slotKey] as string)
      : manifest.title;

  const defStyle = { ...(manifest.defaultStyle ?? {}), ...(overrides?.style ?? {}) };
  return createElement({
    type: 'rectangle',
    x,
    y,
    width: overrides?.width ?? manifest.defaultSize.width,
    height: overrides?.height ?? manifest.defaultSize.height,
    strokeColor: defStyle.strokeColor ?? '#1e293b',
    backgroundColor: defStyle.backgroundColor ?? '#ffffff',
    fillStyle: defStyle.fillStyle ?? 'solid',
    strokeWidth: defStyle.strokeWidth ?? 1.75,
    strokeStyle: defStyle.strokeStyle ?? 'solid',
    roughness: defStyle.roughness ?? 0.35,
    roundness: defStyle.roundness ?? true,
    fontFamily: defStyle.fontFamily ?? 'helvetica',
    fontSize: defStyle.fontSize ?? 14,
    text: primaryText,
    groupIds: overrides?.groupIds ?? [],
    customData: {
      smartBlock: {
        shapeId: manifest.id,
        version: manifest.version,
        props,
      },
      ...(manifest.defaultFrontendCode?.html
        ? {
            frontendCode: {
              enabled: manifest.defaultFrontendCode.enabled !== false,
              html: manifest.defaultFrontendCode.html,
              css: manifest.defaultFrontendCode.css,
            },
            isCustomCodeElement: true,
          }
        : {}),
    },
  });
}

export function updateSmartElementProps(
  el: BaseElement,
  patch: Record<string, unknown>,
): BaseElement {
  const payload = getSmartBlockPayload(el);
  if (!payload) return el;
  const manifest = getSmartShapeManifest(payload.shapeId);
  const nextProps = { ...payload.props, ...patch };
  const slotKey = manifest?.textSlots?.[0]?.propKey ?? 'title';
  const nextText =
    typeof patch[slotKey] === 'string' ? (patch[slotKey] as string) : el.text;

  return bumpElementVersion({
    ...el,
    text: nextText,
    customData: {
      ...(el.customData ?? {}),
      smartBlock: {
        ...payload,
        props: nextProps,
      },
    },
  });
}

export function syncSmartTextProp(el: BaseElement, text: string): BaseElement {
  const payload = getSmartBlockPayload(el);
  if (!payload) return el;
  const manifest = getSmartShapeManifest(payload.shapeId);
  const slotKey = manifest?.textSlots?.[0]?.propKey ?? 'title';
  return updateSmartElementProps({ ...el, text }, { [slotKey]: text });
}

function closestPortPair(a: BaseElement, b: BaseElement): { fromPt: Point; toPt: Point } {
  const boxA = getElementBounds(a);
  const boxB = getElementBounds(b);
  const cA = boundsCenter(boxA);
  const cB = boundsCenter(boxB);

  const portsA = getSmartWorldPorts(a);
  const portsB = getSmartWorldPorts(b);

  let bestFrom = cA;
  let bestTo = cB;
  let bestDist = Infinity;

  const listA = portsA.length > 0 ? portsA.map((p) => p.point) : [cA];
  const listB = portsB.length > 0 ? portsB.map((p) => p.point) : [cB];

  for (const pa of listA) {
    for (const pb of listB) {
      const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      if (d < bestDist) {
        bestDist = d;
        bestFrom = pa;
        bestTo = pb;
      }
    }
  }
  return { fromPt: bestFrom, toPt: bestTo };
}

export function instantiateSmartTemplate(
  template: SmartTemplateManifest,
  centerX: number,
  centerY: number,
): BaseElement[] {
  const nodeMap = new Map<string, BaseElement>();
  const rawNodes = template.nodes.map((spec) => {
    const el = createSmartElement(spec.shapeId, spec.x, spec.y, {
      width: spec.width,
      height: spec.height,
      props: spec.props,
      style: spec.style,
    });
    nodeMap.set(spec.ref, el);
    return el;
  });

  const bounds: BoundingBox | null = getGroupBounds(rawNodes);
  const offsetX = bounds ? centerX - (bounds.x + bounds.width / 2) : centerX;
  const offsetY = bounds ? centerY - (bounds.y + bounds.height / 2) : centerY;

  const placedNodes = rawNodes.map((el) => ({
    ...el,
    x: el.x + offsetX,
    y: el.y + offsetY,
  }));
  placedNodes.forEach((el, idx) => {
    nodeMap.set(template.nodes[idx].ref, el);
  });

  const arrows: BaseElement[] = [];
  for (const edge of template.edges) {
    const src = nodeMap.get(edge.from);
    const dst = nodeMap.get(edge.to);
    if (!src || !dst) continue;
    const { fromPt, toPt } = closestPortPair(src, dst);
    const arrow = createElement({
      type: 'arrow',
      x: fromPt.x,
      y: fromPt.y,
      width: toPt.x - fromPt.x,
      height: toPt.y - fromPt.y,
      points: [
        { x: 0, y: 0 },
        { x: toPt.x - fromPt.x, y: toPt.y - fromPt.y },
      ],
      strokeColor: '#334155',
      strokeWidth: 1.75,
      strokeStyle: edge.dashed ? 'dashed' : 'solid',
      endArrowhead: 'arrow',
      elbowed: edge.elbowed ?? true,
      text: edge.label,
      fontSize: 12,
      startBinding: { elementId: src.id, focus: 0, gap: 4 },
      endBinding: { elementId: dst.id, focus: 0, gap: 4 },
    });
    arrows.push(arrow);
  }

  return [...placedNodes, ...arrows];
}
