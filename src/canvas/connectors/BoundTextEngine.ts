import type { BaseElement, Point } from '../core/types';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';
import { getAbsolutePoints } from '../geometry/LinearGeometry';

export function getBoundTextPosition(container: BaseElement): Point {
  if (container.type === 'arrow' || container.type === 'line') {
    const pts = getAbsolutePoints(container);
    const midIdx = Math.floor(pts.length / 2);
    const a = pts[Math.max(0, midIdx - 1)];
    const b = pts[midIdx] ?? a;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  return boundsCenter(getElementBounds(container));
}

export function syncBoundTextElements(
  elements: BaseElement[],
): BaseElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return elements.map((el) => {
    if (el.type !== 'text' || !el.containerId) return el;
    const container = byId.get(el.containerId);
    if (!container || container.isDeleted) return el;
    const center = getBoundTextPosition(container);
    return {
      ...el,
      x: center.x - el.width / 2,
      y: center.y - el.height / 2,
    };
  });
}
