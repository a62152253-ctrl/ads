import type { BaseElement, BoundingBox } from '../core/types';
import { getElementBounds } from '../geometry/Bounds';

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
  label?: string;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export function computeObjectSnapping(
  movingBox: BoundingBox,
  otherElements: BaseElement[],
  threshold = 6,
): SnapResult {
  const xPoints = [
    movingBox.x,
    movingBox.x + movingBox.width / 2,
    movingBox.x + movingBox.width,
  ];
  const yPoints = [
    movingBox.y,
    movingBox.y + movingBox.height / 2,
    movingBox.y + movingBox.height,
  ];

  let bestDx = 0;
  let minAbsDx = threshold + 1;
  let bestGuideX: SnapGuide | null = null;

  let bestDy = 0;
  let minAbsDy = threshold + 1;
  let bestGuideY: SnapGuide | null = null;

  const otherBoxes = otherElements
    .filter((el) => !el.isDeleted)
    .map((el) => getElementBounds(el));

  for (const b of otherBoxes) {
    const refXs = [b.x, b.x + b.width / 2, b.x + b.width];
    const refYs = [b.y, b.y + b.height / 2, b.y + b.height];

    for (const mx of xPoints) {
      for (const rx of refXs) {
        const diff = rx - mx;
        if (Math.abs(diff) < minAbsDx) {
          minAbsDx = Math.abs(diff);
          bestDx = diff;
          bestGuideX = {
            axis: 'x',
            position: rx,
            start: Math.min(movingBox.y, b.y) - 16,
            end: Math.max(movingBox.y + movingBox.height, b.y + b.height) + 16,
          };
        }
      }
    }

    for (const my of yPoints) {
      for (const ry of refYs) {
        const diff = ry - my;
        if (Math.abs(diff) < minAbsDy) {
          minAbsDy = Math.abs(diff);
          bestDy = diff;
          bestGuideY = {
            axis: 'y',
            position: ry,
            start: Math.min(movingBox.x, b.x) - 16,
            end: Math.max(movingBox.x + movingBox.width, b.x + b.width) + 16,
          };
        }
      }
    }
  }

  // Equal-spacing horizontal & vertical gap snapping when 2+ peers exist
  if (minAbsDx > threshold && otherBoxes.length >= 2) {
    const sortedX = [...otherBoxes].sort((a, b) => a.x - b.x);
    for (let i = 0; i < sortedX.length - 1; i++) {
      const a = sortedX[i];
      const b = sortedX[i + 1];
      const gap = b.x - (a.x + a.width);
      if (gap <= 4) continue;
      const expectedX = b.x + b.width + gap;
      const diff = expectedX - movingBox.x;
      if (Math.abs(diff) <= threshold) {
        minAbsDx = Math.abs(diff);
        bestDx = diff;
        bestGuideX = {
          axis: 'x',
          position: expectedX,
          start: Math.min(movingBox.y, b.y) - 12,
          end: Math.max(movingBox.y + movingBox.height, b.y + b.height) + 12,
          label: `${Math.round(gap)}px`,
        };
        break;
      }
    }
  }

  if (minAbsDy > threshold && otherBoxes.length >= 2) {
    const sortedY = [...otherBoxes].sort((a, b) => a.y - b.y);
    for (let i = 0; i < sortedY.length - 1; i++) {
      const a = sortedY[i];
      const b = sortedY[i + 1];
      const gap = b.y - (a.y + a.height);
      if (gap <= 4) continue;
      const expectedY = b.y + b.height + gap;
      const diff = expectedY - movingBox.y;
      if (Math.abs(diff) <= threshold) {
        minAbsDy = Math.abs(diff);
        bestDy = diff;
        bestGuideY = {
          axis: 'y',
          position: expectedY,
          start: Math.min(movingBox.x, b.x) - 12,
          end: Math.max(movingBox.x + movingBox.width, b.x + b.width) + 12,
          label: `${Math.round(gap)}px`,
        };
        break;
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (minAbsDx <= threshold && bestGuideX) guides.push(bestGuideX);
  else bestDx = 0;

  if (minAbsDy <= threshold && bestGuideY) guides.push(bestGuideY);
  else bestDy = 0;

  return { dx: bestDx, dy: bestDy, guides };
}
