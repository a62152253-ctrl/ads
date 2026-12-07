import type { ArrowEndBinding, BaseElement, Point } from '../core/types';
import {
  boundsCenter,
  getElementBounds,
  getElementUnrotatedBounds,
} from '../geometry/Bounds';
import { distanceToElement } from '../geometry/Distance';
import {
  lineIntersectsBox,
  lineIntersectsEllipse,
  lineIntersectsPolygon,
} from '../geometry/Intersections';
import { getElementOutlinePolygon } from '../geometry/ShapeGeometry';
import { getSmartWorldPorts, isSmartBlockElement } from '../smart/coreRegistry';
import { routeElbowPoints, routeObstacleAvoidingElbow } from './ElbowRouting';

const BIND_PADDING = 18;

export function isBindableShape(el: BaseElement): boolean {
  return (
    !el.isDeleted &&
    (el.type === 'rectangle' ||
      el.type === 'diamond' ||
      el.type === 'ellipse' ||
      el.type === 'triangle' ||
      el.type === 'polygon' ||
      el.type === 'star' ||
      el.type === 'arc' ||
      el.type === 'callout' ||
      el.type === 'step' ||
      el.type === 'note' ||
      el.type === 'custom')
  );
}

export function findBindableElementAt(
  elements: BaseElement[],
  point: Point,
  ignoreId?: string,
): BaseElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.id === ignoreId || !isBindableShape(el)) continue;
    if (distanceToElement(point, el) <= BIND_PADDING) {
      return el;
    }
  }
  return null;
}

export function computeBoundEndpoint(
  target: BaseElement,
  otherPoint: Point,
  gap = 6,
): Point {
  if (isSmartBlockElement(target)) {
    const ports = getSmartWorldPorts(target);
    if (ports.length > 0) {
      let best = ports[0];
      let bestDist = Infinity;
      for (const p of ports) {
        const d = Math.hypot(otherPoint.x - p.point.x, otherPoint.y - p.point.y);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      const box = getElementBounds(target);
      const center = boundsCenter(box);
      const dx = best.point.x - center.x;
      const dy = best.point.y - center.y;
      const len = Math.hypot(dx, dy) || 1;
      return {
        x: best.point.x + (dx / len) * gap,
        y: best.point.y + (dy / len) * gap,
      };
    }
  }

  const unrot = getElementUnrotatedBounds(target);
  const center = boundsCenter(unrot);
  let hit: Point | null = null;

  if (target.type === 'ellipse') {
    hit = lineIntersectsEllipse(
      otherPoint,
      center,
      center.x,
      center.y,
      unrot.width / 2 + gap,
      unrot.height / 2 + gap,
      target.angle,
    );
  } else if (
    target.type === 'diamond' ||
    target.type === 'triangle' ||
    target.type === 'polygon' ||
    target.type === 'star' ||
    target.type === 'arc' ||
    target.type === 'callout' ||
    target.type === 'custom' ||
    target.angle
  ) {
    const poly = getElementOutlinePolygon({
      ...target,
      x: unrot.x - gap,
      y: unrot.y - gap,
      width: unrot.width + gap * 2,
      height: unrot.height + gap * 2,
    });
    hit = lineIntersectsPolygon(otherPoint, center, poly);
  } else {
    hit = lineIntersectsBox(otherPoint, center, {
      x: unrot.x - gap,
      y: unrot.y - gap,
      width: unrot.width + gap * 2,
      height: unrot.height + gap * 2,
    });
  }

  if (hit) return hit;

  const box = getElementBounds(target);
  const bCenter = boundsCenter(box);
  const angle = Math.atan2(otherPoint.y - bCenter.y, otherPoint.x - bCenter.x);
  return {
    x: bCenter.x + Math.cos(angle) * (box.width / 2 + gap),
    y: bCenter.y + Math.sin(angle) * (box.height / 2 + gap),
  };
}

export function createEndBinding(
  target: BaseElement,
  point: Point,
  _elements?: BaseElement[],
): ArrowEndBinding {
  const center = boundsCenter(getElementBounds(target));
  const angle = Math.atan2(point.y - center.y, point.x - center.x);
  return {
    elementId: target.id,
    focus: Number((angle / Math.PI).toFixed(3)),
    gap: 6,
  };
}

export function syncBoundArrows(
  elements: BaseElement[],
  movedIds: Set<string>,
): BaseElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]));

  return elements.map((el) => {
    if (el.type !== 'arrow' && el.type !== 'line') return el;
    const startId = el.startBinding?.elementId;
    const endId = el.endBinding?.elementId;
    if (
      (!startId || !movedIds.has(startId)) &&
      (!endId || !movedIds.has(endId))
    ) {
      return el;
    }

    const pts = el.points?.length
      ? el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }))
      : [
          { x: el.x, y: el.y },
          { x: el.x + el.width, y: el.y + el.height },
        ];

    const startTarget = startId ? byId.get(startId) : undefined;
    const endTarget = endId ? byId.get(endId) : undefined;

    let pStart = pts[0];
    let pEnd = pts[pts.length - 1];

    if (startTarget && !startTarget.isDeleted) {
      const ref =
        endTarget && !endTarget.isDeleted
          ? boundsCenter(getElementBounds(endTarget))
          : pEnd;
      pStart = computeBoundEndpoint(
        startTarget,
        ref,
        el.startBinding?.gap ?? 6,
      );
    }

    if (endTarget && !endTarget.isDeleted) {
      const ref =
        startTarget && !startTarget.isDeleted
          ? boundsCenter(getElementBounds(startTarget))
          : pStart;
      pEnd = computeBoundEndpoint(
        endTarget,
        ref,
        el.endBinding?.gap ?? 6,
      );
    }

    const updatedAbs = el.elbowed
      ? el.customData?.smartRoute
        ? routeObstacleAvoidingElbow(pStart, pEnd, startTarget, endTarget, elements)
        : routeElbowPoints(pStart, pEnd, startTarget, endTarget)
      : [pStart, ...pts.slice(1, -1), pEnd];
    const origin = updatedAbs[0];
    const { labelAnchor: _staleAnchor, ...restCustomData } = (el.customData ?? {}) as Record<string, unknown>;
    return {
      ...el,
      x: origin.x,
      y: origin.y,
      width: pEnd.x - origin.x,
      height: pEnd.y - origin.y,
      points: updatedAbs.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
      ...(el.customData ? { customData: restCustomData } : {}),
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  });
}

export function autoSnapDanglingEndpoints(
  elements: BaseElement[],
  maxSnapDistance = 42,
): BaseElement[] {
  const shapes = elements.filter((el) => isBindableShape(el));
  if (shapes.length === 0) return elements;

  return elements.map((el) => {
    if (el.isDeleted || el.type !== 'arrow' || !el.points || el.points.length < 2) return el;
    const pts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
    let startBinding = el.startBinding;
    let endBinding = el.endBinding;
    let changed = false;

    if (!startBinding) {
      let bestShape: BaseElement | null = null;
      let bestDist = maxSnapDistance;
      for (const s of shapes) {
        const d = distanceToElement(pts[0], s);
        if (d <= bestDist) {
          bestDist = d;
          bestShape = s;
        }
      }
      if (bestShape) {
        startBinding = {
          elementId: bestShape.id,
          focus: 0,
          gap: 6,
        };
        changed = true;
      }
    }

    if (!endBinding) {
      const lastIdx = pts.length - 1;
      let bestShape: BaseElement | null = null;
      let bestDist = maxSnapDistance;
      for (const s of shapes) {
        if (s.id === startBinding?.elementId) continue;
        const d = distanceToElement(pts[lastIdx], s);
        if (d <= bestDist) {
          bestDist = d;
          bestShape = s;
        }
      }
      if (bestShape) {
        endBinding = {
          elementId: bestShape.id,
          focus: 0,
          gap: 6,
        };
        changed = true;
      }
    }

    return changed
      ? {
          ...el,
          startBinding,
          endBinding,
          version: el.version + 1,
          versionNonce: Math.floor(Math.random() * 1e9),
        }
      : el;
  });
}
