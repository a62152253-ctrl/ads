import { syncBoundArrows } from '../connectors/ArrowBinding';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';
import { updateSmartElementProps } from '../smart/coreRegistry';
import { getSmartBlockPayload } from '../smart/types';

/**
 * Replaces stroke or background color across all matching visible elements (useful for instant re-branding).
 */
export function batchReplaceSceneColor(
  elements: BaseElement[],
  fromColor: string,
  toColor: string,
  channel: 'stroke' | 'fill' | 'both' = 'both',
): { elements: BaseElement[]; replacedCount: number } {
  const fromNorm = fromColor.trim().toLowerCase();
  let replacedCount = 0;

  const next = elements.map((el) => {
    if (el.isDeleted || el.locked) return el;
    let changed = false;
    let strokeColor = el.strokeColor;
    let backgroundColor = el.backgroundColor;

    if ((channel === 'stroke' || channel === 'both') && el.strokeColor.toLowerCase() === fromNorm) {
      strokeColor = toColor;
      changed = true;
    }
    if ((channel === 'fill' || channel === 'both') && el.backgroundColor.toLowerCase() === fromNorm) {
      backgroundColor = toColor;
      changed = true;
    }
    if (!changed) return el;
    replacedCount++;
    return bumpElementVersion({ ...el, strokeColor, backgroundColor });
  });

  return { elements: next, replacedCount };
}

/**
 * Swaps the positions of any two selected non-locked elements while preserving bindings cleanly.
 */
export function batchSwapTwoPositions(
  elements: BaseElement[],
  idA: string,
  idB: string,
): BaseElement[] {
  const elA = elements.find((e) => !e.isDeleted && e.id === idA && !e.locked);
  const elB = elements.find((e) => !e.isDeleted && e.id === idB && !e.locked);
  if (!elA || !elB) return elements;

  const dxA = elB.x - elA.x;
  const dyA = elB.y - elA.y;
  const movedIds = new Set([elA.id, elB.id]);

  const swapped = elements.map((el) => {
    if (el.id === elA.id) return translateElement(el, dxA, dyA);
    if (el.id === elB.id) return translateElement(el, -dxA, -dyA);
    return el;
  });

  return syncBoundArrows(swapped, movedIds);
}

/**
 * Reverses direction, points, bindings, and arrowheads on selected connector arrows.
 */
export function batchReverseConnectors(
  elements: BaseElement[],
  targetIds: string[],
): BaseElement[] {
  const set = new Set(targetIds);
  const reversed = elements.map((el) => {
    if (el.isDeleted || el.locked || !set.has(el.id)) return el;
    if (el.type !== 'arrow' && el.type !== 'line') return el;
    if (!el.points || el.points.length < 2) return el;

    const absPts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y })).reverse();
    const newOrig = absPts[0];
    const relPts = absPts.map((p) => ({ x: p.x - newOrig.x, y: p.y - newOrig.y }));
    const last = absPts[absPts.length - 1];

    return bumpElementVersion({
      ...el,
      x: newOrig.x,
      y: newOrig.y,
      width: last.x - newOrig.x,
      height: last.y - newOrig.y,
      points: relPts,
      startBinding: el.endBinding ? { ...el.endBinding } : null,
      endBinding: el.startBinding ? { ...el.startBinding } : null,
      startArrowhead: el.endArrowhead ?? 'arrow',
      endArrowhead: el.startArrowhead ?? undefined,
    });
  });

  return validateAndRepairBindings(reversed);
}

/**
 * Automatically prepends ordered step indices ("1. ", "2. ", ...) sorted left-to-right or top-to-bottom.
 */
export function batchAutoNumberNodes(
  elements: BaseElement[],
  targetIds: string[],
  order: 'LR' | 'TB' = 'LR',
): BaseElement[] {
  const set = new Set(targetIds);
  const candidates = elements
    .filter(
      (e) =>
        !e.isDeleted &&
        !e.locked &&
        set.has(e.id) &&
        e.type !== 'arrow' &&
        e.type !== 'line' &&
        e.type !== 'frame',
    )
    .map((el) => ({ el, box: getElementBounds(el) }))
    .sort((a, b) =>
      order === 'LR'
        ? a.box.x - b.box.x || a.box.y - b.box.y
        : a.box.y - b.box.y || a.box.x - b.box.x,
    );

  const indexById = new Map<string, number>();
  candidates.forEach((c, idx) => indexById.set(c.el.id, idx + 1));

  return elements.map((el) => {
    const num = indexById.get(el.id);
    if (!num) return el;
    const stripNum = (s: string) => s.replace(/^\d+\.\s+/, '');
    const smart = getSmartBlockPayload(el);
    if (smart) {
      const oldTitle = String(smart.props.title ?? el.text ?? 'Krok');
      return updateSmartElementProps(el, { title: `${num}. ${stripNum(oldTitle)}` });
    }
    const clean = stripNum(el.text ?? `Krok ${num}`);
    return bumpElementVersion({ ...el, text: `${num}. ${clean}` });
  });
}

/**
 * Proportionally scales a group of elements around their shared center by a multiplier factor (e.g., 1.25x or 0.8x).
 */
export function batchScaleElementsAroundCenter(
  elements: BaseElement[],
  targetIds: string[],
  factor: number,
): BaseElement[] {
  if (factor <= 0.2 || factor >= 4 || Math.abs(factor - 1) < 0.01) return elements;
  const set = new Set(targetIds);
  const targets = elements.filter((e) => !e.isDeleted && !e.locked && set.has(e.id));
  const box = getGroupBounds(targets);
  if (!box) return elements;

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const moved = new Set<string>();

  const next = elements.map((el) => {
    if (el.isDeleted || el.locked || !set.has(el.id)) return el;
    moved.add(el.id);
    const nx = cx + (el.x - cx) * factor;
    const ny = cy + (el.y - cy) * factor;
    const nw = Math.max(24, el.width * factor);
    const nh = Math.max(20, el.height * factor);
    return bumpElementVersion({
      ...el,
      x: Math.round(nx),
      y: Math.round(ny),
      width: Math.round(nw),
      height: Math.round(nh),
      points: el.points?.map((p) => ({ x: p.x * factor, y: p.y * factor })),
    });
  });

  return syncBoundArrows(next, moved);
}

export function batchToggleDashedConnectors(
  elements: BaseElement[],
  targetIds: string[],
): BaseElement[] {
  const set = new Set(targetIds);
  return elements.map((el) => {
    if (el.isDeleted || el.locked || !set.has(el.id)) return el;
    if (el.type !== 'arrow' && el.type !== 'line' && el.type !== 'bezier') return el;
    return bumpElementVersion({
      ...el,
      strokeStyle: el.strokeStyle === 'dashed' ? 'solid' : 'dashed',
    });
  });
}

export function batchNormalizeFontSizes(
  elements: BaseElement[],
  targetIds: string[],
  fontSize = 14,
): BaseElement[] {
  const set = new Set(targetIds);
  const clamped = Math.max(10, Math.min(48, Math.round(fontSize)));
  return elements.map((el) => {
    if (el.isDeleted || el.locked || !set.has(el.id)) return el;
    return bumpElementVersion({ ...el, fontSize: clamped });
  });
}
