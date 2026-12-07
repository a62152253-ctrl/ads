import { syncBoundArrows } from '../connectors/ArrowBinding';
import { syncBoundTextElements } from '../connectors/BoundTextEngine';
import type { BaseElement } from '../core/types';
import { findElementsInFrame } from '../elements/FrameElement';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';
import { boxContainsPoint } from '../geometry/Intersections';
import { translateElement } from '../geometry/TransformGeometry';

export function moveElementsWithRelations(
  allElements: BaseElement[],
  selectedIds: string[],
  dx: number,
  dy: number,
): BaseElement[] {
  const moveIds = new Set(selectedIds);

  for (const el of allElements) {
    if (moveIds.has(el.id) && el.type === 'frame' && !el.locked) {
      for (const child of allElements) {
        if (child.frameId === el.id && !child.locked) {
          moveIds.add(child.id);
        }
      }
      for (const child of findElementsInFrame(el, allElements)) {
        if (!child.locked) {
          moveIds.add(child.id);
        }
      }
    }
  }

  const moved = allElements.map((el) => {
    if (!moveIds.has(el.id) || el.locked) return el;
    return translateElement(el, dx, dy);
  });

  // Update frameId membership for non-frame moved elements
  const frames = moved.filter((e) => e.type === 'frame' && !e.isDeleted);
  const withFrameAssignment = moved.map((el) => {
    if (!moveIds.has(el.id) || el.type === 'frame' || el.isDeleted) return el;
    const center = boundsCenter(getElementBounds(el));
    let matchedFrameId: string | null = null;
    for (let i = frames.length - 1; i >= 0; i--) {
      if (boxContainsPoint(getElementBounds(frames[i]), center)) {
        matchedFrameId = frames[i].id;
        break;
      }
    }
    return matchedFrameId !== el.frameId
      ? { ...el, frameId: matchedFrameId }
      : el;
  });

  const withArrows = syncBoundArrows(withFrameAssignment, moveIds);
  return syncBoundTextElements(withArrows);
}
