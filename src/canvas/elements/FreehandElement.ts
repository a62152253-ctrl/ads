import type {
  BaseElement,
  ElementInput,
  Point,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function createFreehandElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  const points: Point[] = input.points?.length
    ? input.points.map((p) => ({ ...p }))
    : [{ x: 0, y: 0, pressure: 0.5 }];

  return {
    ...base,
    points,
  };
}

export function isFreehandElementType(type: BaseElement['type']): boolean {
  return (
    type === 'freedraw' ||
    type === 'pencil' ||
    type === 'pen' ||
    type === 'brush' ||
    type === 'marker' ||
    type === 'calligraphy' ||
    type === 'spray'
  );
}
