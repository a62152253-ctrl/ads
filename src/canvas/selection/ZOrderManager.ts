import type { BaseElement } from '../core/types';

export type ZOrderAction = 'front' | 'back' | 'forward' | 'backward';

export function reorderElements(
  elements: BaseElement[],
  selectedIds: string[],
  action: ZOrderAction,
): BaseElement[] {
  if (selectedIds.length === 0) return elements;
  const set = new Set(selectedIds);
  const next = [...elements];

  if (action === 'front') {
    const rest = next.filter((el) => !set.has(el.id));
    const picked = next.filter((el) => set.has(el.id));
    return [...rest, ...picked];
  }

  if (action === 'back') {
    const rest = next.filter((el) => !set.has(el.id));
    const picked = next.filter((el) => set.has(el.id));
    return [...picked, ...rest];
  }

  if (action === 'forward') {
    for (let i = next.length - 2; i >= 0; i--) {
      if (set.has(next[i].id) && !set.has(next[i + 1].id)) {
        [next[i], next[i + 1]] = [next[i + 1], next[i]];
      }
    }
    return next;
  }

  for (let i = 1; i < next.length; i++) {
    if (set.has(next[i].id) && !set.has(next[i - 1].id)) {
      [next[i], next[i - 1]] = [next[i - 1], next[i]];
    }
  }
  return next;
}
