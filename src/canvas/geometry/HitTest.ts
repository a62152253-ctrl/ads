import type { BaseElement, Point } from '../core/types';
import { getElementUnrotatedBounds } from './Bounds';
import { sampleBezierSegments } from './CurveGeometry';
import { distanceToPolyline } from './Distance';
import { computeOrthogonalPoints, getAbsolutePoints } from './LinearGeometry';
import {
  getArcVertices,
  getCalloutVertices,
  getCustomShapeVertices,
  getDiamondVertices,
  getPolygonVertices,
  getStarVertices,
  getTriangleVertices,
  isPointInPolygon,
} from './ShapeGeometry';
import { rotatePoint } from './Vector2';

export function hitTestElement(
  el: BaseElement,
  point: Point,
  zoom = 1,
): boolean {
  if (el.isDeleted) return false;

  const threshold = Math.max(8, el.strokeWidth * 2) / Math.max(0.4, zoom);
  const box = getElementUnrotatedBounds(el);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const localP = el.angle ? rotatePoint(point, center, -el.angle) : point;

  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
    const pts = sampleBezierSegments(
      el.x,
      el.y,
      el.bezierNodes,
      Boolean(el.closed),
      14,
    );
    if (el.closed && el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
      if (isPointInPolygon(localP, pts)) return true;
    }
    return distanceToPolyline(localP, pts) <= threshold;
  }

  if (el.points && el.points.length > 0) {
    let abs = getAbsolutePoints(el);
    if (el.elbowed && abs.length === 2) {
      abs = computeOrthogonalPoints(abs[0], abs[1]);
    }
    return distanceToPolyline(localP, abs) <= threshold;
  }

  if (el.type === 'ellipse') {
    const rx = Math.max(1, box.width / 2) + threshold;
    const ry = Math.max(1, box.height / 2) + threshold;
    const dx = localP.x - center.x;
    const dy = localP.y - center.y;
    return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
  }

  if (el.type === 'diamond') {
    const verts = getDiamondVertices(
      box.x - threshold,
      box.y - threshold,
      box.width + threshold * 2,
      box.height + threshold * 2,
    );
    return isPointInPolygon(localP, verts);
  }

  if (el.type === 'triangle') {
    const verts = getTriangleVertices(
      box.x - threshold,
      box.y - threshold,
      box.width + threshold * 2,
      box.height + threshold * 2,
    );
    return isPointInPolygon(localP, verts);
  }

  if (el.type === 'polygon') {
    const verts = getPolygonVertices(
      box.x - threshold,
      box.y - threshold,
      box.width + threshold * 2,
      box.height + threshold * 2,
      el.polygonSides ?? 6,
    );
    return isPointInPolygon(localP, verts);
  }

  if (el.type === 'star') {
    const verts = getStarVertices(
      box.x - threshold,
      box.y - threshold,
      box.width + threshold * 2,
      box.height + threshold * 2,
      el.polygonSides ?? 5,
    );
    return isPointInPolygon(localP, verts);
  }

  if (el.type === 'arc') {
    const verts = getArcVertices(el, 24);
    if (el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
      if (isPointInPolygon(localP, verts)) return true;
    }
    return distanceToPolyline(localP, verts) <= threshold;
  }

  if (el.type === 'callout') {
    const { polygon } = getCalloutVertices(el);
    return (
      isPointInPolygon(localP, polygon) ||
      distanceToPolyline(localP, [...polygon, polygon[0]]) <= threshold
    );
  }

  if (el.type === 'custom') {
    const verts = getCustomShapeVertices({
      ...el,
      x: box.x - threshold,
      y: box.y - threshold,
      width: box.width + threshold * 2,
      height: box.height + threshold * 2,
    });
    return isPointInPolygon(localP, verts);
  }

  const topPad = el.type === 'frame' ? 28 : threshold;
  return (
    localP.x >= box.x - threshold &&
    localP.x <= box.x + box.width + threshold &&
    localP.y >= box.y - topPad &&
    localP.y <= box.y + box.height + threshold
  );
}

export function findTopElementAt(
  elements: BaseElement[],
  point: Point,
  zoom = 1,
): BaseElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(elements[i], point, zoom)) {
      return elements[i];
    }
  }
  return null;
}
