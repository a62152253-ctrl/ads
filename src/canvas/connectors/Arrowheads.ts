import type { ArrowheadType, Point } from '../core/types';

export interface ArrowheadGeometry {
  type: ArrowheadType;
  tip: Point;
  points: Point[];
  radius?: number;
}

export function computeArrowhead(
  tip: Point,
  from: Point,
  type: ArrowheadType,
  size = 14,
): ArrowheadGeometry | null {
  if (type === 'none') return null;
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);

  if (type === 'dot') {
    const r = Math.max(3.5, size * 0.3);
    return {
      type,
      tip,
      points: [{ x: tip.x - Math.cos(angle) * r, y: tip.y - Math.sin(angle) * r }],
      radius: r,
    };
  }

  if (type === 'bar') {
    const perp = angle + Math.PI / 2;
    const half = size * 0.55;
    return {
      type,
      tip,
      points: [
        { x: tip.x + Math.cos(perp) * half, y: tip.y + Math.sin(perp) * half },
        { x: tip.x - Math.cos(perp) * half, y: tip.y - Math.sin(perp) * half },
      ],
    };
  }

  const spread = Math.PI / 6.5;
  const left: Point = {
    x: tip.x - size * Math.cos(angle - spread),
    y: tip.y - size * Math.sin(angle - spread),
  };
  const right: Point = {
    x: tip.x - size * Math.cos(angle + spread),
    y: tip.y - size * Math.sin(angle + spread),
  };

  return {
    type,
    tip,
    points: [left, tip, right],
  };
}
