import type { BaseElement, Point } from '../core/types';
import { getAbsolutePoints } from '../geometry/LinearGeometry';

export function hitTestLinearPoint(
  el: BaseElement,
  worldPoint: Point,
  zoom = 1,
): number {
  const pts = getAbsolutePoints(el);
  const radius = 10 / Math.max(0.4, zoom);
  for (let i = 0; i < pts.length; i++) {
    if (Math.hypot(pts[i].x - worldPoint.x, pts[i].y - worldPoint.y) <= radius) {
      return i;
    }
  }
  return -1;
}

export function getLinearGhostMidpoints(
  el: BaseElement,
): Array<{ segmentIndex: number; point: Point }> {
  const pts = getAbsolutePoints(el);
  if (el.elbowed || pts.length < 2) return [];
  const mids: Array<{ segmentIndex: number; point: Point }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    if (Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) >= 24) {
      mids.push({
        segmentIndex: i,
        point: {
          x: (pts[i].x + pts[i + 1].x) / 2,
          y: (pts[i].y + pts[i + 1].y) / 2,
        },
      });
    }
  }
  return mids;
}

export function hitTestGhostMidpoint(
  el: BaseElement,
  worldPoint: Point,
  zoom = 1,
): number {
  const radius = 9 / Math.max(0.4, zoom);
  for (const item of getLinearGhostMidpoints(el)) {
    if (
      Math.hypot(item.point.x - worldPoint.x, item.point.y - worldPoint.y) <=
      radius
    ) {
      return item.segmentIndex;
    }
  }
  return -1;
}

export function updateLinearPoint(
  el: BaseElement,
  index: number,
  worldPoint: Point,
): BaseElement {
  const abs = getAbsolutePoints(el);
  if (index < 0 || index >= abs.length) return el;

  const updated = abs.map((p, idx) => (idx === index ? worldPoint : p));
  const origin = updated[0];
  const last = updated[updated.length - 1];

  return {
    ...el,
    x: origin.x,
    y: origin.y,
    width: last.x - origin.x,
    height: last.y - origin.y,
    points: updated.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
    startBinding: index === 0 ? null : el.startBinding,
    endBinding: index === updated.length - 1 ? null : el.endBinding,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}

export function insertLinearMidpoint(
  el: BaseElement,
  segmentIndex: number,
  atPoint?: Point,
): BaseElement {
  const abs = getAbsolutePoints(el);
  if (segmentIndex < 0 || segmentIndex >= abs.length - 1) return el;
  const a = abs[segmentIndex];
  const b = abs[segmentIndex + 1];
  const mid = atPoint ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const next = [
    ...abs.slice(0, segmentIndex + 1),
    mid,
    ...abs.slice(segmentIndex + 1),
  ];
  const origin = next[0];

  return {
    ...el,
    x: origin.x,
    y: origin.y,
    elbowed: false,
    points: next.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}

export function removeLinearPoint(
  el: BaseElement,
  index: number,
): BaseElement {
  const abs = getAbsolutePoints(el);
  if (abs.length <= 2 || index <= 0 || index >= abs.length - 1) return el;
  const next = abs.filter((_, idx) => idx !== index);
  const origin = next[0];
  const last = next[next.length - 1];

  return {
    ...el,
    x: origin.x,
    y: origin.y,
    width: last.x - origin.x,
    height: last.y - origin.y,
    points: next.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}
