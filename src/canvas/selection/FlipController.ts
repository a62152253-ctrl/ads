import { syncBoundArrows } from '../connectors/ArrowBinding';
import type { BaseElement } from '../core/types';
import { getGroupBounds } from '../geometry/Bounds';
import { flipElement } from '../geometry/TransformGeometry';

export function flipSelectedElements(
  elements: BaseElement[],
  selectedIds: string[],
  axis: 'horizontal' | 'vertical',
): BaseElement[] {
  const set = new Set(selectedIds);
  const selected = elements.filter((e) => set.has(e.id) && !e.isDeleted);
  const groupBox = selected.length > 1 ? getGroupBounds(selected) ?? undefined : undefined;
  const movedIds = new Set<string>();

  const flipped = elements.map((el) => {
    if (!set.has(el.id) || el.locked) return el;
    movedIds.add(el.id);
    return flipElement(el, axis, groupBox);
  });

  return syncBoundArrows(flipped, movedIds);
}
