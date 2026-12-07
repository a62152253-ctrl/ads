import { syncBoundArrows } from '../connectors/ArrowBinding';
import { syncBoundTextElements } from '../connectors/BoundTextEngine';
import type { BaseElement, BoundingBox } from '../core/types';
import { getElementUnrotatedBounds } from '../geometry/Bounds';
import { scaleElementBox } from '../geometry/TransformGeometry';
import { rotatePoint } from '../geometry/Vector2';
import { evaluateSmartBlock } from '../smart/coreRegistry';
import type { TransformHandleId } from './TransformHandles';

export function computeResizedBox(
  initialBounds: BoundingBox,
  handle: TransformHandleId,
  dx: number,
  dy: number,
  keepAspect = false,
  minWidth = 12,
  minHeight = 12,
): BoundingBox {
  let left = initialBounds.x;
  let top = initialBounds.y;
  let right = initialBounds.x + initialBounds.width;
  let bottom = initialBounds.y + initialBounds.height;

  if (handle.includes('w')) left += dx;
  if (handle.includes('e')) right += dx;
  if (handle.includes('n')) top += dy;
  if (handle.includes('s')) bottom += dy;

  if (right - left < minWidth) {
    if (handle.includes('w')) left = right - minWidth;
    else right = left + minWidth;
  }
  if (bottom - top < minHeight) {
    if (handle.includes('n')) top = bottom - minHeight;
    else bottom = top + minHeight;
  }

  let width = right - left;
  let height = bottom - top;

  if (keepAspect && initialBounds.width > 0 && initialBounds.height > 0) {
    const aspect = initialBounds.width / initialBounds.height;
    if (width / height > aspect) {
      width = height * aspect;
      if (handle.includes('w')) left = right - width;
    } else {
      height = width / aspect;
      if (handle.includes('n')) top = bottom - height;
    }
  }

  return { x: left, y: top, width, height };
}

export function resizeElementWithRelations(
  allElements: BaseElement[],
  targetId: string,
  initialEl: BaseElement,
  initialBounds: BoundingBox,
  handle: TransformHandleId,
  dx: number,
  dy: number,
  keepAspect = false,
): BaseElement[] {
  if (initialEl.locked) return allElements;
  const angle = initialEl.angle || 0;
  const localDelta = angle
    ? rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -angle)
    : { x: dx, y: dy };
  const smartEval = evaluateSmartBlock(initialEl);
  const minW = smartEval ? smartEval.manifest.minSize.width : 12;
  const minH = smartEval ? smartEval.manifest.minSize.height : 12;
  const rawNextBox = computeResizedBox(
    initialBounds,
    handle,
    localDelta.x,
    localDelta.y,
    keepAspect,
    minW,
    minH,
  );

  let nextBox = rawNextBox;
  if (angle) {
    const oldCx = initialBounds.x + initialBounds.width / 2;
    const oldCy = initialBounds.y + initialBounds.height / 2;
    const rawCx = rawNextBox.x + rawNextBox.width / 2;
    const rawCy = rawNextBox.y + rawNextBox.height / 2;
    const worldShift = rotatePoint(
      { x: rawCx - oldCx, y: rawCy - oldCy },
      { x: 0, y: 0 },
      angle,
    );
    const targetCx = oldCx + worldShift.x;
    const targetCy = oldCy + worldShift.y;
    nextBox = {
      ...rawNextBox,
      x: rawNextBox.x + (targetCx - rawCx),
      y: rawNextBox.y + (targetCy - rawCy),
    };
  }

  const resized = scaleElementBox(initialEl, initialBounds, nextBox);

  const next = allElements.map((el) => (el.id === targetId ? resized : el));
  const withArrows = syncBoundArrows(next, new Set([targetId]));
  return syncBoundTextElements(withArrows);
}

export function resizeGroupWithRelations(
  allElements: BaseElement[],
  selectedIds: string[],
  initialGroupBounds: BoundingBox,
  handle: TransformHandleId,
  dx: number,
  dy: number,
  keepAspect = false,
): BaseElement[] {
  const nextGroup = computeResizedBox(
    initialGroupBounds,
    handle,
    dx,
    dy,
    keepAspect,
  );
  const oldW = Math.max(1, initialGroupBounds.width);
  const oldH = Math.max(1, initialGroupBounds.height);
  const scaleX = nextGroup.width / oldW;
  const scaleY = nextGroup.height / oldH;
  const selectedSet = new Set(selectedIds);
  const movedIds = new Set<string>();

  const next = allElements.map((el) => {
    if (!selectedSet.has(el.id) || el.locked) return el;
    movedIds.add(el.id);
    const oldElBox = getElementUnrotatedBounds(el);
    const nextElBox: BoundingBox = {
      x: nextGroup.x + (oldElBox.x - initialGroupBounds.x) * scaleX,
      y: nextGroup.y + (oldElBox.y - initialGroupBounds.y) * scaleY,
      width: Math.max(8, oldElBox.width * scaleX),
      height: Math.max(8, oldElBox.height * scaleY),
    };
    return scaleElementBox(el, oldElBox, nextElBox);
  });

  const withArrows = syncBoundArrows(next, movedIds);
  return syncBoundTextElements(withArrows);
}
