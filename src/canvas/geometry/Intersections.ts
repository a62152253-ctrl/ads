import type { BoundingBox, Point } from '../core/types';
import { rotatePoint } from './Vector2';

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function boxContainsPoint(box: BoundingBox, p: Point): boolean {
  return (
    p.x >= box.x &&
    p.x <= box.x + box.width &&
    p.y >= box.y &&
    p.y <= box.y + box.height
  );
}

export function segmentIntersection(
  p1: Point,
  p2: Point,
  p3: Point,
  p4: Point,
): Point | null {
  const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
  if (Math.abs(denom) < 1e-9) return null;

  const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
  const u = -((p1.x - p2.x) * (p1.y - p3.y) - (p1.y - p2.y) * (p1.x - p3.x)) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      x: p1.x + t * (p2.x - p1.x),
      y: p1.y + t * (p2.y - p1.y),
    };
  }
  return null;
}

export function lineIntersectsBox(
  a: Point,
  b: Point,
  box: BoundingBox,
): Point | null {
  const corners: Point[] = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];

  let closest: Point | null = null;
  let minDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const hit = segmentIntersection(a, b, corners[i], corners[(i + 1) % 4]);
    if (hit) {
      const d = Math.hypot(hit.x - a.x, hit.y - a.y);
      if (d < minDist) {
        minDist = d;
        closest = hit;
      }
    }
  }
  return closest;
}

export function lineIntersectsPolygon(
  a: Point,
  b: Point,
  vertices: Point[],
): Point | null {
  let closest: Point | null = null;
  let minDist = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    const hit = segmentIntersection(
      a,
      b,
      vertices[i],
      vertices[(i + 1) % vertices.length],
    );
    if (hit) {
      const d = Math.hypot(hit.x - a.x, hit.y - a.y);
      if (d < minDist) {
        minDist = d;
        closest = hit;
      }
    }
  }
  return closest;
}

export function lineIntersectsEllipse(
  a: Point,
  b: Point,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle = 0,
): Point | null {
  const center = { x: cx, y: cy };
  const la = angle ? rotatePoint(a, center, -angle) : a;
  const lb = angle ? rotatePoint(b, center, -angle) : b;

  const x1 = (la.x - cx) / Math.max(1, rx);
  const y1 = (la.y - cy) / Math.max(1, ry);
  const x2 = (lb.x - cx) / Math.max(1, rx);
  const y2 = (lb.y - cy) / Math.max(1, ry);

  const dx = x2 - x1;
  const dy = y2 - y1;
  const A = dx * dx + dy * dy;
  if (A < 1e-9) return null;

  const B = 2 * (x1 * dx + y1 * dy);
  const C = x1 * x1 + y1 * y1 - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-B - sqrtDisc) / (2 * A);
  const t2 = (-B + sqrtDisc) / (2 * A);

  const validT = [t1, t2]
    .filter((t) => t >= 0 && t <= 1)
    .sort((u, v) => u - v)[0];
  if (validT === undefined) return null;

  const localHit: Point = {
    x: cx + (x1 + validT * dx) * rx,
    y: cy + (y1 + validT * dy) * ry,
  };
  return angle ? rotatePoint(localHit, center, angle) : localHit;
}

export function polygonIntersectsBox(
  vertices: Point[],
  box: BoundingBox,
): boolean {
  for (const v of vertices) {
    if (boxContainsPoint(box, v)) return true;
  }
  const boxVerts: Point[] = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    if (lineIntersectsBox(a, b, box)) return true;
  }
  // Check if box corners are inside polygon
  for (const bv of boxVerts) {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const xi = vertices[i].x;
      const yi = vertices[i].y;
      const xj = vertices[j].x;
      const yj = vertices[j].y;
      if (
        yi > bv.y !== yj > bv.y &&
        bv.x < ((xj - xi) * (bv.y - yi)) / (yj - yi || 1e-9) + xi
      ) {
        inside = !inside;
      }
    }
    if (inside) return true;
  }
  return false;
}

export function splitPolylineByLine(
  points: Point[],
  cutA: Point,
  cutB: Point,
): [Point[], Point[]] | null {
  if (points.length < 2) return null;
  for (let i = 0; i < points.length - 1; i++) {
    const hit = segmentIntersection(points[i], points[i + 1], cutA, cutB);
    if (hit) {
      const partA = [...points.slice(0, i + 1), { ...hit }];
      const partB = [{ ...hit }, ...points.slice(i + 1)];
      if (partA.length >= 2 && partB.length >= 2) {
        return [partA, partB];
      }
    }
  }
  return null;
}

function clipPolygonHalfPlane(
  vertices: Point[],
  cutA: Point,
  cutB: Point,
  keepSide: 1 | -1,
): Point[] {
  if (vertices.length < 3) return [];
  const sideVal = (p: Point) =>
    ((cutB.x - cutA.x) * (p.y - cutA.y) - (cutB.y - cutA.y) * (p.x - cutA.x)) * keepSide;

  const output: Point[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const curr = vertices[i];
    const prev = vertices[(i + vertices.length - 1) % vertices.length];
    const cSide = sideVal(curr);
    const pSide = sideVal(prev);
    const currIn = cSide >= -1e-6;
    const prevIn = pSide >= -1e-6;

    const intersectEdge = (): Point => {
      const denom = pSide - cSide;
      const t = Math.abs(denom) < 1e-9 ? 0.5 : pSide / denom;
      return {
        x: prev.x + t * (curr.x - prev.x),
        y: prev.y + t * (curr.y - prev.y),
      };
    };

    if (currIn) {
      if (!prevIn) output.push(intersectEdge());
      output.push(curr);
    } else if (prevIn) {
      output.push(intersectEdge());
    }
  }
  return output;
}

export function splitPolygonByLine(
  vertices: Point[],
  cutA: Point,
  cutB: Point,
): [Point[], Point[]] | null {
  if (vertices.length < 3) return null;
  let crosses = 0;
  for (let i = 0; i < vertices.length; i++) {
    if (segmentIntersection(vertices[i], vertices[(i + 1) % vertices.length], cutA, cutB)) {
      crosses++;
    }
  }
  if (crosses < 2) return null;

  const left = clipPolygonHalfPlane(vertices, cutA, cutB, 1);
  const right = clipPolygonHalfPlane(vertices, cutA, cutB, -1);
  if (left.length < 3 || right.length < 3) return null;
  return [left, right];
}
