import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';

export function setElementsLocked(
  elements: BaseElement[],
  selectedIds: string[],
  locked: boolean,
): BaseElement[] {
  const set = new Set(selectedIds);
  return elements.map((el) =>
    set.has(el.id) ? bumpElementVersion({ ...el, locked }) : el,
  );
}

export function toggleElementsLock(
  elements: BaseElement[],
  selectedIds: string[],
): BaseElement[] {
  const set = new Set(selectedIds);
  const anyUnlocked = elements.some((el) => set.has(el.id) && !el.locked);
  return setElementsLocked(elements, selectedIds, anyUnlocked);
}
