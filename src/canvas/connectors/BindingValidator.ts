import type { BaseElement } from '../core/types';

export function validateAndRepairBindings(
  elements: BaseElement[],
): BaseElement[] {
  const activeIds = new Set(
    elements.filter((el) => !el.isDeleted).map((el) => el.id),
  );
  const arrowRefs = new Map<string, Set<string>>();

  for (const el of elements) {
    if (el.isDeleted) continue;
    if (el.startBinding && activeIds.has(el.startBinding.elementId)) {
      let set = arrowRefs.get(el.startBinding.elementId);
      if (!set) {
        set = new Set();
        arrowRefs.set(el.startBinding.elementId, set);
      }
      set.add(el.id);
    }
    if (el.endBinding && activeIds.has(el.endBinding.elementId)) {
      let set = arrowRefs.get(el.endBinding.elementId);
      if (!set) {
        set = new Set();
        arrowRefs.set(el.endBinding.elementId, set);
      }
      set.add(el.id);
    }
  }

  return elements.map((el) => {
    const startBinding =
      el.startBinding && activeIds.has(el.startBinding.elementId)
        ? el.startBinding
        : null;
    const endBinding =
      el.endBinding && activeIds.has(el.endBinding.elementId)
        ? el.endBinding
        : null;
    const containerId =
      el.containerId && activeIds.has(el.containerId) ? el.containerId : null;
    const frameId =
      el.frameId && activeIds.has(el.frameId) ? el.frameId : null;

    const boundSet = arrowRefs.get(el.id);
    const boundElements = el.boundElements.filter((b) => activeIds.has(b.id));
    if (boundSet) {
      for (const arrowId of boundSet) {
        if (!boundElements.some((b) => b.id === arrowId)) {
          boundElements.push({ id: arrowId, type: 'arrow' });
        }
      }
    }

    return {
      ...el,
      startBinding,
      endBinding,
      containerId,
      frameId,
      boundElements,
    };
  });
}

export function auditAndRepairConnectorHealth(elements: BaseElement[]): {
  elements: BaseElement[];
  repairedCount: number;
  danglingIds: string[];
} {
  const activeIds = new Set(
    elements.filter((el) => !el.isDeleted).map((el) => el.id),
  );
  let repairedCount = 0;
  const danglingIds: string[] = [];

  for (const el of elements) {
    if (el.isDeleted) continue;
    if (el.startBinding && !activeIds.has(el.startBinding.elementId)) {
      repairedCount++;
    }
    if (el.endBinding && !activeIds.has(el.endBinding.elementId)) {
      repairedCount++;
    }
    if (el.type === 'arrow' && (!el.startBinding || !el.endBinding)) {
      danglingIds.push(el.id);
    }
  }

  return {
    elements: validateAndRepairBindings(elements),
    repairedCount,
    danglingIds,
  };
}
