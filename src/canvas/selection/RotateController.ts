import { syncBoundArrows } from '../connectors/ArrowBinding';
import { bumpElementVersion } from '../elements/BaseElement';
import type { BaseElement, Point } from '../core/types';
import { boundsCenter, getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { rotateElementAroundPoint } from '../geometry/TransformGeometry';

export function computeAngleFromPointer(
  el: BaseElement,
  pointerWorld: Point,
  snap15Deg = false,
): number {
  const center = boundsCenter(getElementBounds(el));
  let angle =
    Math.atan2(pointerWorld.y - center.y, pointerWorld.x - center.x) +
    Math.PI / 2;

  if (snap15Deg) {
    const step = (15 * Math.PI) / 180;
    angle = Math.round(angle / step) * step;
  }
  return angle;
}

export function rotateElementInList(
  elements: BaseElement[],
  id: string,
  angle: number,
): BaseElement[] {
  const next = elements.map((el) =>
    el.id === id && !el.locked ? bumpElementVersion({ ...el, angle }) : el,
  );
  return syncBoundArrows(next, new Set([id]));
}

export function rotateGroupInList(
  elements: BaseElement[],
  selectedIds: string[],
  deltaAngle: number,
): BaseElement[] {
  const selected = elements.filter((e) => selectedIds.includes(e.id));
  const groupBox = getGroupBounds(selected);
  if (!groupBox) return elements;

  const pivot = boundsCenter(groupBox);
  const set = new Set(selectedIds);
  const movedIds = new Set<string>();

  const next = elements.map((el) => {
    if (!set.has(el.id) || el.locked) return el;
    movedIds.add(el.id);
    return rotateElementAroundPoint(el, pivot, deltaAngle);
  });

  return syncBoundArrows(next, movedIds);
}
