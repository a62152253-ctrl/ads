import type { BezierNode, Point } from '../core/types';

/**
 * Ramer-Douglas-Peucker simplification for smooth freehand paths.
 */
export function simplifyPoints(points: Point[], tolerance = 1.4): Point[] {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    let d: number;
    if (lenSq === 0) {
      d = Math.hypot(p.x - start.x, p.y - start.y);
    } else {
      const t = ((p.x - start.x) * dx + (p.y - start.y) * dy) / lenSq;
      d = Math.hypot(p.x - (start.x + t * dx), p.y - (start.y + t * dy));
    }
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > tolerance) {
    const left = simplifyPoints(points.slice(0, index + 1), tolerance);
    const right = simplifyPoints(points.slice(index), tolerance);
    return [...left.slice(0, -1), ...right];
  }

  return [start, end];
}

export function smoothStrokeSegments(
  points: Point[],
): Array<{ cp: Point; to: Point }> {
  if (points.length < 2) return [];
  const result: Array<{ cp: Point; to: Point }> = [];
  for (let i = 1; i < points.length - 1; i++) {
    const mid: Point = {
      x: (points[i].x + points[i + 1].x) / 2,
      y: (points[i].y + points[i + 1].y) / 2,
    };
    result.push({ cp: points[i], to: mid });
  }
  const last = points[points.length - 1];
  result.push({ cp: last, to: last });
  return result;
}

export function sampleBezierSegments(
  originX: number,
  originY: number,
  nodes: BezierNode[],
  closed = false,
  stepsPerSeg = 14,
): Point[] {
  if (nodes.length === 0) return [];
  if (nodes.length === 1) {
    return [{ x: originX + nodes[0].x, y: originY + nodes[0].y }];
  }

  const pts: Point[] = [];
  const segCount = closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const p0x = originX + a.x;
    const p0y = originY + a.y;
    const c1x = originX + a.x + a.outX;
    const c1y = originY + a.y + a.outY;
    const c2x = originX + b.x + b.inX;
    const c2y = originY + b.y + b.inY;
    const p3x = originX + b.x;
    const p3y = originY + b.y;

    for (let s = i === 0 ? 0 : 1; s <= stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0x +
        3 * mt * mt * t * c1x +
        3 * mt * t * t * c2x +
        t * t * t * p3x;
      const y =
        mt * mt * mt * p0y +
        3 * mt * mt * t * c1y +
        3 * mt * t * t * c2y +
        t * t * t * p3y;
      pts.push({ x, y });
    }
  }
  return pts;
}
