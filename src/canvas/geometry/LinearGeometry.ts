import type { BaseElement, Point } from '../core/types';

export function getAbsolutePoints(el: BaseElement): Point[] {
  if (!el.points || el.points.length === 0) {
    return [
      { x: el.x, y: el.y },
      { x: el.x + el.width, y: el.y + el.height },
    ];
  }
  return el.points.map((p) => ({
    x: el.x + p.x,
    y: el.y + p.y,
    pressure: p.pressure,
  }));
}

export function getLinearEndpoints(el: BaseElement): {
  start: Point;
  end: Point;
} {
  const pts = getAbsolutePoints(el);
  return {
    start: pts[0],
    end: pts[pts.length - 1],
  };
}

export function getSegmentAngle(a: Point, b: Point): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function snapAngle(start: Point, end: Point, stepDeg = 15): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return end;
  const stepRad = (stepDeg * Math.PI) / 180;
  const snapped = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad;
  return {
    x: start.x + Math.cos(snapped) * dist,
    y: start.y + Math.sin(snapped) * dist,
  };
}

export function computeOrthogonalPoints(
  start: Point,
  end: Point,
  startDir?: 'horizontal' | 'vertical',
): Point[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  if (Math.abs(dx) < 6 || Math.abs(dy) < 6) {
    return [start, end];
  }

  const preferH =
    startDir === 'horizontal'
      ? true
      : startDir === 'vertical'
        ? false
        : Math.abs(dx) >= Math.abs(dy);

  if (preferH) {
    const midX = start.x + dx / 2;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }

  const midY = start.y + dy / 2;
  return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
}
