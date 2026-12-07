import type { BaseElement, BoundingBox, Point } from '../core/types';
import { sampleBezierSegments } from './CurveGeometry';
import { rotatePoint } from './Vector2';

export function normalizeRect(
  x: number,
  y: number,
  width: number,
  height: number,
): BoundingBox {
  return {
    x: width >= 0 ? x : x + width,
    y: height >= 0 ? y : y + height,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

export function getPointsBounds(points: Point[]): BoundingBox {
  if (points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(4, maxX - minX),
    height: Math.max(4, maxY - minY),
  };
}

export function getElementUnrotatedBounds(el: BaseElement): BoundingBox {
  if (
    (el.type === 'freedraw' ||
      el.type === 'pencil' ||
      el.type === 'pen' ||
      el.type === 'brush' ||
      el.type === 'marker' ||
      el.type === 'calligraphy' ||
      el.type === 'spray' ||
      el.type === 'line' ||
      el.type === 'arrow') &&
    el.points &&
    el.points.length > 0
  ) {
    const absPoints = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
    return getPointsBounds(absPoints);
  }

  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
    const sampled = sampleBezierSegments(
      el.x,
      el.y,
      el.bezierNodes,
      Boolean(el.closed),
      12,
    );
    return getPointsBounds(sampled);
  }

  if (el.type === 'text') {
    const fontSize = el.fontSize ?? 20;
    const lines = (el.text || '').split('\n');
    const maxChars = Math.max(2, ...lines.map((l) => l.length));
    return {
      x: el.x,
      y: el.y,
      width: Math.max(el.width || 0, maxChars * fontSize * 0.58),
      height: Math.max(el.height || 0, lines.length * fontSize * 1.3),
    };
  }

  return normalizeRect(el.x, el.y, el.width, el.height);
}

export function getElementBounds(el: BaseElement): BoundingBox {
  const box = getElementUnrotatedBounds(el);
  if (!el.angle) return box;

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const center = { x: cx, y: cy };
  const corners: Point[] = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ].map((c) => rotatePoint(c, center, el.angle));

  return getPointsBounds(corners);
}

export function getGroupBounds(elements: BaseElement[]): BoundingBox | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const b = getElementBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function boundsCenter(box: BoundingBox): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export function expandBounds(box: BoundingBox, padding: number): BoundingBox {
  return {
    x: box.x - padding,
    y: box.y - padding,
    width: box.width + padding * 2,
    height: box.height + padding * 2,
  };
}
