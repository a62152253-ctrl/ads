import type { Point } from '../core/types';
import { getPointsBounds } from './Bounds';
import { distanceToSegment } from './Distance';

export interface TimestampedPoint extends Point {
  t?: number;
}

export interface RecognizedAutoShape {
  type: 'line' | 'rectangle' | 'ellipse' | 'triangle' | 'diamond';
  x: number;
  y: number;
  width: number;
  height: number;
  points?: Point[];
}

/**
 * Simulates organic ink pressure along a path from velocity when hardware stylus pressure isn't available.
 */
export function computeVelocityPressures(
  points: TimestampedPoint[],
  basePressure = 0.52,
): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) {
    return [{ x: points[0].x, y: points[0].y, pressure: points[0].pressure ?? basePressure }];
  }

  const out: Point[] = [];
  let smoothed = points[0].pressure && points[0].pressure !== 0.5 ? points[0].pressure : basePressure;

  for (let i = 0; i < points.length; i += 1) {
    const cur = points[i];
    if (typeof cur.pressure === 'number' && Math.abs(cur.pressure - 0.5) > 0.04) {
      smoothed = smoothed * 0.45 + cur.pressure * 0.55;
      out.push({ x: cur.x, y: cur.y, pressure: Math.max(0.15, Math.min(1, smoothed)) });
      continue;
    }

    if (i === 0) {
      out.push({ x: cur.x, y: cur.y, pressure: basePressure * 0.85 });
      continue;
    }

    const prev = points[i - 1];
    const dist = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const dt = Math.max(4, (cur.t ?? i * 16) - (prev.t ?? (i - 1) * 16));
    const speed = dist / dt; // px/ms
    const targetPressure = Math.max(0.24, Math.min(0.92, 0.86 - speed * 0.24));
    smoothed = smoothed * 0.72 + targetPressure * 0.28;
    out.push({ x: cur.x, y: cur.y, pressure: Number(smoothed.toFixed(3)) });
  }

  // Soft end taper for natural calligraphy/pen lift
  if (out.length >= 4) {
    const last = out[out.length - 1];
    out[out.length - 1] = { ...last, pressure: Math.max(0.18, (last.pressure ?? 0.5) * 0.65) };
  }
  return out;
}

/**
 * Smooths dense freehand points using Catmull-Rom splines while interpolating pressure cleanly.
 */
export function smoothCatmullRom(points: Point[], subdivisions = 2): Point[] {
  if (points.length <= 2 || subdivisions <= 0) return points;

  const out: Point[] = [{ ...points[0] }];
  const steps = Math.max(1, Math.min(4, subdivisions));

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const pr1 = p1.pressure ?? 0.5;
      const pr2 = p2.pressure ?? 0.5;
      out.push({
        x,
        y,
        pressure: pr1 + (pr2 - pr1) * t,
      });
    }
  }
  return out;
}

/**
 * Splits an open or closed point polyline around circular eraser strokes, returning non-trivial sub-paths.
 */
export function splitStrokeByEraser(
  points: Point[],
  eraserCenter: Point,
  radius: number,
): Point[][] {
  if (points.length < 2) return [];
  const rSq = radius * radius;
  const inside = (pt: Point) => {
    const dx = pt.x - eraserCenter.x;
    const dy = pt.y - eraserCenter.y;
    return dx * dx + dy * dy <= rSq;
  };

  const segments: Point[][] = [];
  let current: Point[] = [];

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const ptInside = inside(pt);

    if (i > 0) {
      const prev = points[i - 1];
      const prevInside = inside(prev);
      if (!prevInside && !ptInside) {
        const segDist = distanceToSegment(eraserCenter, prev, pt);
        if (segDist <= radius * 0.92) {
          // Segment cuts straight across the eraser circle between outside endpoints
          if (current.length >= 2) {
            segments.push(current);
          }
          current = [pt];
          continue;
        }
      }
    }

    if (!ptInside) {
      current.push(pt);
    } else if (current.length > 0) {
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [];
    }
  }

  if (current.length >= 2) {
    segments.push(current);
  }
  return segments;
}

/**
 * Deterministic single-stroke recognizer converting hand-drawn primitives into crisp vector shapes.
 */
export function recognizeGeometricShape(rawPoints: Point[]): RecognizedAutoShape | null {
  if (rawPoints.length < 5) return null;
  const bounds = getPointsBounds(rawPoints);
  const diag = Math.hypot(bounds.width, bounds.height);
  if (diag < 22) return null;

  let pathLen = 0;
  for (let i = 1; i < rawPoints.length; i += 1) {
    pathLen += Math.hypot(
      rawPoints[i].x - rawPoints[i - 1].x,
      rawPoints[i].y - rawPoints[i - 1].y,
    );
  }
  if (pathLen < 18) return null;

  const first = rawPoints[0];
  const last = rawPoints[rawPoints.length - 1];
  const chord = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line check
  if (chord / pathLen >= 0.92) {
    return {
      type: 'line',
      x: first.x,
      y: first.y,
      width: last.x - first.x,
      height: last.y - first.y,
      points: [
        { x: 0, y: 0 },
        { x: last.x - first.x, y: last.y - first.y },
      ],
    };
  }

  // Remaining shapes must be reasonably closed
  if (chord > diag * 0.42 || bounds.width < 14 || bounds.height < 14) {
    return null;
  }

  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const rx = bounds.width / 2;
  const ry = bounds.height / 2;

  // 2. Normalized radial variance for Ellipse / Circle vs Rect / Diamond / Triangle
  const radii: number[] = [];
  let boxEdgeDistSum = 0;
  let diamondEdgeDistSum = 0;
  let rectCornerHits = [false, false, false, false];
  let diamondVertexHits = [false, false, false, false];

  const corners: Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
  ];
  const dVerts: Point[] = [
    { x: cx, y: bounds.y },
    { x: bounds.x + bounds.width, y: cy },
    { x: cx, y: bounds.y + bounds.height },
    { x: bounds.x, y: cy },
  ];

  for (const p of rawPoints) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    radii.push(Math.hypot(nx, ny));

    const minBoxDist = Math.min(
      Math.abs(p.x - bounds.x),
      Math.abs(p.x - (bounds.x + bounds.width)),
      Math.abs(p.y - bounds.y),
      Math.abs(p.y - (bounds.y + bounds.height)),
    );
    boxEdgeDistSum += minBoxDist;

    let minDD = Infinity;
    for (let k = 0; k < 4; k += 1) {
      minDD = Math.min(minDD, distanceToSegment(p, dVerts[k], dVerts[(k + 1) % 4]));
      if (Math.hypot(p.x - corners[k].x, p.y - corners[k].y) < diag * 0.22) {
        rectCornerHits[k] = true;
      }
      if (Math.hypot(p.x - dVerts[k].x, p.y - dVerts[k].y) < diag * 0.22) {
        diamondVertexHits[k] = true;
      }
    }
    diamondEdgeDistSum += minDD;
  }

  const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;
  const varianceR =
    radii.reduce((acc, r) => acc + (r - meanR) * (r - meanR), 0) / radii.length;
  const stdR = Math.sqrt(varianceR);
  const avgBoxDist = boxEdgeDistSum / rawPoints.length / diag;
  const avgDiamondDist = diamondEdgeDistSum / rawPoints.length / diag;

  // Triangle detector: check top vs bottom horizontal spread
  const topBand = rawPoints.filter((p) => p.y <= bounds.y + bounds.height * 0.25);
  const botBand = rawPoints.filter((p) => p.y >= bounds.y + bounds.height * 0.75);
  const topSpan =
    topBand.length > 0
      ? Math.max(...topBand.map((p) => p.x)) - Math.min(...topBand.map((p) => p.x))
      : bounds.width;
  const botSpan =
    botBand.length > 0
      ? Math.max(...botBand.map((p) => p.x)) - Math.min(...botBand.map((p) => p.x))
      : 0;
  if (topSpan < bounds.width * 0.35 && botSpan > bounds.width * 0.65 && avgBoxDist > 0.06) {
    return {
      type: 'triangle',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  if (stdR < 0.14 && Math.abs(meanR - 1) < 0.22) {
    return {
      type: 'ellipse',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  if (diamondVertexHits.filter(Boolean).length >= 3 && avgDiamondDist < avgBoxDist * 0.9) {
    return {
      type: 'diamond',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  if (rectCornerHits.filter(Boolean).length >= 3 && avgBoxDist < 0.11) {
    return {
      type: 'rectangle',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  if (stdR < 0.19) {
    return {
      type: 'ellipse',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  return null;
}
