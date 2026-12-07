import type { BaseElement } from '../../core/types';
import { bumpElementVersion } from '../../elements/BaseElement';
import { getElementBounds, getGroupBounds } from '../../geometry/Bounds';
import { translateElement } from '../../geometry/TransformGeometry';
import { syncBoundArrows } from '../../connectors/ArrowBinding';
import { getSmartBlockPayload } from '../../smart/types';
import { fitTextFontSizeForBox } from '../../editing/TextTypographyEngine';

export interface PolishPassReport {
  elements: BaseElement[];
  snappedColumnsCount: number;
  fittedFontCount: number;
  paddedFramesCount: number;
  normalizedGapsCount: number;
}

/**
 * Aligns elements clustered along similar X columns or Y rows (removes sub-14px hand/LLM jitter).
 */
export function snapSiblingColumnsAndRows(
  elements: BaseElement[],
  targetIds?: string[],
  jitterThreshold = 14,
): { elements: BaseElement[]; snappedCount: number } {
  const filterSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
  const nodes = elements.filter(
    (e) =>
      !e.isDeleted &&
      !e.locked &&
      e.type !== 'frame' &&
      e.type !== 'arrow' &&
      e.type !== 'line' &&
      e.type !== 'bezier' &&
      !(e.customData && typeof e.customData === 'object' && (e.customData as { chartPrimitive?: unknown }).chartPrimitive) &&
      (!filterSet || filterSet.has(e.id)),
  );
  if (nodes.length < 2) return { elements, snappedCount: 0 };

  const boxes = nodes.map((n) => ({ el: n, box: getElementBounds(n) }));

  // Cluster center-X lines
  const xClusters: Array<{ meanCx: number; items: typeof boxes }> = [];
  for (const item of boxes) {
    const cx = item.box.x + item.box.width / 2;
    const match = xClusters.find((c) => Math.abs(c.meanCx - cx) <= jitterThreshold);
    if (match) {
      match.items.push(item);
      match.meanCx =
        match.items.reduce((s, it) => s + it.box.x + it.box.width / 2, 0) / match.items.length;
    } else {
      xClusters.push({ meanCx: cx, items: [item] });
    }
  }

  // Cluster center-Y rows
  const yClusters: Array<{ meanCy: number; items: typeof boxes }> = [];
  for (const item of boxes) {
    const cy = item.box.y + item.box.height / 2;
    const match = yClusters.find((c) => Math.abs(c.meanCy - cy) <= jitterThreshold);
    if (match) {
      match.items.push(item);
      match.meanCy =
        match.items.reduce((s, it) => s + it.box.y + it.box.height / 2, 0) / match.items.length;
    } else {
      yClusters.push({ meanCy: cy, items: [item] });
    }
  }

  const deltas = new Map<string, { dx: number; dy: number }>();
  for (const c of xClusters) {
    if (c.items.length < 2) continue;
    const targetCx = Math.round(c.meanCx);
    for (const item of c.items) {
      const dx = Math.round(targetCx - (item.box.x + item.box.width / 2));
      if (Math.abs(dx) >= 1) {
        const cur = deltas.get(item.el.id) ?? { dx: 0, dy: 0 };
        deltas.set(item.el.id, { dx, dy: cur.dy });
      }
    }
  }
  for (const r of yClusters) {
    if (r.items.length < 2) continue;
    const targetCy = Math.round(r.meanCy);
    for (const item of r.items) {
      const dy = Math.round(targetCy - (item.box.y + item.box.height / 2));
      if (Math.abs(dy) >= 1) {
        const cur = deltas.get(item.el.id) ?? { dx: 0, dy: 0 };
        deltas.set(item.el.id, { dx: cur.dx, dy });
      }
    }
  }

  if (deltas.size === 0) return { elements, snappedCount: 0 };
  const movedIds = new Set(deltas.keys());
  const next = elements.map((el) => {
    const d = deltas.get(el.id);
    return d ? translateElement(el, d.dx, d.dy) : el;
  });

  return {
    elements: syncBoundArrows(next, movedIds),
    snappedCount: movedIds.size,
  };
}

/**
 * Normalizes sibling element widths inside aligned columns and ensures every text label fits comfortably without clipping.
 */
export function applyFinalVisualPolishPass(
  elements: BaseElement[],
  targetIds?: string[],
): PolishPassReport {
  const targetSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
  const snapRes = snapSiblingColumnsAndRows(elements, targetIds, 14);
  let next = snapRes.elements;
  let fittedFontCount = 0;
  let paddedFramesCount = 0;
  const resizedIds = new Set<string>();

  next = next.map((el) => {
    if (
      el.isDeleted ||
      el.locked ||
      el.type === 'frame' ||
      el.type === 'arrow' ||
      el.type === 'line' ||
      (targetSet && !targetSet.has(el.id))
    ) {
      return el;
    }
    const smart = getSmartBlockPayload(el);
    if (smart) {
      return el;
    }
    if (el.text && el.text.trim()) {
      const baseFontSize = el.fontSize ?? 16;
      const fitted = fitTextFontSizeForBox(el.text, el.width, el.height, baseFontSize, 10);
      if (fitted < baseFontSize) {
        fittedFontCount++;
        resizedIds.add(el.id);
        return bumpElementVersion({ ...el, fontSize: fitted });
      }
    }
    return el;
  });

  if (resizedIds.size > 0) {
    next = syncBoundArrows(next, resizedIds);
  }

  // Pad enclosing frames cleanly
  next = next.map((el) => {
    if (el.isDeleted || el.type !== 'frame' || el.locked || (targetSet && !targetSet.has(el.id))) {
      return el;
    }
    const kids = next.filter((c) => !c.isDeleted && c.frameId === el.id && c.type !== 'frame');
    if (kids.length === 0) return el;
    const box = getGroupBounds(kids);
    if (!box) return el;
    const padX = 32;
    const padTop = 54;
    const padBot = 32;
    const nx = Math.round(box.x - padX);
    const ny = Math.round(box.y - padTop);
    const nw = Math.round(box.width + padX * 2);
    const nh = Math.round(box.height + padTop + padBot);
    if (
      Math.abs(nx - el.x) > 4 ||
      Math.abs(ny - el.y) > 4 ||
      Math.abs(nw - el.width) > 4 ||
      Math.abs(nh - el.height) > 4
    ) {
      paddedFramesCount++;
      return bumpElementVersion({ ...el, x: nx, y: ny, width: nw, height: nh });
    }
    return el;
  });

  return {
    elements: next,
    snappedColumnsCount: snapRes.snappedCount,
    fittedFontCount,
    paddedFramesCount,
    normalizedGapsCount: snapRes.snappedCount,
  };
}
