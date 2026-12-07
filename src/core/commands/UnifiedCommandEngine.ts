import { deepCloneElement } from '../../canvas/elements/BaseElement';
import type {
  AppStateData,
  BaseElement,
  CameraState,
  CanvasCommand,
  CommandResult,
  CommandSource,
  ThemeMode,
  ToolId,
} from '../../canvas/core/types';
import { PermissionGuard, isNonUserRestrictedSource } from '../permissions/PermissionGuard';

export interface ElementWatermark {
  id: string;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  locked: boolean;
}

export interface SceneWatermark {
  capturedAt: number;
  baseRevision: number;
  baseFingerprint: string;
  baseElements: BaseElement[];
  elementMap: Map<string, ElementWatermark>;
}

export interface ConcurrentElementConflict {
  elementId: string;
  reason: 'concurrent_modified' | 'concurrent_deleted' | 'locked_element';
  baseElement: BaseElement | null;
  liveElement: BaseElement | null;
  proposedElement: BaseElement | null;
  liveChangedKeys: string[];
  proposedChangedKeys: string[];
}

export type ConflictResolutionPolicy = 'rebase_disjoint' | 'merge_disjoint' | 'strict';

export interface UnifiedCommitOptions {
  source: CommandSource;
  actorId?: string;
  label?: string;
  watermark?: SceneWatermark;
  proposedElements: BaseElement[];
  selectedIds?: string[];
  camera?: CameraState;
  theme?: ThemeMode;
  activeTool?: ToolId;
  allowLocked?: boolean;
  conflictPolicy?: ConflictResolutionPolicy;
}

export interface UnifiedCommitResult {
  success: boolean;
  committed: boolean;
  conflictDetected: boolean;
  revisionBefore: number;
  revisionAfter: number;
  mergedElements: BaseElement[];
  conflicts: ConcurrentElementConflict[];
  lockedBlockedIds: string[];
  concurrentPreservedAddedIds: string[];
  concurrentPreservedModifiedIds: string[];
  aiAddedIds: string[];
  aiModifiedIds: string[];
  aiDeletedIds: string[];
  error?: string;
  transactionId?: string;
}

export interface UnifiedAuditEntry {
  commandId: string;
  type: string;
  source: CommandSource;
  actorId: string;
  transactionId?: string;
  revisionBefore: number;
  revisionAfter: number;
  affectedIds: string[];
  success: boolean;
  error?: string;
  timestamp: number;
  durationMs: number;
}

export interface EngineHostAdapter {
  getElements: (includeDeleted?: boolean) => BaseElement[];
  getElementById: (id: string) => BaseElement | undefined;
  getSelection: () => string[];
  getRevision: () => number;
  getFingerprint: () => string;
  beginTransaction: (label?: string) => string;
  commitTransaction: () => void;
  rollbackTransaction: () => void;
  replaceAll: (elements: BaseElement[]) => void;
  setAppState: (patch: Partial<AppStateData>) => void;
  notify: () => void;
  emit: (event: string, payload?: unknown) => void;
}

const IGNORED_DIFF_KEYS = new Set<string>(['version', 'versionNonce', 'updated']);

function stableValueEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function diffElementKeys(a: BaseElement | null, b: BaseElement | null): string[] {
  if (!a || !b) {
    const src = b ?? a;
    return src ? Object.keys(src).filter((k) => !IGNORED_DIFF_KEYS.has(k)) : [];
  }
  const keys = new Set<string>([...Object.keys(a), ...Object.keys(b)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (IGNORED_DIFF_KEYS.has(key)) continue;
    const va = (a as unknown as Record<string, unknown>)[key];
    const vb = (b as unknown as Record<string, unknown>)[key];
    if (!stableValueEqual(va, vb)) {
      changed.push(key);
    }
  }
  return changed;
}

function hasWatermarkChanged(base: BaseElement, current: BaseElement): boolean {
  if (
    base.version !== current.version ||
    base.versionNonce !== current.versionNonce ||
    Boolean(base.isDeleted) !== Boolean(current.isDeleted) ||
    Boolean(base.locked) !== Boolean(current.locked)
  ) {
    return true;
  }
  return diffElementKeys(base, current).length > 0;
}

export function captureSceneWatermark(
  elements: BaseElement[],
  baseRevision: number,
  baseFingerprint: string,
): SceneWatermark {
  const cloned = elements.map((el) => deepCloneElement(el));
  const elementMap = new Map<string, ElementWatermark>();
  for (const el of cloned) {
    elementMap.set(el.id, {
      id: el.id,
      version: el.version,
      versionNonce: el.versionNonce,
      isDeleted: Boolean(el.isDeleted),
      locked: Boolean(el.locked),
    });
  }
  return {
    capturedAt: Date.now(),
    baseRevision,
    baseFingerprint,
    baseElements: cloned,
    elementMap,
  };
}

export function reconcileProposedWithLiveScene(options: {
  watermark?: SceneWatermark;
  liveElements: BaseElement[];
  proposedElements: BaseElement[];
  source: CommandSource;
  allowLocked?: boolean;
  conflictPolicy?: ConflictResolutionPolicy;
}): {
  mergedElements: BaseElement[];
  conflicts: ConcurrentElementConflict[];
  lockedBlockedIds: string[];
  concurrentPreservedAddedIds: string[];
  concurrentPreservedModifiedIds: string[];
  aiAddedIds: string[];
  aiModifiedIds: string[];
  aiDeletedIds: string[];
} {
  const {
    watermark,
    liveElements,
    proposedElements,
    source,
    allowLocked = false,
    conflictPolicy = 'rebase_disjoint',
  } = options;

  const restricted = !allowLocked && isNonUserRestrictedSource(source);
  const liveMap = new Map<string, BaseElement>(liveElements.map((e) => [e.id, e]));
  const proposedMap = new Map<string, BaseElement>(proposedElements.map((e) => [e.id, e]));
  const baseMap = new Map<string, BaseElement>(
    (watermark?.baseElements ?? liveElements).map((e) => [e.id, e]),
  );

  const conflicts: ConcurrentElementConflict[] = [];
  const lockedBlockedIds: string[] = [];
  const concurrentPreservedAddedIds: string[] = [];
  const concurrentPreservedModifiedIds: string[] = [];
  const aiAddedIds: string[] = [];
  const aiModifiedIds: string[] = [];
  const aiDeletedIds: string[] = [];

  // Preserve proposed element Z-order (e.g., layerPlacement: 'back' or Z-order ops),
  // then append any elements added concurrently in the live scene that weren't in proposed.
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  for (const el of proposedElements) {
    if (!seen.has(el.id)) {
      seen.add(el.id);
      orderedIds.push(el.id);
    }
  }
  for (const el of liveElements) {
    if (!seen.has(el.id)) {
      seen.add(el.id);
      orderedIds.push(el.id);
    }
  }

  const mergedElements: BaseElement[] = [];

  for (const id of orderedIds) {
    const base = baseMap.get(id) ?? null;
    const live = liveMap.get(id) ?? null;
    const proposed = proposedMap.get(id) ?? null;

    // Case 1: New element created concurrently in live scene (not in base, not in proposed)
    if (!base && live && !proposed) {
      concurrentPreservedAddedIds.push(id);
      mergedElements.push(deepCloneElement(live));
      continue;
    }

    // Case 2: New element added by proposal (not in base, not in live)
    if (!base && !live && proposed) {
      if (!proposed.isDeleted) {
        aiAddedIds.push(id);
      }
      mergedElements.push(deepCloneElement(proposed));
      continue;
    }

    // Case 3: Deleted concurrently in live (in base, missing from live or live.isDeleted && !base.isDeleted)
    const liveDeleted = base !== null && (!live || (Boolean(live.isDeleted) && !base.isDeleted));
    const liveChanged = Boolean(base && live && hasWatermarkChanged(base, live));
    const propDeleted =
      base !== null && (!proposed || (Boolean(proposed.isDeleted) && !base.isDeleted));
    const propChanged = Boolean(
      base && proposed && diffElementKeys(base, proposed).length > 0,
    );

    // Locked check for restricted sources trying to mutate or delete existing locked element
    if (restricted && (live?.locked || base?.locked)) {
      if (propDeleted || propChanged) {
        lockedBlockedIds.push(id);
        conflicts.push({
          elementId: id,
          reason: 'locked_element',
          baseElement: base ? deepCloneElement(base) : null,
          liveElement: live ? deepCloneElement(live) : null,
          proposedElement: proposed ? deepCloneElement(proposed) : null,
          liveChangedKeys: live && base ? diffElementKeys(base, live) : [],
          proposedChangedKeys: proposed && base ? diffElementKeys(base, proposed) : [],
        });
        if (live) mergedElements.push(deepCloneElement(live));
        continue;
      }
    }

    // Neither live nor proposal touched this element (or only watermarkless pass-through)
    if (!liveChanged && !liveDeleted && !propChanged && !propDeleted) {
      if (live) {
        mergedElements.push(deepCloneElement(live));
      } else if (proposed) {
        mergedElements.push(deepCloneElement(proposed));
      }
      continue;
    }

    // Only live changed (concurrent user edit on an element proposal did not change)
    if ((liveChanged || liveDeleted) && !propChanged && !propDeleted) {
      if (live) {
        concurrentPreservedModifiedIds.push(id);
        mergedElements.push(deepCloneElement(live));
      } else if (base && liveDeleted) {
        concurrentPreservedModifiedIds.push(id);
      }
      continue;
    }

    // Only proposal changed (live untouched since watermark)
    if (!liveChanged && !liveDeleted && (propChanged || propDeleted)) {
      if (propDeleted) {
        aiDeletedIds.push(id);
        if (proposed && proposed.isDeleted) {
          mergedElements.push(deepCloneElement(proposed));
        }
      } else if (proposed) {
        aiModifiedIds.push(id);
        mergedElements.push(deepCloneElement(proposed));
      }
      continue;
    }

    // Both live AND proposal touched the same element!
    const liveChangedKeys = live && base ? diffElementKeys(base, live) : [];
    const proposedChangedKeys = proposed && base ? diffElementKeys(base, proposed) : [];
    const overlap = proposedChangedKeys.some((k) => liveChangedKeys.includes(k));

    if (
      conflictPolicy === 'merge_disjoint' &&
      !liveDeleted &&
      !propDeleted &&
      !overlap &&
      base &&
      live &&
      proposed
    ) {
      const rebased = deepCloneElement(live) as BaseElement & Record<string, unknown>;
      const propRecord = proposed as unknown as Record<string, unknown>;
      for (const k of proposedChangedKeys) {
        rebased[k] = structuredCloneSafe(propRecord[k]);
      }
      rebased.version = Math.max(live.version, proposed.version) + 1;
      rebased.versionNonce = Math.floor(Math.random() * 1_000_000_000);
      rebased.updated = Date.now();
      aiModifiedIds.push(id);
      concurrentPreservedModifiedIds.push(id);
      mergedElements.push(rebased);
      continue;
    }

    conflicts.push({
      elementId: id,
      reason: liveDeleted ? 'concurrent_deleted' : 'concurrent_modified',
      baseElement: base ? deepCloneElement(base) : null,
      liveElement: live ? deepCloneElement(live) : null,
      proposedElement: proposed ? deepCloneElement(proposed) : null,
      liveChangedKeys,
      proposedChangedKeys,
    });
    // Safe default: never discard live work automatically on real conflict!
    if (live) {
      mergedElements.push(deepCloneElement(live));
    }
  }

  return {
    mergedElements,
    conflicts,
    lockedBlockedIds,
    concurrentPreservedAddedIds,
    concurrentPreservedModifiedIds,
    aiAddedIds,
    aiModifiedIds,
    aiDeletedIds,
  };
}

function structuredCloneSafe<T>(val: T): T {
  if (val === undefined || val === null || typeof val !== 'object') return val;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(val)) as T;
}

export class UnifiedCommandEngine {
  public readonly permissions = new PermissionGuard();
  private auditTrail: UnifiedAuditEntry[] = [];
  private readonly maxAuditEntries = 300;
  private commandSeq = 0;

  createCommand(
    cmd: CanvasCommand,
  ): Required<Pick<CanvasCommand, 'id' | 'type' | 'source' | 'actorId' | 'timestamp'>> &
    CanvasCommand {
    this.commandSeq += 1;
    return {
      ...cmd,
      id: cmd.id ?? `cmd_${Date.now()}_${this.commandSeq}`,
      source: cmd.source ?? 'user',
      actorId: cmd.actorId ?? (cmd.source ?? 'user'),
      timestamp: cmd.timestamp ?? Date.now(),
    };
  }

  validateBeforeExecute(
    cmd: CanvasCommand,
    host: Pick<EngineHostAdapter, 'getElementById' | 'getRevision'>,
  ): { ok: true } | { ok: false; result: CommandResult } {
    const rev = host.getRevision();
    if (
      typeof cmd.expectedRevision === 'number' &&
      cmd.expectedRevision !== rev
    ) {
      return {
        ok: false,
        result: {
          success: false,
          error: `Konflikt wersji sceny: oczekiwano rewizji ${cmd.expectedRevision}, aktualna to ${rev}.`,
        },
      };
    }

    const perm = this.permissions.checkCommand(cmd, (id) => host.getElementById(id));
    if (!perm.allowed) {
      return {
        ok: false,
        result: {
          success: false,
          error: perm.reason ?? 'Brak uprawnień do wykonania komendy.',
          affectedIds: perm.blockedElementIds,
        },
      };
    }

    return { ok: true };
  }

  recordAudit(entry: UnifiedAuditEntry): void {
    this.auditTrail.push(entry);
    if (this.auditTrail.length > this.maxAuditEntries) {
      this.auditTrail.shift();
    }
  }

  getAuditTrail(limit = 100): UnifiedAuditEntry[] {
    return this.auditTrail.slice(-limit);
  }

  clearAuditTrail(): void {
    this.auditTrail = [];
  }

  commitProposal(
    host: EngineHostAdapter,
    options: UnifiedCommitOptions,
  ): UnifiedCommitResult {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const revBefore = host.getRevision();
    const liveElements = host.getElements(true);

    const policy: ConflictResolutionPolicy = options.conflictPolicy ?? 'rebase_disjoint';

    if (
      policy === 'strict' &&
      options.watermark &&
      options.watermark.baseRevision !== revBefore
    ) {
      const recon = reconcileProposedWithLiveScene({
        watermark: options.watermark,
        liveElements,
        proposedElements: options.proposedElements,
        source: options.source,
        allowLocked: options.allowLocked,
        conflictPolicy: 'strict',
      });
      if (recon.conflicts.length > 0 || options.watermark.baseRevision !== revBefore) {
        host.emit('ai:transaction_conflict', {
          source: options.source,
          actorId: options.actorId,
          revisionBefore: revBefore,
          expectedRevision: options.watermark.baseRevision,
          conflicts: recon.conflicts,
        });
        return {
          success: false,
          committed: false,
          conflictDetected: true,
          revisionBefore: revBefore,
          revisionAfter: revBefore,
          mergedElements: liveElements,
          conflicts: recon.conflicts,
          lockedBlockedIds: recon.lockedBlockedIds,
          concurrentPreservedAddedIds: recon.concurrentPreservedAddedIds,
          concurrentPreservedModifiedIds: recon.concurrentPreservedModifiedIds,
          aiAddedIds: recon.aiAddedIds,
          aiModifiedIds: recon.aiModifiedIds,
          aiDeletedIds: recon.aiDeletedIds,
          error: `Wykryto równoczesną zmianę sceny (rewizja ${options.watermark.baseRevision} -> ${revBefore}). Zatwierdź lub scal zmiany w podglądzie.`,
        };
      }
    }

    const recon = reconcileProposedWithLiveScene({
      watermark: options.watermark,
      liveElements,
      proposedElements: options.proposedElements,
      source: options.source,
      allowLocked: options.allowLocked,
      conflictPolicy: policy,
    });

    const realConflicts = recon.conflicts;
    if (policy === 'strict' && realConflicts.length > 0) {
      host.emit('ai:transaction_conflict', {
        source: options.source,
        actorId: options.actorId,
        revisionBefore: revBefore,
        conflicts: realConflicts,
      });
      return {
        success: false,
        committed: false,
        conflictDetected: true,
        revisionBefore: revBefore,
        revisionAfter: revBefore,
        mergedElements: liveElements,
        conflicts: realConflicts,
        lockedBlockedIds: recon.lockedBlockedIds,
        concurrentPreservedAddedIds: recon.concurrentPreservedAddedIds,
        concurrentPreservedModifiedIds: recon.concurrentPreservedModifiedIds,
        aiAddedIds: recon.aiAddedIds,
        aiModifiedIds: recon.aiModifiedIds,
        aiDeletedIds: recon.aiDeletedIds,
        error: `Wykryto konflikty na ${realConflicts.length} elementach.`,
      };
    }

    const txId = host.beginTransaction(
      options.label ?? `Transakcja (${options.source})`,
    );
    try {
      host.replaceAll(recon.mergedElements);
      const appPatch: Partial<AppStateData> = {};
      if (options.selectedIds !== undefined) {
        const validIds = new Set(
          recon.mergedElements.filter((e) => !e.isDeleted).map((e) => e.id),
        );
        appPatch.selectedIds = options.selectedIds.filter((id) => validIds.has(id));
      }
      if (options.camera !== undefined) {
        appPatch.camera = { ...options.camera };
      }
      if (options.theme !== undefined) {
        appPatch.theme = options.theme;
      }
      if (options.activeTool !== undefined) {
        appPatch.activeTool = options.activeTool;
      }
      if (Object.keys(appPatch).length > 0) {
        host.setAppState(appPatch);
      } else {
        host.notify();
      }
      host.commitTransaction();

      const revAfter = host.getRevision();
      const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const touchedIds = [
        ...recon.aiAddedIds,
        ...recon.aiModifiedIds,
        ...recon.aiDeletedIds,
      ];
      this.recordAudit({
        commandId: `tx_${txId}`,
        type: 'UNIFIED_COMMIT_PROPOSAL',
        source: options.source,
        actorId: options.actorId ?? options.source,
        transactionId: txId,
        revisionBefore: revBefore,
        revisionAfter: revAfter,
        affectedIds: touchedIds,
        success: true,
        timestamp: Date.now(),
        durationMs: Number((t1 - t0).toFixed(3)),
      });

      host.emit('ai:transaction_committed', {
        transactionId: txId,
        source: options.source,
        actorId: options.actorId,
        revisionBefore: revBefore,
        revisionAfter: revAfter,
        conflictsCount: realConflicts.length,
        preservedConcurrentCount:
          recon.concurrentPreservedAddedIds.length +
          recon.concurrentPreservedModifiedIds.length,
      });

      return {
        success: true,
        committed: true,
        conflictDetected: realConflicts.length > 0,
        revisionBefore: revBefore,
        revisionAfter: revAfter,
        mergedElements: recon.mergedElements,
        conflicts: realConflicts,
        lockedBlockedIds: recon.lockedBlockedIds,
        concurrentPreservedAddedIds: recon.concurrentPreservedAddedIds,
        concurrentPreservedModifiedIds: recon.concurrentPreservedModifiedIds,
        aiAddedIds: recon.aiAddedIds,
        aiModifiedIds: recon.aiModifiedIds,
        aiDeletedIds: recon.aiDeletedIds,
        transactionId: txId,
      };
    } catch (err) {
      host.rollbackTransaction();
      return {
        success: false,
        committed: false,
        conflictDetected: false,
        revisionBefore: revBefore,
        revisionAfter: revBefore,
        mergedElements: liveElements,
        conflicts: [],
        lockedBlockedIds: [],
        concurrentPreservedAddedIds: [],
        concurrentPreservedModifiedIds: [],
        aiAddedIds: [],
        aiModifiedIds: [],
        aiDeletedIds: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
