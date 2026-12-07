import type { BaseElement } from '../core/types';

export class SelectionManager {
  selectSingle(id: string): string[] {
    return [id];
  }

  toggle(currentIds: string[], id: string): string[] {
    return currentIds.includes(id)
      ? currentIds.filter((item) => item !== id)
      : [...currentIds, id];
  }

  expandWithGroups(
    elements: BaseElement[],
    selectedIds: string[],
  ): string[] {
    const selectedSet = new Set(selectedIds);
    const groupIds = new Set<string>();

    for (const el of elements) {
      if (selectedSet.has(el.id)) {
        for (const gid of el.groupIds) groupIds.add(gid);
      }
    }

    if (groupIds.size === 0) return selectedIds;

    const result = new Set(selectedIds);
    for (const el of elements) {
      if (!el.isDeleted && el.groupIds.some((gid) => groupIds.has(gid))) {
        result.add(el.id);
      }
    }
    return Array.from(result);
  }

  selectAll(elements: BaseElement[]): string[] {
    return elements.filter((el) => !el.isDeleted).map((el) => el.id);
  }
}
