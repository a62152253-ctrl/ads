import type { BaseElement, Point } from '../core/types';
import { getElementUnrotatedBounds } from './Bounds';
import {
  getCustomShapeVertices,
  getDiamondVertices,
  getPolygonVertices,
  getStarVertices,
  getTriangleVertices,
  isPointInPolygon,
} from './ShapeGeometry';
import { rotatePoint } from './Vector2';

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceToPolyline(p: Point, points: Point[]): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y);
  let min = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const d = distanceToSegment(p, points[i], points[i + 1]);
    if (d < min) min = d;
  }
  return min;
}

export function distanceToPolygonEdges(p: Point, vertices: Point[]): number {
  if (vertices.length === 0) return Infinity;
  if (isPointInPolygon(p, vertices)) return 0;
  let min = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    const d = distanceToSegment(
      p,
      vertices[i],
      vertices[(i + 1) % vertices.length],
    );
    if (d < min) min = d;
  }
  return min;
}

export function distanceToBox(
  p: Point,
  x: number,
  y: number,
  w: number,
  h: number,
): number {
  const dx = Math.max(x - p.x, 0, p.x - (x + w));
  const dy = Math.max(y - p.y, 0, p.y - (y + h));
  return Math.hypot(dx, dy);
}

export function distanceToEllipse(
  p: Point,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): number {
  const safeRx = Math.max(1, rx);
  const safeRy = Math.max(1, ry);
  const nx = (p.x - cx) / safeRx;
  const ny = (p.y - cy) / safeRy;
  const norm = Math.hypot(nx, ny);
  if (norm <= 1) return 0;
  const edgeX = cx + (nx / norm) * safeRx;
  const edgeY = cy + (ny / norm) * safeRy;
  return Math.hypot(p.x - edgeX, p.y - edgeY);
}

export function distanceToElement(p: Point, el: BaseElement): number {
  const box = getElementUnrotatedBounds(el);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const localP = el.angle ? rotatePoint(p, center, -el.angle) : p;

  if (el.points && el.points.length > 0) {
    const abs = el.points.map((pt) => ({ x: el.x + pt.x, y: el.y + pt.y }));
    return distanceToPolyline(localP, abs);
  }

  if (el.type === 'ellipse') {
    return distanceToEllipse(
      localP,
      center.x,
      center.y,
      box.width / 2,
      box.height / 2,
    );
  }

  if (el.type === 'diamond') {
    return distanceToPolygonEdges(
      localP,
      getDiamondVertices(box.x, box.y, box.width, box.height),
    );
  }

  if (el.type === 'triangle') {
    return distanceToPolygonEdges(
      localP,
      getTriangleVertices(box.x, box.y, box.width, box.height),
    );
  }

  if (el.type === 'polygon') {
    return distanceToPolygonEdges(
      localP,
      getPolygonVertices(box.x, box.y, box.width, box.height, el.polygonSides ?? 6),
    );
  }

  if (el.type === 'star') {
    return distanceToPolygonEdges(
      localP,
      getStarVertices(box.x, box.y, box.width, box.height, el.polygonSides ?? 5),
    );
  }

  if (el.type === 'custom') {
    return distanceToPolygonEdges(localP, getCustomShapeVertices(el));
  }

  return distanceToBox(localP, box.x, box.y, box.width, box.height);
}
