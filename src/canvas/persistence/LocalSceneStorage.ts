import type { BaseElement, SceneData } from '../core/types';

const DB_NAME = 'excalicanvas_local_db';
const DB_VERSION = 2;
const STORE_NAME = 'scenes';
const WAL_STORE_NAME = 'wal_journal';
const FALLBACK_PREFIX = 'excalicanvas_scene_';
const WAL_PREFIX = 'excalicanvas_wal_';

export interface StorageSaveResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'memory';
  savedAt: number;
  errorCode?: 'quota_exceeded' | 'unavailable' | 'unknown';
  errorMessage?: string;
}

export interface WalJournalEntry {
  seq: number;
  key: string;
  timestamp: number;
  kind: 'snapshot_patch' | 'replace';
  upserts?: BaseElement[];
  removedIds?: string[];
  elements?: BaseElement[];
  canvasTitle?: string;
}

export interface RecoveryDraftSummary {
  key: string;
  updatedAt: number;
  elementCount: number;
  hasUnflushedWal: boolean;
  walCount: number;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    Boolean(e.message && /quota|storage.*full/i.test(e.message))
  );
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB niedostępne'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(WAL_STORE_NAME)) {
        db.createObjectStore(WAL_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class LocalSceneStorage {
  private memoryScenes = new Map<string, { scene: SceneData; savedAt: number }>();
  private memoryWal = new Map<string, WalJournalEntry[]>();
  private walSeq = 0;

  async save(key: string, scene: SceneData): Promise<StorageSaveResult> {
    const savedAt = Date.now();
    const record = { scene, savedAt };
    this.memoryScenes.set(key, record);

    let idbError: unknown = null;
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(record, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        await this.clearWalEntries(key);
        return { ok: true, backend: 'indexeddb', savedAt };
      } catch (err) {
        idbError = err;
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify(record));
        this.clearLocalStorageWal(key);
        return { ok: true, backend: 'localstorage', savedAt };
      } catch (lsErr) {
        const err = lsErr ?? idbError;
        const quota = isQuotaError(err) || isQuotaError(idbError);
        return {
          ok: false,
          backend: 'memory',
          savedAt,
          errorCode: quota ? 'quota_exceeded' : 'unknown',
          errorMessage: quota
            ? 'Przekroczono limit pamięci lokalnej przeglądarki (QuotaExceededError). Zapisz projekt na dysku lub w chmurze, aby nie utracić zmian.'
            : err instanceof Error
              ? err.message
              : 'Nie udało się zapisać sceny w pamięci lokalnej.',
        };
      }
    }

    return {
      ok: idbError === null ? true : false,
      backend: 'memory',
      savedAt,
      errorCode: idbError ? (isQuotaError(idbError) ? 'quota_exceeded' : 'unavailable') : undefined,
      errorMessage:
        idbError instanceof Error
          ? idbError.message
          : undefined,
    };
  }

  async load(key: string): Promise<SceneData | null> {
    const rec = await this.loadRecordWithTimestamp(key);
    return rec ? rec.scene : null;
  }

  private async loadRecordWithTimestamp(
    key: string,
  ): Promise<{ scene: SceneData; savedAt: number } | null> {
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        const result = await new Promise<unknown>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(key);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error);
        });
        if (result && typeof result === 'object') {
          if ('scene' in result) {
            return result as { scene: SceneData; savedAt: number };
          }
          return { scene: result as SceneData, savedAt: 0 };
        }
      } catch {
        // Fall through to localStorage
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(FALLBACK_PREFIX + key);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && 'scene' in parsed) {
            return parsed as { scene: SceneData; savedAt: number };
          }
          return { scene: parsed as SceneData, savedAt: 0 };
        }
      } catch {
        // ignore corrupt JSON fallback, check memory buffer
      }
    }

    return this.memoryScenes.get(key) ?? null;
  }

  async appendWalEntry(
    key: string,
    entry: Omit<WalJournalEntry, 'seq' | 'key' | 'timestamp'>,
  ): Promise<StorageSaveResult> {
    this.walSeq += 1;
    const fullEntry: WalJournalEntry = {
      ...entry,
      seq: this.walSeq,
      key,
      timestamp: Date.now(),
    };
    const existing = this.memoryWal.get(key) ?? [];
    existing.push(fullEntry);
    const trimmed = existing.slice(-120);
    this.memoryWal.set(key, trimmed);

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(WAL_PREFIX + key, JSON.stringify(trimmed));
      } catch (err) {
        if (isQuotaError(err)) {
          return {
            ok: false,
            backend: 'memory',
            savedAt: fullEntry.timestamp,
            errorCode: 'quota_exceeded',
            errorMessage: 'Brak miejsca w localStorage na dziennik zmian WAL.',
          };
        }
      }
    }

    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(WAL_STORE_NAME, 'readwrite');
          tx.objectStore(WAL_STORE_NAME).put(trimmed, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        return { ok: true, backend: 'indexeddb', savedAt: fullEntry.timestamp };
      } catch (err) {
        if (isQuotaError(err)) {
          return {
            ok: false,
            backend: 'memory',
            savedAt: fullEntry.timestamp,
            errorCode: 'quota_exceeded',
            errorMessage: 'Brak miejsca w IndexedDB na dziennik zmian WAL.',
          };
        }
      }
    }

    return { ok: true, backend: typeof localStorage !== 'undefined' ? 'localstorage' : 'memory', savedAt: fullEntry.timestamp };
  }

  async readWalEntries(key: string): Promise<WalJournalEntry[]> {
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        const entries = await new Promise<WalJournalEntry[] | null>((resolve, reject) => {
          const tx = db.transaction(WAL_STORE_NAME, 'readonly');
          const req = tx.objectStore(WAL_STORE_NAME).get(key);
          req.onsuccess = () => resolve((req.result as WalJournalEntry[]) ?? null);
          req.onerror = () => reject(req.error);
        });
        if (Array.isArray(entries) && entries.length > 0) return entries;
      } catch {
        // fallback to localStorage
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(WAL_PREFIX + key);
        if (raw) {
          const parsed = JSON.parse(raw) as WalJournalEntry[];
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // fallback to memory
      }
    }

    return this.memoryWal.get(key) ?? [];
  }

  private clearLocalStorageWal(key: string): void {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(WAL_PREFIX + key);
      } catch {
        // ignore
      }
    }
  }

  async clearWalEntries(key: string): Promise<void> {
    this.memoryWal.delete(key);
    this.clearLocalStorageWal(key);
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(WAL_STORE_NAME, 'readwrite');
          tx.objectStore(WAL_STORE_NAME).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // ignore
      }
    }
  }

  async recoverWithWal(key: string): Promise<{
    scene: SceneData | null;
    recoveredFromWal: boolean;
    replayedEntries: number;
  }> {
    const baseRecord = await this.loadRecordWithTimestamp(key);
    const wal = await this.readWalEntries(key);
    const baseSavedAt = baseRecord?.savedAt ?? 0;
    const newerWal = wal.filter((entry) => entry.timestamp >= baseSavedAt);

    if (newerWal.length === 0) {
      return {
        scene: baseRecord?.scene ?? null,
        recoveredFromWal: false,
        replayedEntries: 0,
      };
    }

    const workingScene: SceneData = baseRecord?.scene
      ? {
          elements: [...baseRecord.scene.elements],
          files: { ...(baseRecord.scene.files ?? {}) },
          appState: baseRecord.scene.appState ? { ...baseRecord.scene.appState } : undefined,
        }
      : { elements: [], files: {} };

    const map = new Map<string, BaseElement>(
      workingScene.elements.map((e) => [e.id, e]),
    );
    const orderedIds = workingScene.elements.map((e) => e.id);

    for (const entry of newerWal) {
      if (entry.kind === 'replace' && entry.elements) {
        map.clear();
        orderedIds.length = 0;
        for (const el of entry.elements) {
          map.set(el.id, el);
          orderedIds.push(el.id);
        }
      } else if (entry.kind === 'snapshot_patch') {
        for (const remId of entry.removedIds ?? []) {
          map.delete(remId);
        }
        for (const up of entry.upserts ?? []) {
          if (!map.has(up.id)) orderedIds.push(up.id);
          map.set(up.id, up);
        }
      }
      if (entry.canvasTitle) {
        workingScene.appState = {
          ...(workingScene.appState ?? {}),
          canvasTitle: entry.canvasTitle,
        };
      }
    }

    workingScene.elements = orderedIds
      .map((id) => map.get(id))
      .filter((e): e is BaseElement => Boolean(e));

    return {
      scene: workingScene,
      recoveredFromWal: true,
      replayedEntries: newerWal.length,
    };
  }

  async listRecoveryDrafts(): Promise<RecoveryDraftSummary[]> {
    const keys = new Set<string>([...this.memoryScenes.keys(), ...this.memoryWal.keys()]);
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith(FALLBACK_PREFIX)) keys.add(k.slice(FALLBACK_PREFIX.length));
        if (k.startsWith(WAL_PREFIX)) keys.add(k.slice(WAL_PREFIX.length));
      }
    }

    const out: RecoveryDraftSummary[] = [];
    for (const key of keys) {
      const rec = await this.loadRecordWithTimestamp(key);
      const wal = await this.readWalEntries(key);
      const savedAt = rec?.savedAt ?? 0;
      const newerWal = wal.filter((e) => e.timestamp >= savedAt);
      const recovered = await this.recoverWithWal(key);
      const elementCount = recovered.scene?.elements.filter((e) => !e.isDeleted).length ?? 0;
      out.push({
        key,
        updatedAt: Math.max(savedAt, newerWal[newerWal.length - 1]?.timestamp ?? 0),
        elementCount,
        hasUnflushedWal: newerWal.length > 0,
        walCount: newerWal.length,
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async remove(key: string): Promise<void> {
    this.memoryScenes.delete(key);
    this.memoryWal.delete(key);
    this.clearLocalStorageWal(key);
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_NAME, WAL_STORE_NAME], 'readwrite');
          tx.objectStore(STORE_NAME).delete(key);
          tx.objectStore(WAL_STORE_NAME).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // fallback below
      }
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(FALLBACK_PREFIX + key);
      } catch {
        // ignore
      }
    }
  }
}
