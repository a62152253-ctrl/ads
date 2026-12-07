import type { BaseElement, BoundingBox } from '../core/types';
import { expandBounds, getElementBounds } from '../geometry/Bounds';
import { boxesIntersect } from '../geometry/Intersections';

export function filterVisibleElements(
  elements: BaseElement[],
  viewportWorldBounds: BoundingBox,
  margin = 120,
): BaseElement[] {
  const expanded = expandBounds(viewportWorldBounds, margin);
  return elements.filter((el) => {
    if (el.isDeleted) return false;
    return boxesIntersect(getElementBounds(el), expanded);
  });
}
