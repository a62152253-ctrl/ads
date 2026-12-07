import { syncBoundArrows } from '../connectors/ArrowBinding';
import type { BaseElement } from '../core/types';
import { getElementBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';

export function distributeSelectedElements(
  elements: BaseElement[],
  selectedIds: string[],
  axis: 'horizontal' | 'vertical',
): BaseElement[] {
  const selected = elements
    .filter((el) => selectedIds.includes(el.id) && !el.isDeleted && !el.locked)
    .map((el) => ({ el, box: getElementBounds(el) }));

  if (selected.length < 3) return elements;

  selected.sort((a, b) =>
    axis === 'horizontal' ? a.box.x - b.box.x : a.box.y - b.box.y,
  );

  const first = selected[0];
  const last = selected[selected.length - 1];

  const totalSpan =
    axis === 'horizontal'
      ? last.box.x + last.box.width - first.box.x
      : last.box.y + last.box.height - first.box.y;

  const occupied = selected.reduce(
    (sum, item) =>
      sum + (axis === 'horizontal' ? item.box.width : item.box.height),
    0,
  );

  const gap = (totalSpan - occupied) / (selected.length - 1);
  const deltaById = new Map<string, { dx: number; dy: number }>();

  let cursor =
    axis === 'horizontal'
      ? first.box.x + first.box.width + gap
      : first.box.y + first.box.height + gap;

  for (let i = 1; i < selected.length - 1; i++) {
    const item = selected[i];
    if (axis === 'horizontal') {
      deltaById.set(item.el.id, { dx: cursor - item.box.x, dy: 0 });
      cursor += item.box.width + gap;
    } else {
      deltaById.set(item.el.id, { dx: 0, dy: cursor - item.box.y });
      cursor += item.box.height + gap;
    }
  }

  const movedIds = new Set(deltaById.keys());
  const next = elements.map((el) => {
    const delta = deltaById.get(el.id);
    return delta ? translateElement(el, delta.dx, delta.dy) : el;
  });

  return syncBoundArrows(next, movedIds);
}
