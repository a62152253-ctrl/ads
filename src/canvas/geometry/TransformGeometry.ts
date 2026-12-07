import type { BaseElement, BoundingBox, Point } from '../core/types';
import { getElementUnrotatedBounds, normalizeRect } from './Bounds';
import { rotatePoint } from './Vector2';

export function translateElement(
  el: BaseElement,
  dx: number,
  dy: number,
): BaseElement {
  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}

export function scaleElementBox(
  el: BaseElement,
  oldBounds: BoundingBox,
  newBounds: BoundingBox,
): BaseElement {
  const oldW = Math.max(1, oldBounds.width);
  const oldH = Math.max(1, oldBounds.height);
  const scaleX = newBounds.width / oldW;
  const scaleY = newBounds.height / oldH;

  if (el.points && el.points.length > 0) {
    const absPoints = el.points.map((p) => ({
      x: newBounds.x + ((el.x + p.x - oldBounds.x) / oldW) * newBounds.width,
      y: newBounds.y + ((el.y + p.y - oldBounds.y) / oldH) * newBounds.height,
      pressure: p.pressure,
    }));
    const origin = absPoints[0];
    return {
      ...el,
      x: origin.x,
      y: origin.y,
      width: newBounds.width,
      height: newBounds.height,
      points: absPoints.map((p) => ({
        x: p.x - origin.x,
        y: p.y - origin.y,
        pressure: p.pressure,
      })),
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  }

  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
    const scaledNodes = el.bezierNodes.map((n) => ({
      x: newBounds.x + ((el.x + n.x - oldBounds.x) / oldW) * newBounds.width,
      y: newBounds.y + ((el.y + n.y - oldBounds.y) / oldH) * newBounds.height,
      inX: n.inX * scaleX,
      inY: n.inY * scaleY,
      outX: n.outX * scaleX,
      outY: n.outY * scaleY,
    }));
    const origin = scaledNodes[0];
    return {
      ...el,
      x: origin.x,
      y: origin.y,
      width: newBounds.width,
      height: newBounds.height,
      bezierNodes: scaledNodes.map((n) => ({
        ...n,
        x: n.x - origin.x,
        y: n.y - origin.y,
      })),
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  }

  if (el.type === 'text') {
    const nextFont = Math.round(
      Math.min(96, Math.max(10, (el.fontSize ?? 20) * scaleY)),
    );
    return {
      ...el,
      x: newBounds.x,
      y: newBounds.y,
      width: newBounds.width,
      height: newBounds.height,
      fontSize: nextFont,
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  }

  const base = normalizeRect(el.x, el.y, el.width, el.height);
  return {
    ...el,
    x: newBounds.x + (base.x - oldBounds.x) * scaleX,
    y: newBounds.y + (base.y - oldBounds.y) * scaleY,
    width: Math.max(8, base.width * scaleX),
    height: Math.max(8, base.height * scaleY),
    tailPoint: el.tailPoint
      ? { x: el.tailPoint.x * scaleX, y: el.tailPoint.y * scaleY }
      : el.tailPoint,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}

export function rotateElementAroundPoint(
  el: BaseElement,
  pivot: Point,
  deltaAngle: number,
): BaseElement {
  const box = getElementUnrotatedBounds(el);
  const elCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const rotatedCenter = rotatePoint(elCenter, pivot, deltaAngle);
  const dx = rotatedCenter.x - elCenter.x;
  const dy = rotatedCenter.y - elCenter.y;

  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    angle: (el.angle || 0) + deltaAngle,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}

export function flipElement(
  el: BaseElement,
  axis: 'horizontal' | 'vertical',
  groupBounds?: BoundingBox,
): BaseElement {
  const bounds = getElementUnrotatedBounds(el);
  const mirrorBox = groupBounds ?? bounds;

  let nextX = el.x;
  let nextY = el.y;
  if (groupBounds) {
    if (axis === 'horizontal') {
      nextX =
        mirrorBox.x + mirrorBox.width - (bounds.x - mirrorBox.x) - bounds.width;
    } else {
      nextY =
        mirrorBox.y +
        mirrorBox.height -
        (bounds.y - mirrorBox.y) -
        bounds.height;
    }
  }

  if (el.points && el.points.length > 0) {
    const flipped = el.points.map((p) => {
      const absX = el.x + p.x;
      const absY = el.y + p.y;
      return {
        x:
          axis === 'horizontal'
            ? mirrorBox.x + mirrorBox.width - (absX - mirrorBox.x)
            : absX,
        y:
          axis === 'vertical'
            ? mirrorBox.y + mirrorBox.height - (absY - mirrorBox.y)
            : absY,
        pressure: p.pressure,
      };
    });
    const origin = flipped[0];
    return {
      ...el,
      x: origin.x,
      y: origin.y,
      angle: el.angle ? -el.angle : 0,
      points: flipped.map((p) => ({
        x: p.x - origin.x,
        y: p.y - origin.y,
        pressure: p.pressure,
      })),
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  }

  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
    const flipped = el.bezierNodes.map((n) => {
      const absX = el.x + n.x;
      const absY = el.y + n.y;
      return {
        x:
          axis === 'horizontal'
            ? mirrorBox.x + mirrorBox.width - (absX - mirrorBox.x)
            : absX,
        y:
          axis === 'vertical'
            ? mirrorBox.y + mirrorBox.height - (absY - mirrorBox.y)
            : absY,
        inX: axis === 'horizontal' ? -n.inX : n.inX,
        inY: axis === 'vertical' ? -n.inY : n.inY,
        outX: axis === 'horizontal' ? -n.outX : n.outX,
        outY: axis === 'vertical' ? -n.outY : n.outY,
      };
    });
    const origin = flipped[0];
    return {
      ...el,
      x: origin.x,
      y: origin.y,
      angle: el.angle ? -el.angle : 0,
      bezierNodes: flipped.map((n) => ({
        ...n,
        x: n.x - origin.x,
        y: n.y - origin.y,
      })),
      version: el.version + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
    };
  }

  return {
    ...el,
    x: nextX,
    y: nextY,
    angle: el.angle ? -el.angle : 0,
    tailPoint: el.tailPoint
      ? {
          x: axis === 'horizontal' ? bounds.width - el.tailPoint.x : el.tailPoint.x,
          y: axis === 'vertical' ? bounds.height - el.tailPoint.y : el.tailPoint.y,
        }
      : el.tailPoint,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 1e9),
  };
}
