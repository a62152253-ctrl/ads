import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';

export function generateElementId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function generateSeed(): number {
  return Math.floor(Math.random() * 2147483647) + 1;
}

export function deepCloneCustomValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepCloneCustomValue(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = deepCloneCustomValue(v);
    }
  }
  return out as T;
}

export function deepCloneElement(el: BaseElement): BaseElement {
  return {
    ...el,
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    bezierNodes: el.bezierNodes ? el.bezierNodes.map((n) => ({ ...n })) : undefined,
    tailPoint: el.tailPoint ? { ...el.tailPoint } : undefined,
    groupIds: [...el.groupIds],
    boundElements: el.boundElements.map((b) => ({ ...b })),
    startBinding: el.startBinding ? { ...el.startBinding } : null,
    endBinding: el.endBinding ? { ...el.endBinding } : null,
    crop: el.crop ? { ...el.crop } : null,
    effects: el.effects
      ? {
          ...el.effects,
          gradientStops: el.effects.gradientStops
            ? el.effects.gradientStops.map((s) => ({ ...s }))
            : undefined,
        }
      : undefined,
    autoLayout: el.autoLayout ? { ...el.autoLayout } : undefined,
    constraints: el.constraints ? { ...el.constraints } : undefined,
    prototypeLink: el.prototypeLink ? { ...el.prototypeLink } : undefined,
    richTextRuns: el.richTextRuns ? el.richTextRuns.map((r) => ({ ...r })) : undefined,
    customData: el.customData ? deepCloneCustomValue(el.customData) : undefined,
  };
}

export function bumpElementVersion<T extends BaseElement>(el: T): T {
  return {
    ...el,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
  };
}

export function createBaseElementProps(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  return {
    id: input.id ?? generateElementId(),
    type: input.type,
    x: input.x,
    y: input.y,
    width: input.width ?? 0,
    height: input.height ?? 0,
    angle: input.angle ?? 0,

    strokeColor: input.strokeColor ?? defaults?.strokeColor ?? '#1e1e1e',
    backgroundColor:
      input.backgroundColor ?? defaults?.backgroundColor ?? 'transparent',
    fillStyle: input.fillStyle ?? defaults?.fillStyle ?? 'hachure',
    strokeWidth: input.strokeWidth ?? defaults?.strokeWidth ?? 2,
    strokeStyle: input.strokeStyle ?? defaults?.strokeStyle ?? 'solid',
    roughness: input.roughness ?? defaults?.roughness ?? 1,
    roundness: input.roundness ?? defaults?.roundness ?? false,
    opacity: input.opacity ?? defaults?.opacity ?? 100,

    seed: input.seed ?? generateSeed(),
    version: input.version ?? 1,
    versionNonce: input.versionNonce ?? generateSeed(),

    groupIds: input.groupIds ? [...input.groupIds] : [],
    frameId: input.frameId ?? null,
    boundElements: input.boundElements ? [...input.boundElements] : [],

    locked: input.locked ?? false,
    isDeleted: input.isDeleted ?? false,
    link: input.link ?? null,
    ...(input.cornerRadius !== undefined ? { cornerRadius: input.cornerRadius } : {}),
    ...(input.blendMode !== undefined ? { blendMode: input.blendMode } : {}),
    ...(input.effects !== undefined
      ? {
          effects: {
            ...input.effects,
            gradientStops: input.effects.gradientStops
              ? input.effects.gradientStops.map((s) => ({ ...s }))
              : undefined,
          },
        }
      : {}),
    ...(input.clipContent !== undefined ? { clipContent: input.clipContent } : {}),
    ...(input.autoLayout !== undefined ? { autoLayout: { ...input.autoLayout } } : {}),
    ...(input.constraints !== undefined ? { constraints: { ...input.constraints } } : {}),
    ...(input.componentId !== undefined ? { componentId: input.componentId } : {}),
    ...(input.isComponentMaster !== undefined ? { isComponentMaster: input.isComponentMaster } : {}),
    ...(input.isMask !== undefined ? { isMask: input.isMask } : {}),
    ...(input.prototypeLink !== undefined
      ? { prototypeLink: input.prototypeLink ? { ...input.prototypeLink } : null }
      : {}),
    ...(input.lineHeight !== undefined ? { lineHeight: input.lineHeight } : {}),
    ...(input.letterSpacing !== undefined ? { letterSpacing: input.letterSpacing } : {}),
    ...(input.richTextRuns !== undefined
      ? { richTextRuns: input.richTextRuns.map((r) => ({ ...r })) }
      : {}),
    customData: input.customData ? deepCloneCustomValue(input.customData) : undefined,
  };
}
