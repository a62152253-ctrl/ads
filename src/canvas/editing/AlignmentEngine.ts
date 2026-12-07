import { syncBoundArrows } from '../connectors/ArrowBinding';
import type { BaseElement } from '../core/types';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';

export type AlignmentKind =
  | 'left'
  | 'centerX'
  | 'right'
  | 'top'
  | 'centerY'
  | 'bottom';

export function alignSelectedElements(
  elements: BaseElement[],
  selectedIds: string[],
  kind: AlignmentKind,
): BaseElement[] {
  const selected = elements.filter(
    (el) => selectedIds.includes(el.id) && !el.isDeleted && !el.locked,
  );
  if (selected.length < 2) return elements;

  const groupBox = getGroupBounds(selected);
  if (!groupBox) return elements;

  const movedIds = new Set<string>();
  const aligned = elements.map((el) => {
    if (!selectedIds.includes(el.id) || el.locked || el.isDeleted) return el;
    const b = getElementBounds(el);
    let dx = 0;
    let dy = 0;

    if (kind === 'left') dx = groupBox.x - b.x;
    if (kind === 'right') dx = groupBox.x + groupBox.width - (b.x + b.width);
    if (kind === 'centerX') {
      dx = groupBox.x + groupBox.width / 2 - (b.x + b.width / 2);
    }
    if (kind === 'top') dy = groupBox.y - b.y;
    if (kind === 'bottom') dy = groupBox.y + groupBox.height - (b.y + b.height);
    if (kind === 'centerY') {
      dy = groupBox.y + groupBox.height / 2 - (b.y + b.height / 2);
    }

    if (dx === 0 && dy === 0) return el;
    movedIds.add(el.id);
    return translateElement(el, dx, dy);
  });

  return syncBoundArrows(aligned, movedIds);
}
