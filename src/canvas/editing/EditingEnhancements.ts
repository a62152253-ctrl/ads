import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';
import { syncBoundArrows } from '../connectors/ArrowBinding';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';
import { DESIGN_THEMES, applyDesignThemeToElements } from '../smart/coreRegistry';

export interface SmartDuplicateStepMemory {
  lastDx: number;
  lastDy: number;
  sourceIds: string[];
  createdAt: number;
}

/**
 * Repeats the previous duplication/drag delta (Illustrator-style Cmd/Ctrl+D step-and-repeat).
 */
export function executeStepAndRepeatDuplicate(
  allElements: BaseElement[],
  targetIds: string[],
  dx = 48,
  dy = 48,
): { elements: BaseElement[]; duplicatedIds: string[] } {
  const idSet = new Set(targetIds);
  const targets = allElements.filter((el) => !el.isDeleted && idSet.has(el.id));
  if (targets.length === 0) return { elements: allElements, duplicatedIds: [] };

  const { clones } = cloneElementsWithNewIds(targets, dx, dy);
  return {
    elements: [...allElements, ...clones],
    duplicatedIds: clones.map((c) => c.id),
  };
}

/**
 * Arranges selected shapes into a crisp uniform grid with equal cell spacing and optional match-width/height.
 */
export function tidyElementsIntoUniformGrid(
  allElements: BaseElement[],
  targetIds: string[],
  options: { columns?: number; gapX?: number; gapY?: number; matchCellSize?: boolean } = {},
): BaseElement[] {
  const idSet = new Set(targetIds);
  const candidates = allElements
    .filter(
      (e) =>
        !e.isDeleted &&
        idSet.has(e.id) &&
        e.type !== 'frame' &&
        e.type !== 'arrow' &&
        e.type !== 'line' &&
        !e.locked,
    )
    .map((e) => ({ el: e, box: getElementBounds(e) }))
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

  if (candidates.length < 2) return allElements;

  const cols = options.columns ?? Math.max(2, Math.ceil(Math.sqrt(candidates.length)));
  const gapX = options.gapX ?? 32;
  const gapY = options.gapY ?? 32;
  const startX = Math.min(...candidates.map((c) => c.box.x));
  const startY = Math.min(...candidates.map((c) => c.box.y));

  const maxCellW = Math.max(...candidates.map((c) => c.box.width));
  const maxCellH = Math.max(...candidates.map((c) => c.box.height));

  const nextMap = new Map<string, BaseElement>();
  const movedIds = new Set<string>();

  candidates.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = startX + col * (maxCellW + gapX);
    const cellY = startY + row * (maxCellH + gapY);

    let updated = translateElement(item.el, Math.round(cellX - item.box.x), Math.round(cellY - item.box.y));
    if (options.matchCellSize) {
      updated = bumpElementVersion({
        ...updated,
        width: maxCellW,
        height: maxCellH,
      });
    } else {
      // Center smaller items cleanly inside their grid cell
      const offsetX = Math.round((maxCellW - item.box.width) / 2);
      const offsetY = Math.round((maxCellH - item.box.height) / 2);
      updated = translateElement(updated, offsetX, offsetY);
    }
    nextMap.set(item.el.id, updated);
    movedIds.add(item.el.id);
  });

  const next = allElements.map((el) => nextMap.get(el.id) ?? el);
  return syncBoundArrows(next, movedIds);
}

/**
 * Matches width, height, or both across a selection anchored to the primary (first) selected element.
 */
export function matchSelectedElementDimensions(
  allElements: BaseElement[],
  targetIds: string[],
  mode: 'width' | 'height' | 'both' = 'both',
): BaseElement[] {
  const idSet = new Set(targetIds);
  const targets = allElements.filter(
    (e) => !e.isDeleted && idSet.has(e.id) && e.type !== 'arrow' && e.type !== 'line' && !e.locked,
  );
  if (targets.length < 2) return allElements;

  const anchor = targets[0];
  const movedIds = new Set<string>();
  const next = allElements.map((el) => {
    if (!idSet.has(el.id) || el.id === anchor.id || el.locked) return el;
    movedIds.add(el.id);
    return bumpElementVersion({
      ...el,
      width: mode === 'width' || mode === 'both' ? anchor.width : el.width,
      height: mode === 'height' || mode === 'both' ? anchor.height : el.height,
    });
  });

  return syncBoundArrows(next, movedIds);
}

/**
 * Distributes elements evenly along a circle centered around their current group bounding box.
 */
export function distributeElementsInCircle(
  allElements: BaseElement[],
  targetIds: string[],
  radiusOverride?: number,
): BaseElement[] {
  const idSet = new Set(targetIds);
  const targets = allElements.filter(
    (e) =>
      !e.isDeleted &&
      idSet.has(e.id) &&
      e.type !== 'frame' &&
      e.type !== 'arrow' &&
      e.type !== 'line' &&
      !e.locked,
  );
  if (targets.length < 3) return allElements;

  const bounds = getGroupBounds(targets);
  if (!bounds) return allElements;

  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const radius =
    radiusOverride ?? Math.max(180, (targets.length * 140) / (2 * Math.PI));

  const movedIds = new Set<string>();
  const updates = new Map<string, BaseElement>();

  targets.forEach((el, idx) => {
    const angle = (2 * Math.PI * idx) / targets.length - Math.PI / 2;
    const tx = Math.round(cx + Math.cos(angle) * radius - el.width / 2);
    const ty = Math.round(cy + Math.sin(angle) * radius - el.height / 2);
    updates.set(el.id, translateElement(el, tx - el.x, ty - el.y));
    movedIds.add(el.id);
  });

  const next = allElements.map((el) => updates.get(el.id) ?? el);
  return syncBoundArrows(next, movedIds);
}

/**
 * Cycles or applies a curated Design Theme cleanly to the specified targets (or whole active scene).
 */
export function applyOrCycleDesignTheme(
  allElements: BaseElement[],
  themeIdOrNext: string | 'cycle',
  targetIds?: string[],
): { elements: BaseElement[]; themeName: string; themeId: string } {
  if (themeIdOrNext === 'cycle') {
    const currentStroke = allElements.find((e) => !e.isDeleted && e.type !== 'frame')?.strokeColor;
    const curIdx = DESIGN_THEMES.findIndex((t) => t.stroke.toLowerCase() === currentStroke?.toLowerCase());
    const nextTheme = DESIGN_THEMES[(curIdx + 1) % DESIGN_THEMES.length] ?? DESIGN_THEMES[0];
    return {
      elements: applyDesignThemeToElements(allElements, nextTheme.id, targetIds),
      themeName: nextTheme.name,
      themeId: nextTheme.id,
    };
  }
  const chosen = DESIGN_THEMES.find((t) => t.id === themeIdOrNext) ?? DESIGN_THEMES[0];
  return {
    elements: applyDesignThemeToElements(allElements, chosen.id, targetIds),
    themeName: chosen.name,
    themeId: chosen.id,
  };
}
