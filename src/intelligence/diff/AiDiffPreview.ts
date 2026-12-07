import type { BaseElement } from '../../canvas/core/types';
import { deepCloneElement } from '../../canvas/elements/BaseElement';
import {
  diffElementKeys,
  type ConcurrentElementConflict,
} from '../../core/commands/UnifiedCommandEngine';
import { getSmartBlockPayload } from '../../canvas/smart/types';

export type DiffItemKind = 'added' | 'modified' | 'deleted';

export interface AiDiffItem {
  id: string;
  kind: DiffItemKind;
  elementType: string;
  label: string;
  changedFields: string[];
  before: BaseElement | null;
  after: BaseElement | null;
  accepted: boolean;
  lockedBlocked: boolean;
  conflict?: ConcurrentElementConflict;
}

export interface AiDiffSummary {
  items: AiDiffItem[];
  addedCount: number;
  modifiedCount: number;
  deletedCount: number;
  conflictCount: number;
  acceptedCount: number;
}

function getElementLabel(el: BaseElement | null): string {
  if (!el) return '(brak)';
  const smart = getSmartBlockPayload(el);
  return (
    String(smart?.props?.title ?? el.text ?? el.name ?? el.id).trim().slice(0, 60) ||
    el.type
  );
}

export function buildAiDiffSummary(options: {
  baseElements: BaseElement[];
  proposedElements: BaseElement[];
  conflicts?: ConcurrentElementConflict[];
  lockedBlockedIds?: string[];
}): AiDiffSummary {
  const baseMap = new Map<string, BaseElement>(
    options.baseElements.map((e) => [e.id, e]),
  );
  const propMap = new Map<string, BaseElement>(
    options.proposedElements.map((e) => [e.id, e]),
  );
  const conflictMap = new Map<string, ConcurrentElementConflict>(
    (options.conflicts ?? []).map((c) => [c.elementId, c]),
  );
  const lockedSet = new Set<string>(options.lockedBlockedIds ?? []);

  const orderedIds = Array.from(
    new Set([
      ...options.baseElements.map((e) => e.id),
      ...options.proposedElements.map((e) => e.id),
    ]),
  );

  const items: AiDiffItem[] = [];
  for (const id of orderedIds) {
    const before = baseMap.get(id) ?? null;
    const after = propMap.get(id) ?? null;
    const conflict = conflictMap.get(id);
    const lockedBlocked = lockedSet.has(id);

    const beforeActive = before && !before.isDeleted;
    const afterActive = after && !after.isDeleted;

    if (!beforeActive && afterActive && after) {
      items.push({
        id,
        kind: 'added',
        elementType: after.type,
        label: getElementLabel(after),
        changedFields: ['*new'],
        before: null,
        after: deepCloneElement(after),
        accepted: !lockedBlocked,
        lockedBlocked,
        conflict,
      });
      continue;
    }

    if (beforeActive && !afterActive && before) {
      items.push({
        id,
        kind: 'deleted',
        elementType: before.type,
        label: getElementLabel(before),
        changedFields: ['isDeleted'],
        before: deepCloneElement(before),
        after: after ? deepCloneElement(after) : null,
        accepted: !lockedBlocked && !conflict,
        lockedBlocked,
        conflict,
      });
      continue;
    }

    if (beforeActive && afterActive && before && after) {
      const changedFields = diffElementKeys(before, after);
      if (changedFields.length > 0) {
        items.push({
          id,
          kind: 'modified',
          elementType: after.type,
          label: getElementLabel(after),
          changedFields,
          before: deepCloneElement(before),
          after: deepCloneElement(after),
          accepted: !lockedBlocked && !conflict,
          lockedBlocked,
          conflict,
        });
      }
    }
  }

  return summarizeDiffItems(items);
}

export function summarizeDiffItems(items: AiDiffItem[]): AiDiffSummary {
  return {
    items,
    addedCount: items.filter((i) => i.kind === 'added').length,
    modifiedCount: items.filter((i) => i.kind === 'modified').length,
    deletedCount: items.filter((i) => i.kind === 'deleted').length,
    conflictCount: items.filter((i) => Boolean(i.conflict)).length,
    acceptedCount: items.filter((i) => i.accepted).length,
  };
}

export function toggleDiffItemAccepted(
  summary: AiDiffSummary,
  elementId: string,
  accepted?: boolean,
): AiDiffSummary {
  const next = summary.items.map((item) => {
    if (item.id !== elementId || item.lockedBlocked) return item;
    return { ...item, accepted: accepted ?? !item.accepted };
  });
  return summarizeDiffItems(next);
}

export function applyPartialDiffSelection(
  liveElements: BaseElement[],
  summary: AiDiffSummary,
): BaseElement[] {
  const map = new Map<string, BaseElement>();
  const orderedIds: string[] = [];

  for (const el of liveElements) {
    map.set(el.id, deepCloneElement(el));
    orderedIds.push(el.id);
  }

  for (const item of summary.items) {
    if (!item.accepted || item.lockedBlocked) continue;

    if (item.kind === 'added' && item.after) {
      if (!map.has(item.id)) orderedIds.push(item.id);
      map.set(item.id, deepCloneElement(item.after));
    } else if (item.kind === 'modified' && item.after) {
      if (!map.has(item.id)) orderedIds.push(item.id);
      map.set(item.id, deepCloneElement(item.after));
    } else if (item.kind === 'deleted') {
      const existing = map.get(item.id);
      if (existing) {
        map.set(item.id, { ...existing, isDeleted: true });
      }
    }
  }

  return orderedIds
    .map((id) => map.get(id))
    .filter((el): el is BaseElement => Boolean(el));
}
