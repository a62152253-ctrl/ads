import type { BaseElement, Point } from '../core/types';
import { getElementUnrotatedBounds, normalizeRect } from './Bounds';
import { rotatePoint } from './Vector2';

export function getDiamondVertices(
  x: number,
  y: number,
  w: number,
  h: number,
): Point[] {
  return [
    { x: x + w / 2, y },
    { x: x + w, y: y + h / 2 },
    { x: x + w / 2, y: y + h },
    { x, y: y + h / 2 },
  ];
}

export function getTriangleVertices(
  x: number,
  y: number,
  w: number,
  h: number,
): Point[] {
  return [
    { x: x + w / 2, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

export function getPolygonVertices(
  x: number,
  y: number,
  w: number,
  h: number,
  sides: number,
): Point[] {
  const count = Math.max(3, Math.min(12, sides));
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const vertices: Point[] = [];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
    vertices.push({
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
    });
  }
  return vertices;
}

export function getStarVertices(
  x: number,
  y: number,
  w: number,
  h: number,
  tips: number,
  innerRatio = 0.45,
): Point[] {
  const count = Math.max(3, Math.min(12, tips));
  const clampedInner = Math.max(0.18, Math.min(0.85, innerRatio));
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const vertices: Point[] = [];
  for (let i = 0; i < count * 2; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / count;
    const ratio = i % 2 === 0 ? 1 : clampedInner;
    vertices.push({
      x: cx + rx * ratio * Math.cos(angle),
      y: cy + ry * ratio * Math.sin(angle),
    });
  }
  return vertices;
}

export function getCustomShapeVertices(
  el: BaseElement,
): Point[] {
  const { x, y, width: w, height: h } = normalizeRect(el.x, el.y, el.width, el.height);
  const kind = el.customKind ?? 'heart';

  if (kind === 'bolt') {
    return [
      [0.58, 0.0],
      [0.14, 0.56],
      [0.48, 0.56],
      [0.36, 1.0],
      [0.86, 0.42],
      [0.52, 0.42],
    ].map(([rx, ry]) => ({ x: x + rx * w, y: y + ry * h }));
  }

  if (kind === 'callout') {
    return [
      [0.06, 0.0],
      [0.94, 0.0],
      [1.0, 0.08],
      [1.0, 0.72],
      [0.94, 0.78],
      [0.42, 0.78],
      [0.2, 1.0],
      [0.26, 0.78],
      [0.06, 0.78],
      [0.0, 0.72],
      [0.0, 0.08],
    ].map(([rx, ry]) => ({ x: x + rx * w, y: y + ry * h }));
  }

  if (kind === 'shield') {
    return [
      [0.5, 0.0],
      [0.95, 0.14],
      [0.92, 0.52],
      [0.74, 0.82],
      [0.5, 1.0],
      [0.26, 0.82],
      [0.08, 0.52],
      [0.05, 0.14],
    ].map(([rx, ry]) => ({ x: x + rx * w, y: y + ry * h }));
  }

  if (kind === 'hexagon') {
    return getPolygonVertices(x, y, w, h, 6);
  }

  if (kind === 'database') {
    const pts: Point[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      pts.push({ x: x + w * (0.5 + 0.48 * Math.cos(a)), y: y + h * (0.16 + 0.14 * Math.sin(a)) });
    }
    pts.push({ x: x + w * 0.98, y: y + h * 0.84 });
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push({ x: x + w * (0.5 + 0.48 * Math.cos(a)), y: y + h * (0.84 + 0.14 * Math.sin(a)) });
    }
    pts.push({ x: x + w * 0.02, y: y + h * 0.16 });
    return pts;
  }

  if (kind === 'gear') {
    const pts: Point[] = [];
    const teeth = 8;
    const cx = x + w / 2;
    const cy = y + h / 2;
    for (let i = 0; i < teeth * 4; i++) {
      const toothPhase = i % 4;
      const a = -Math.PI / 2 + (i * Math.PI * 2) / (teeth * 4);
      const rad = toothPhase === 1 || toothPhase === 2 ? 0.5 : 0.36;
      pts.push({ x: cx + w * rad * Math.cos(a), y: cy + h * rad * Math.sin(a) });
    }
    return pts;
  }

  if (kind === 'heart') {
    const pts: Point[] = [];
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(
        13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t)
      );
      pts.push({ x: x + ((hx + 16) / 32) * w, y: y + ((hy + 14) / 31) * h });
    }
    return pts;
  }

  return [
    [0.24, 0.85],
    [0.08, 0.82],
    [0.02, 0.65],
    [0.08, 0.48],
    [0.22, 0.44],
    [0.26, 0.22],
    [0.45, 0.12],
    [0.64, 0.22],
    [0.74, 0.18],
    [0.88, 0.3],
    [0.92, 0.48],
    [0.98, 0.64],
    [0.9, 0.82],
    [0.74, 0.85],
  ].map(([rx, ry]) => ({ x: x + rx * w, y: y + ry * h }));
}

export function getArcVertices(el: BaseElement, steps = 28): Point[] {
  const { x, y, width: w, height: h } = normalizeRect(el.x, el.y, el.width, el.height);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.max(2, w / 2);
  const ry = Math.max(2, h / 2);
  const startDeg = el.startAngle ?? -45;
  const endDeg = el.endAngle ?? 225;
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const sweep = endRad - startRad;
  const count = Math.max(6, Math.round((Math.abs(sweep) / (Math.PI * 2)) * steps));
  const pts: Point[] = [];
  if (el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
    pts.push({ x: cx, y: cy });
  }
  for (let i = 0; i <= count; i++) {
    const a = startRad + (sweep * i) / count;
    pts.push({
      x: cx + rx * Math.cos(a),
      y: cy + ry * Math.sin(a),
    });
  }
  return pts;
}

export function getCalloutVertices(el: BaseElement): {
  polygon: Point[];
  tailTip: Point;
  anchorA: Point;
  anchorB: Point;
} {
  const { x, y, width: w, height: h } = normalizeRect(el.x, el.y, el.width, el.height);
  const relTail = el.tailPoint ?? { x: w * 0.22, y: h + 34 };
  const tailTip: Point = { x: x + relTail.x, y: y + relTail.y };
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dx = tailTip.x - cx;
  const dy = tailTip.y - cy;

  // Pick nearest edge on box to attach tail base cleanly
  const absRatioX = Math.abs(dx) / Math.max(1, w / 2);
  const absRatioY = Math.abs(dy) / Math.max(1, h / 2);
  const span = Math.max(14, Math.min(28, Math.min(w, h) * 0.24));

  let anchorA: Point;
  let anchorB: Point;
  const corners: Point[] = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];

  const polygon: Point[] = [];
  if (absRatioY >= absRatioX) {
    if (dy >= 0) {
      // Bottom edge (right-to-left between corner[2] and corner[3])
      const mx = Math.max(x + span * 0.7, Math.min(x + w - span * 0.7, tailTip.x));
      anchorA = { x: Math.min(x + w - 4, mx + span / 2), y: y + h };
      anchorB = { x: Math.max(x + 4, mx - span / 2), y: y + h };
      polygon.push(corners[0], corners[1], corners[2], anchorA, tailTip, anchorB, corners[3]);
    } else {
      // Top edge (left-to-right between corner[0] and corner[1])
      const mx = Math.max(x + span * 0.7, Math.min(x + w - span * 0.7, tailTip.x));
      anchorA = { x: Math.max(x + 4, mx - span / 2), y };
      anchorB = { x: Math.min(x + w - 4, mx + span / 2), y };
      polygon.push(corners[0], anchorA, tailTip, anchorB, corners[1], corners[2], corners[3]);
    }
  } else {
    if (dx >= 0) {
      // Right edge (top-to-bottom between corner[1] and corner[2])
      const my = Math.max(y + span * 0.7, Math.min(y + h - span * 0.7, tailTip.y));
      anchorA = { x: x + w, y: Math.max(y + 4, my - span / 2) };
      anchorB = { x: x + w, y: Math.min(y + h - 4, my + span / 2) };
      polygon.push(corners[0], corners[1], anchorA, tailTip, anchorB, corners[2], corners[3]);
    } else {
      // Left edge (bottom-to-top between corner[3] and corner[0])
      const my = Math.max(y + span * 0.7, Math.min(y + h - span * 0.7, tailTip.y));
      anchorA = { x, y: Math.min(y + h - 4, my + span / 2) };
      anchorB = { x, y: Math.max(y + 4, my - span / 2) };
      polygon.push(corners[0], corners[1], corners[2], corners[3], anchorA, tailTip, anchorB);
    }
  }

  return { polygon, tailTip, anchorA, anchorB };
}

export function isPointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getElementOutlinePolygon(el: BaseElement): Point[] {
  const box = getElementUnrotatedBounds(el);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  let localVerts: Point[];

  if (el.type === 'diamond') {
    localVerts = getDiamondVertices(box.x, box.y, box.width, box.height);
  } else if (el.type === 'triangle') {
    localVerts = getTriangleVertices(box.x, box.y, box.width, box.height);
  } else if (el.type === 'polygon') {
    localVerts = getPolygonVertices(
      box.x,
      box.y,
      box.width,
      box.height,
      el.polygonSides ?? 6,
    );
  } else if (el.type === 'star') {
    localVerts = getStarVertices(
      box.x,
      box.y,
      box.width,
      box.height,
      el.polygonSides ?? 5,
      el.starInnerRatio ?? 0.45,
    );
  } else if (el.type === 'arc') {
    localVerts = getArcVertices(el, 20);
  } else if (el.type === 'callout') {
    localVerts = getCalloutVertices(el).polygon;
  } else if (el.type === 'custom') {
    localVerts = getCustomShapeVertices(el);
  } else if (el.type === 'ellipse') {
    localVerts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      localVerts.push({
        x: center.x + (box.width / 2) * Math.cos(a),
        y: center.y + (box.height / 2) * Math.sin(a),
      });
    }
  } else {
    localVerts = [
      { x: box.x, y: box.y },
      { x: box.x + box.width, y: box.y },
      { x: box.x + box.width, y: box.y + box.height },
      { x: box.x, y: box.y + box.height },
    ];
  }

  return el.angle
    ? localVerts.map((v) => rotatePoint(v, center, el.angle))
    : localVerts;
}
