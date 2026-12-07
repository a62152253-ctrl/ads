import type { BaseElement } from '../core/types';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';

let lastDuplicateTracker: {
  sourceIdsKey: string;
  dx: number;
  dy: number;
  lastAnchorX: number;
  lastAnchorY: number;
} | null = null;

export function recordTransformDelta(
  elements: BaseElement[],
  movedIds: string[],
  dx: number,
  dy: number,
): void {
  if (movedIds.length === 0 || (Math.abs(dx) < 2 && Math.abs(dy) < 2)) return;
  const picked = elements.filter((e) => !e.isDeleted && movedIds.includes(e.id));
  const box = getGroupBounds(picked);
  if (!box) return;
  lastDuplicateTracker = {
    sourceIdsKey: [...movedIds].sort().join(','),
    dx: Math.round(dx),
    dy: Math.round(dy),
    lastAnchorX: box.x,
    lastAnchorY: box.y,
  };
}

export function clearDuplicateStepMemory(): void {
  lastDuplicateTracker = null;
}

export function duplicateSelectedElements(
  elements: BaseElement[],
  selectedIds: string[],
  offsetX = 24,
  offsetY = 24,
): { nextElements: BaseElement[]; duplicatedIds: string[] } {
  const set = new Set(selectedIds);
  const picked = elements.filter((el) => set.has(el.id) && !el.isDeleted);
  if (picked.length === 0) {
    return { nextElements: elements, duplicatedIds: [] };
  }

  let effectiveDx = offsetX;
  let effectiveDy = offsetY;

  const selKey = [...selectedIds].sort().join(',');
  if (lastDuplicateTracker && lastDuplicateTracker.sourceIdsKey === selKey && offsetX === 24 && offsetY === 24) {
    effectiveDx = lastDuplicateTracker.dx;
    effectiveDy = lastDuplicateTracker.dy;
  }

  const { clones } = cloneElementsWithNewIds(picked, effectiveDx, effectiveDy);
  const cloneBox = getGroupBounds(clones);
  if (cloneBox && (offsetX !== 24 || offsetY !== 24 || lastDuplicateTracker)) {
    lastDuplicateTracker = {
      sourceIdsKey: clones.map((c) => c.id).sort().join(','),
      dx: effectiveDx,
      dy: effectiveDy,
      lastAnchorX: cloneBox.x,
      lastAnchorY: cloneBox.y,
    };
  }

  return {
    nextElements: [...elements, ...clones],
    duplicatedIds: clones.map((c) => c.id),
  };
}

export function duplicateGridPattern(
  elements: BaseElement[],
  selectedIds: string[],
  rows: number,
  cols: number,
  gapX = 28,
  gapY = 28,
): { nextElements: BaseElement[]; duplicatedIds: string[] } {
  const set = new Set(selectedIds);
  const picked = elements.filter((el) => set.has(el.id) && !el.isDeleted);
  if (picked.length === 0) return { nextElements: elements, duplicatedIds: [] };

  const box = getGroupBounds(picked);
  if (!box) return { nextElements: elements, duplicatedIds: [] };

  const safeRows = Math.max(1, Math.min(8, rows));
  const safeCols = Math.max(1, Math.min(8, cols));
  const allClones: BaseElement[] = [];

  for (let r = 0; r < safeRows; r += 1) {
    for (let c = 0; c < safeCols; c += 1) {
      if (r === 0 && c === 0) continue;
      const dx = c * (box.width + gapX);
      const dy = r * (box.height + gapY);
      const { clones } = cloneElementsWithNewIds(picked, dx, dy);
      allClones.push(...clones);
    }
  }

  return {
    nextElements: [...elements, ...allClones],
    duplicatedIds: allClones.map((c) => c.id),
  };
}
