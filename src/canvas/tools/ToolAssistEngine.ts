import type { BaseElement, BoundingBox, Point } from '../core/types';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';
import { getSmartWorldPorts } from '../smart/coreRegistry';

export interface EqualGapGuide {
  axis: 'x' | 'y';
  gap: number;
  segmentAStart: Point;
  segmentAEnd: Point;
  segmentBStart: Point;
  segmentBEnd: Point;
}

export interface SnapBadgeReadout {
  label: string;
  x: number;
  y: number;
  kind: 'gap' | 'angle' | 'size' | 'port' | 'frame';
}

export interface FrameDropCandidate {
  frame: BaseElement;
  overlapRatio: number;
}

export interface AngleSnapResult {
  point: Point;
  angleDeg: number;
  snapped: boolean;
  lengthPx: number;
}

/**
 * Computes equidistant spacing guides when dragging an element between sibling neighbors.
 */
export function detectEqualGapGuides(
  movingBox: BoundingBox,
  peers: BaseElement[],
  tolerance = 5,
): EqualGapGuide[] {
  const guides: EqualGapGuide[] = [];
  const activeBoxes = peers
    .filter((p) => !p.isDeleted && p.type !== 'frame' && p.type !== 'arrow' && p.type !== 'line')
    .map((p) => getElementBounds(p));

  if (activeBoxes.length < 2) return guides;

  // Horizontal equal gap checks (element centered vertically near peer band)
  const hPeers = activeBoxes
    .filter(
      (b) =>
        Math.min(b.y + b.height, movingBox.y + movingBox.height) >
        Math.max(b.y, movingBox.y) - 24,
    )
    .sort((a, b) => a.x - b.x);

  const leftNeighbors = hPeers.filter((b) => b.x + b.width <= movingBox.x + 2);
  const rightNeighbors = hPeers.filter((b) => b.x >= movingBox.x + movingBox.width - 2);

  if (leftNeighbors.length > 0 && rightNeighbors.length > 0) {
    const left = leftNeighbors[leftNeighbors.length - 1];
    const right = rightNeighbors[0];
    const gapL = movingBox.x - (left.x + left.width);
    const gapR = right.x - (movingBox.x + movingBox.width);
    if (gapL >= 6 && gapR >= 6 && Math.abs(gapL - gapR) <= tolerance) {
      const yMid = Math.round(movingBox.y + movingBox.height / 2);
      guides.push({
        axis: 'x',
        gap: Math.round((gapL + gapR) / 2),
        segmentAStart: { x: left.x + left.width, y: yMid },
        segmentAEnd: { x: movingBox.x, y: yMid },
        segmentBStart: { x: movingBox.x + movingBox.width, y: yMid },
        segmentBEnd: { x: right.x, y: yMid },
      });
    }
  } else if (leftNeighbors.length >= 2) {
    const a = leftNeighbors[leftNeighbors.length - 2];
    const b = leftNeighbors[leftNeighbors.length - 1];
    const prevGap = b.x - (a.x + a.width);
    const curGap = movingBox.x - (b.x + b.width);
    if (prevGap >= 6 && Math.abs(prevGap - curGap) <= tolerance) {
      const yMid = Math.round(movingBox.y + movingBox.height / 2);
      guides.push({
        axis: 'x',
        gap: Math.round(prevGap),
        segmentAStart: { x: a.x + a.width, y: yMid },
        segmentAEnd: { x: b.x, y: yMid },
        segmentBStart: { x: b.x + b.width, y: yMid },
        segmentBEnd: { x: movingBox.x, y: yMid },
      });
    }
  }

  // Vertical equal gap checks
  const vPeers = activeBoxes
    .filter(
      (b) =>
        Math.min(b.x + b.width, movingBox.x + movingBox.width) >
        Math.max(b.x, movingBox.x) - 24,
    )
    .sort((a, b) => a.y - b.y);

  const topNeighbors = vPeers.filter((b) => b.y + b.height <= movingBox.y + 2);
  const bottomNeighbors = vPeers.filter((b) => b.y >= movingBox.y + movingBox.height - 2);

  if (topNeighbors.length > 0 && bottomNeighbors.length > 0) {
    const top = topNeighbors[topNeighbors.length - 1];
    const bot = bottomNeighbors[0];
    const gapT = movingBox.y - (top.y + top.height);
    const gapB = bot.y - (movingBox.y + movingBox.height);
    if (gapT >= 6 && gapB >= 6 && Math.abs(gapT - gapB) <= tolerance) {
      const xMid = Math.round(movingBox.x + movingBox.width / 2);
      guides.push({
        axis: 'y',
        gap: Math.round((gapT + gapB) / 2),
        segmentAStart: { x: xMid, y: top.y + top.height },
        segmentAEnd: { x: xMid, y: movingBox.y },
        segmentBStart: { x: xMid, y: movingBox.y + movingBox.height },
        segmentBEnd: { x: xMid, y: bot.y },
      });
    }
  }

  return guides;
}

/**
 * Identifies the best container frame candidate when dragging an element into/over frames.
 */
export function findEnclosingCandidateFrame(
  movingBox: BoundingBox,
  elements: BaseElement[],
  minOverlapRatio = 0.52,
): FrameDropCandidate | null {
  const area = Math.max(1, movingBox.width * movingBox.height);
  let best: FrameDropCandidate | null = null;

  for (const el of elements) {
    if (el.isDeleted || el.type !== 'frame') continue;
    const fBox = getElementBounds(el);
    const ix = Math.max(
      0,
      Math.min(movingBox.x + movingBox.width, fBox.x + fBox.width) - Math.max(movingBox.x, fBox.x),
    );
    const iy = Math.max(
      0,
      Math.min(movingBox.y + movingBox.height, fBox.y + fBox.height) - Math.max(movingBox.y, fBox.y),
    );
    const ratio = (ix * iy) / area;
    if (ratio >= minOverlapRatio && (!best || ratio > best.overlapRatio)) {
      best = { frame: el, overlapRatio: ratio };
    }
  }

  return best;
}

/**
 * Snaps an endpoint vector to discrete angular increments (15 deg or 45 deg when constrained).
 */
export function snapAngleConstraint(
  origin: Point,
  target: Point,
  stepDegrees = 15,
): AngleSnapResult {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return { point: { ...target }, angleDeg: 0, snapped: false, lengthPx: 0 };
  }
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const snappedDeg = Math.round(rawDeg / stepDegrees) * stepDegrees;
  const rad = (snappedDeg * Math.PI) / 180;
  return {
    point: {
      x: Math.round(origin.x + Math.cos(rad) * len),
      y: Math.round(origin.y + Math.sin(rad) * len),
    },
    angleDeg: ((snappedDeg % 360) + 360) % 360,
    snapped: true,
    lengthPx: Math.round(len),
  };
}

/**
 * Magnetic nearest smart-block port or cardinal face midpoint finder for drawing tools.
 */
export function findNearestMagneticPort(
  cursor: Point,
  elements: BaseElement[],
  maxDist = 24,
  ignoreId?: string,
): { element: BaseElement; point: Point; distance: number; portId?: string } | null {
  let best: { element: BaseElement; point: Point; distance: number; portId?: string } | null = null;

  for (const el of elements) {
    if (el.isDeleted || el.id === ignoreId || el.type === 'arrow' || el.type === 'line' || el.type === 'frame') {
      continue;
    }
    const smartPorts = getSmartWorldPorts(el);
    if (smartPorts.length > 0) {
      for (const port of smartPorts) {
        const d = Math.hypot(cursor.x - port.point.x, cursor.y - port.point.y);
        if (d <= maxDist && (!best || d < best.distance)) {
          best = { element: el, point: { x: port.point.x, y: port.point.y }, distance: d, portId: port.id };
        }
      }
      continue;
    }

    const box = getElementBounds(el);
    const cardinals: Point[] = [
      { x: box.x + box.width / 2, y: box.y },
      { x: box.x + box.width, y: box.y + box.height / 2 },
      { x: box.x + box.width / 2, y: box.y + box.height },
      { x: box.x, y: box.y + box.height / 2 },
      boundsCenter(box),
    ];
    for (const pt of cardinals) {
      const d = Math.hypot(cursor.x - pt.x, cursor.y - pt.y);
      if (d <= maxDist && (!best || d < best.distance)) {
        best = { element: el, point: pt, distance: d };
      }
    }
  }

  return best;
}

/**
 * Aspect-ratio presets and golden-ratio dimension constraints for ShapeTool & PropertiesPanel.
 */
export const ASPECT_RATIO_PRESETS: Array<{
  id: string;
  label: string;
  width: number;
  height: number;
}> = [
  { id: 'card_16_10', label: 'Karta UI 16:10', width: 240, height: 150 },
  { id: 'square_1_1', label: 'Kwadrat 1:1', width: 160, height: 160 },
  { id: 'golden', label: 'Złota proporcja 1.618', width: 226, height: 140 },
  { id: 'slide_16_9', label: 'Slajd 16:9 (1280×720)', width: 1280, height: 720 },
  { id: 'mobile_9_16', label: 'Mobile Ekran (390×844)', width: 390, height: 844 },
  { id: 'tablet_4_3', label: 'Tablet 4:3 (1024×768)', width: 1024, height: 768 },
  { id: 'a4_portrait', label: 'Dokument A4 (794×1123)', width: 794, height: 1123 },
];

export function computeConstrainedBounds(
  start: Point,
  end: Point,
  options: { lockSquare?: boolean; centerFromStart?: boolean; snapGrid?: number },
): BoundingBox {
  let dx = end.x - start.x;
  let dy = end.y - start.y;

  if (options.lockSquare) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }

  let x = options.centerFromStart ? start.x - Math.abs(dx) : dx >= 0 ? start.x : start.x + dx;
  let y = options.centerFromStart ? start.y - Math.abs(dy) : dy >= 0 ? start.y : start.y + dy;
  let width = options.centerFromStart ? Math.abs(dx) * 2 : Math.abs(dx);
  let height = options.centerFromStart ? Math.abs(dy) * 2 : Math.abs(dy);

  const g = options.snapGrid ?? 0;
  if (g > 1) {
    x = Math.round(x / g) * g;
    y = Math.round(y / g) * g;
    width = Math.max(g, Math.round(width / g) * g);
    height = Math.max(g, Math.round(height / g) * g);
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}
