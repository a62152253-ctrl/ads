import type { BaseElement } from '../core/types';
import { deepCloneElement } from '../elements/BaseElement';

export interface CanvasCommentThread {
  id: string;
  anchorX: number;
  anchorY: number;
  boundElementId?: string | null;
  author: string;
  resolved: boolean;
  createdAt: number;
  messages: Array<{
    id: string;
    author: string;
    body: string;
    timestamp: number;
  }>;
}

export interface SceneRevisionDiffSummary {
  addedIds: string[];
  removedIds: string[];
  modifiedIds: string[];
  unchangedCount: number;
  hasChanges: boolean;
  summaryText: string;
}

/**
 * Computes deterministic structural diff between any two scene element arrays (useful for review history & AI audit).
 */
export function computeSceneRevisionDiff(
  before: BaseElement[],
  after: BaseElement[],
): SceneRevisionDiffSummary {
  const beforeMap = new Map(before.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
  const afterMap = new Map(after.filter((e) => !e.isDeleted).map((e) => [e.id, e]));

  const addedIds: string[] = [];
  const removedIds: string[] = [];
  const modifiedIds: string[] = [];
  let unchangedCount = 0;

  for (const [id, elAfter] of afterMap.entries()) {
    const elBefore = beforeMap.get(id);
    if (!elBefore) {
      addedIds.push(id);
    } else if (
      elBefore.version !== elAfter.version ||
      elBefore.x !== elAfter.x ||
      elBefore.y !== elAfter.y ||
      elBefore.width !== elAfter.width ||
      elBefore.height !== elAfter.height ||
      elBefore.text !== elAfter.text ||
      elBefore.backgroundColor !== elAfter.backgroundColor
    ) {
      modifiedIds.push(id);
    } else {
      unchangedCount++;
    }
  }

  for (const id of beforeMap.keys()) {
    if (!afterMap.has(id)) {
      removedIds.push(id);
    }
  }

  const hasChanges = addedIds.length > 0 || removedIds.length > 0 || modifiedIds.length > 0;
  return {
    addedIds,
    removedIds,
    modifiedIds,
    unchangedCount,
    hasChanges,
    summaryText: `+${addedIds.length} dodanych, ~${modifiedIds.length} zmodyfikowanych, -${removedIds.length} usuniętych`,
  };
}

/**
 * Last-writer-wins by `version` non-destructive 2-way merge for offline/branch reconciliation.
 */
export function mergeCanvasElementSnapshots(
  localElements: BaseElement[],
  remoteElements: BaseElement[],
): BaseElement[] {
  const merged = new Map<string, BaseElement>();
  for (const el of localElements) {
    merged.set(el.id, deepCloneElement(el));
  }
  for (const remote of remoteElements) {
    const existing = merged.get(remote.id);
    if (!existing) {
      merged.set(remote.id, deepCloneElement(remote));
    } else if (remote.version > existing.version) {
      merged.set(remote.id, deepCloneElement(remote));
    }
  }
  return Array.from(merged.values());
}

export function createCommentThread(
  x: number,
  y: number,
  author: string,
  firstMessage: string,
  boundElementId?: string | null,
): CanvasCommentThread {
  const now = Date.now();
  return {
    id: `cmt_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    anchorX: Math.round(x),
    anchorY: Math.round(y),
    boundElementId: boundElementId ?? null,
    author,
    resolved: false,
    createdAt: now,
    messages: [
      {
        id: `msg_${now.toString(36)}`,
        author,
        body: firstMessage.trim(),
        timestamp: now,
      },
    ],
  };
}

export function appendReplyToThread(
  thread: CanvasCommentThread,
  author: string,
  body: string,
): CanvasCommentThread {
  const clean = body.trim();
  if (!clean) return thread;
  return {
    ...thread,
    resolved: false,
    messages: [
      ...thread.messages,
      {
        id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        author,
        body: clean,
        timestamp: Date.now(),
      },
    ],
  };
}
