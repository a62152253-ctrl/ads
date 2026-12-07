import type { BaseElement } from '../core/types';
import { bumpElementVersion, generateElementId } from '../elements/BaseElement';

export function groupElements(
  elements: BaseElement[],
  selectedIds: string[],
): BaseElement[] {
  if (selectedIds.length < 2) return elements;
  const groupId = `grp_${generateElementId()}`;
  const set = new Set(selectedIds);

  return elements.map((el) =>
    set.has(el.id)
      ? bumpElementVersion({
          ...el,
          groupIds: [...el.groupIds, groupId],
        })
      : el,
  );
}

export function ungroupElements(
  elements: BaseElement[],
  selectedIds: string[],
): BaseElement[] {
  const set = new Set(selectedIds);
  const groupsToRemove = new Set<string>();

  for (const el of elements) {
    if (set.has(el.id) && el.groupIds.length > 0) {
      groupsToRemove.add(el.groupIds[el.groupIds.length - 1]);
    }
  }

  if (groupsToRemove.size === 0) return elements;

  return elements.map((el) =>
    el.groupIds.some((gid) => groupsToRemove.has(gid))
      ? bumpElementVersion({
          ...el,
          groupIds: el.groupIds.filter((gid) => !groupsToRemove.has(gid)),
        })
      : el,
  );
}
