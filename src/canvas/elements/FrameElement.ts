import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { getElementBounds } from '../geometry/Bounds';
import { boxesIntersect } from '../geometry/Intersections';
import { createBaseElementProps } from './BaseElement';

export function createFrameElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  return {
    ...base,
    name: input.name ?? input.text ?? 'Frame 1',
    text: input.text ?? input.name ?? 'Frame 1',
    width: input.width ?? 360,
    height: input.height ?? 240,
    backgroundColor: input.backgroundColor ?? 'rgba(148, 163, 184, 0.06)',
    fillStyle: input.fillStyle ?? 'solid',
    strokeWidth: input.strokeWidth ?? 1.5,
    strokeStyle: input.strokeStyle ?? 'dashed',
  };
}

export function findElementsInFrame(
  frame: BaseElement,
  elements: BaseElement[],
): BaseElement[] {
  const frameBox = getElementBounds(frame);
  return elements.filter((el) => {
    if (el.id === frame.id || el.type === 'frame' || el.isDeleted) return false;
    return boxesIntersect(frameBox, getElementBounds(el));
  });
}
