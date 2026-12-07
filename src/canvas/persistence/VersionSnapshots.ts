import type { BaseElement } from '../core/types';

export interface SceneSnapshot {
  id: string;
  label: string;
  createdAt: number;
  elementCount: number;
  elementsJson: string;
}

export interface SnapshotDiffStats {
  added: number;
  removed: number;
  modified: number;
}

const MAX_SNAPSHOTS = 20;

export function getSnapshotsStorageKey(canvasKey: string): string {
  return `excalicanvas:snapshots:${canvasKey || 'default'}`;
}

export function loadSceneSnapshots(canvasKey: string): SceneSnapshot[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getSnapshotsStorageKey(canvasKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSceneSnapshot(
  canvasKey: string,
  elements: BaseElement[],
  label: string,
): SceneSnapshot {
  const active = elements.filter((e) => !e.isDeleted);
  const snap: SceneSnapshot = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: label.trim() || `Migawka ${new Date().toLocaleTimeString('pl-PL')}`,
    createdAt: Date.now(),
    elementCount: active.length,
    elementsJson: JSON.stringify(elements),
  };

  if (typeof localStorage !== 'undefined') {
    const prev = loadSceneSnapshots(canvasKey);
    const next = [snap, ...prev].slice(0, MAX_SNAPSHOTS);
    try {
      localStorage.setItem(getSnapshotsStorageKey(canvasKey), JSON.stringify(next));
    } catch {
      // Ignore quota exceeded
    }
  }

  return snap;
}

export function deleteSceneSnapshot(canvasKey: string, snapshotId: string): SceneSnapshot[] {
  const next = loadSceneSnapshots(canvasKey).filter((s) => s.id !== snapshotId);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(getSnapshotsStorageKey(canvasKey), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function parseSnapshotElements(snapshot: SceneSnapshot): BaseElement[] {
  try {
    const parsed = JSON.parse(snapshot.elementsJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function computeSnapshotDiff(
  snapshotElements: BaseElement[],
  currentElements: BaseElement[],
): SnapshotDiffStats {
  const snapActive = new Map(
    snapshotElements.filter((e) => !e.isDeleted).map((e) => [e.id, e]),
  );
  const curActive = new Map(
    currentElements.filter((e) => !e.isDeleted).map((e) => [e.id, e]),
  );

  let added = 0;
  let removed = 0;
  let modified = 0;

  for (const [id, cur] of curActive.entries()) {
    const old = snapActive.get(id);
    if (!old) {
      added += 1;
    } else if (old.versionNonce !== cur.versionNonce || old.version !== cur.version) {
      modified += 1;
    }
  }

  for (const id of snapActive.keys()) {
    if (!curActive.has(id)) removed += 1;
  }

  return { added, removed, modified };
}
