import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { normalizeRect } from '../geometry/Bounds';
import { deepCloneCustomValue, generateElementId, generateSeed } from './BaseElement';
import { createEmbeddableElement } from './EmbeddableElement';
import { createFrameElement } from './FrameElement';
import { createFreehandElement, isFreehandElementType } from './FreehandElement';
import { createImageElement } from './ImageElement';
import {
  createBezierElement,
  createLinearElement,
  isLinearElementType,
} from './LinearElement';
import { createShapeElement, isShapeElementType } from './ShapeElement';
import { createStickyNoteElement } from './StickyNoteElement';
import { createTextElement } from './TextElement';

export function createElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  if (isShapeElementType(input.type)) {
    return createShapeElement(input, defaults);
  }
  if (isLinearElementType(input.type)) {
    return createLinearElement(input, defaults);
  }
  if (input.type === 'bezier') {
    return createBezierElement(input, defaults);
  }
  if (isFreehandElementType(input.type)) {
    return createFreehandElement(input, defaults);
  }
  if (input.type === 'text') {
    return createTextElement(input, defaults);
  }
  if (input.type === 'image') {
    return createImageElement(input, defaults);
  }
  if (input.type === 'frame') {
    return createFrameElement(input, defaults);
  }
  if (input.type === 'note') {
    return createStickyNoteElement(input, defaults);
  }
  if (input.type === 'embeddable') {
    return createEmbeddableElement(input, defaults);
  }
  return createShapeElement(input, defaults);
}

export function normalizeElement(el: BaseElement): BaseElement {
  if (
    isShapeElementType(el.type) ||
    el.type === 'image' ||
    el.type === 'frame' ||
    el.type === 'note' ||
    el.type === 'embeddable'
  ) {
    const norm = normalizeRect(el.x, el.y, el.width, el.height);
    return {
      ...el,
      x: norm.x,
      y: norm.y,
      width: norm.width,
      height: norm.height,
      tailPoint:
        el.type === 'callout'
          ? (el.tailPoint ?? {
              x: Math.round(norm.width * 0.22),
              y: Math.round(norm.height + Math.max(26, Math.min(48, norm.height * 0.32))),
            })
          : el.tailPoint,
    };
  }
  return el;
}

export function cloneElementsWithNewIds(
  elements: BaseElement[],
  offsetX = 24,
  offsetY = 24,
): { clones: BaseElement[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();

  for (const el of elements) {
    idMap.set(el.id, generateElementId());
    for (const gid of el.groupIds) {
      if (!groupMap.has(gid)) {
        groupMap.set(gid, generateElementId());
      }
    }
  }

  const clones: BaseElement[] = elements.map((el) => {
    const newId = idMap.get(el.id) ?? generateElementId();
    return {
      ...el,
      id: newId,
      x: el.x + offsetX,
      y: el.y + offsetY,
      seed: generateSeed(),
      version: 1,
      versionNonce: generateSeed(),
      points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
      bezierNodes: el.bezierNodes ? el.bezierNodes.map((n) => ({ ...n })) : undefined,
      tailPoint: el.tailPoint ? { ...el.tailPoint } : undefined,
      groupIds: el.groupIds.map((gid) => groupMap.get(gid) ?? gid),
      frameId: el.frameId && idMap.has(el.frameId) ? idMap.get(el.frameId)! : null,
      containerId:
        el.containerId && idMap.has(el.containerId)
          ? idMap.get(el.containerId)!
          : null,
      boundElements: el.boundElements
        .filter((b) => idMap.has(b.id))
        .map((b) => ({ ...b, id: idMap.get(b.id)! })),
      startBinding:
        el.startBinding && idMap.has(el.startBinding.elementId)
          ? {
              ...el.startBinding,
              elementId: idMap.get(el.startBinding.elementId)!,
            }
          : null,
      endBinding:
        el.endBinding && idMap.has(el.endBinding.elementId)
          ? {
              ...el.endBinding,
              elementId: idMap.get(el.endBinding.elementId)!,
            }
          : null,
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
      prototypeLink: el.prototypeLink
        ? {
            ...el.prototypeLink,
            targetFrameId:
              idMap.get(el.prototypeLink.targetFrameId) ?? el.prototypeLink.targetFrameId,
          }
        : undefined,
      richTextRuns: el.richTextRuns ? el.richTextRuns.map((r) => ({ ...r })) : undefined,
      customData: el.customData ? deepCloneCustomValue(el.customData) : undefined,
    };
  });

  return { clones, idMap };
}
