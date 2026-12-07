import { validateAndRepairBindings } from '../connectors/BindingValidator';
import { deepCloneElement } from '../elements/BaseElement';
import type { BaseElement } from '../core/types';

export interface PropertyClock {
  ts: number;
  peerId: string;
}

export interface PropertyMutationOp {
  opId: string;
  elementId: string;
  peerId: string;
  ts: number;
  kind: 'upsert' | 'patch' | 'delete';
  fullElement?: BaseElement;
  fields?: Record<string, { value: unknown; clock: PropertyClock }>;
}

const IGNORED_META_KEYS = new Set<string>(['version', 'versionNonce', 'updated']);

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function compareClocks(a: PropertyClock | undefined, b: PropertyClock): number {
  if (!a) return -1;
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  if (a.peerId === b.peerId) return 0;
  return a.peerId < b.peerId ? -1 : 1;
}

function cloneVal<T>(v: T): T {
  if (v === null || v === undefined || typeof v !== 'object') return v;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(v);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(v)) as T;
}

/**
 * Stores Lamport LWW property clocks per element & property so concurrent edits
 * to distinct properties of the same element (e.g., color vs. text vs. x/y) merge cleanly.
 */
export class PropertyClockRegistry {
  private clocks = new Map<string, Map<string, PropertyClock>>();
  private lamportTs = 0;

  nextTs(remoteTs?: number): number {
    this.lamportTs = Math.max(this.lamportTs, remoteTs ?? 0) + 1;
    return this.lamportTs;
  }

  getClock(elementId: string, prop: string): PropertyClock | undefined {
    return this.clocks.get(elementId)?.get(prop);
  }

  setClock(elementId: string, prop: string, clock: PropertyClock): void {
    this.lamportTs = Math.max(this.lamportTs, clock.ts);
    let elClocks = this.clocks.get(elementId);
    if (!elClocks) {
      elClocks = new Map();
      this.clocks.set(elementId, elClocks);
    }
    elClocks.set(prop, clock);
  }

  seedFromElements(elements: BaseElement[], peerId: string): void {
    for (const el of elements) {
      if (this.clocks.has(el.id)) continue;
      const baseTs = el.version || 1;
      this.lamportTs = Math.max(this.lamportTs, baseTs);
      for (const key of Object.keys(el)) {
        if (IGNORED_META_KEYS.has(key)) continue;
        this.setClock(el.id, key, { ts: baseTs, peerId: 'seed' });
      }
      if (!this.getClock(el.id, 'id')) {
        this.setClock(el.id, 'id', { ts: baseTs, peerId });
      }
    }
  }

  clear(): void {
    this.clocks.clear();
    this.lamportTs = 0;
  }
}

export function diffElementsToPropertyOps(
  prevElements: BaseElement[],
  nextElements: BaseElement[],
  peerId: string,
  registry: PropertyClockRegistry,
): PropertyMutationOp[] {
  const prevMap = new Map<string, BaseElement>(prevElements.map((e) => [e.id, e]));
  const nextIds = new Set<string>();
  const ops: PropertyMutationOp[] = [];

  for (const nextEl of nextElements) {
    nextIds.add(nextEl.id);
    const prevEl = prevMap.get(nextEl.id);
    if (!prevEl) {
      const ts = registry.nextTs();
      const clock: PropertyClock = { ts, peerId };
      for (const key of Object.keys(nextEl)) {
        if (!IGNORED_META_KEYS.has(key)) {
          registry.setClock(nextEl.id, key, clock);
        }
      }
      ops.push({
        opId: `${peerId}_${ts}_${nextEl.id}`,
        elementId: nextEl.id,
        peerId,
        ts,
        kind: 'upsert',
        fullElement: deepCloneElement(nextEl),
      });
      continue;
    }

    const fields: Record<string, { value: unknown; clock: PropertyClock }> = {};
    const keys = new Set<string>([...Object.keys(prevEl), ...Object.keys(nextEl)]);
    let changedCount = 0;

    for (const key of keys) {
      if (IGNORED_META_KEYS.has(key)) continue;
      const prevVal = (prevEl as unknown as Record<string, unknown>)[key];
      const nextVal = (nextEl as unknown as Record<string, unknown>)[key];
      if (!valuesEqual(prevVal, nextVal)) {
        const ts = registry.nextTs();
        const clock: PropertyClock = { ts, peerId };
        registry.setClock(nextEl.id, key, clock);
        fields[key] = { value: cloneVal(nextVal), clock };
        changedCount += 1;
      }
    }

    if (changedCount > 0) {
      const ts = registry.nextTs();
      ops.push({
        opId: `${peerId}_${ts}_${nextEl.id}`,
        elementId: nextEl.id,
        peerId,
        ts,
        kind: nextEl.isDeleted && !prevEl.isDeleted ? 'delete' : 'patch',
        fields,
      });
    }
  }

  for (const prevEl of prevElements) {
    if (!nextIds.has(prevEl.id)) {
      const ts = registry.nextTs();
      const clock: PropertyClock = { ts, peerId };
      registry.setClock(prevEl.id, 'isDeleted', clock);
      ops.push({
        opId: `${peerId}_${ts}_${prevEl.id}_del`,
        elementId: prevEl.id,
        peerId,
        ts,
        kind: 'delete',
        fields: { isDeleted: { value: true, clock } },
      });
    }
  }

  return ops;
}

export function applyPropertyOps(
  local: BaseElement[],
  ops: PropertyMutationOp[],
  registry: PropertyClockRegistry,
): BaseElement[] {
  if (ops.length === 0) return local;
  const mergedMap = new Map<string, BaseElement>();
  const orderedIds: string[] = [];

  for (const el of local) {
    mergedMap.set(el.id, deepCloneElement(el));
    orderedIds.push(el.id);
  }

  for (const op of ops) {
    registry.nextTs(op.ts);

    if (op.kind === 'upsert' && op.fullElement) {
      const cur = mergedMap.get(op.elementId);
      if (!cur) {
        const cloned = deepCloneElement(op.fullElement);
        mergedMap.set(op.elementId, cloned);
        orderedIds.push(op.elementId);
        for (const key of Object.keys(cloned)) {
          if (!IGNORED_META_KEYS.has(key)) {
            registry.setClock(op.elementId, key, { ts: op.ts, peerId: op.peerId });
          }
        }
        continue;
      }

      const curRec = cur as unknown as Record<string, unknown>;
      const remRec = op.fullElement as unknown as Record<string, unknown>;
      const incomingClock: PropertyClock = { ts: op.ts, peerId: op.peerId };
      let mutated = false;
      for (const key of Object.keys(remRec)) {
        if (IGNORED_META_KEYS.has(key)) continue;
        const localClock = registry.getClock(op.elementId, key);
        if (compareClocks(localClock, incomingClock) < 0) {
          curRec[key] = cloneVal(remRec[key]);
          registry.setClock(op.elementId, key, incomingClock);
          mutated = true;
        }
      }
      if (mutated) {
        cur.version = Math.max(cur.version, op.fullElement.version) + 1;
        cur.updated = Date.now();
      }
      continue;
    }

    if ((op.kind === 'patch' || op.kind === 'delete') && op.fields) {
      const cur = mergedMap.get(op.elementId);
      if (!cur) continue;
      const curRec = cur as unknown as Record<string, unknown>;
      let mutated = false;
      for (const [key, entry] of Object.entries(op.fields)) {
        if (IGNORED_META_KEYS.has(key)) continue;
        const localClock = registry.getClock(op.elementId, key);
        if (compareClocks(localClock, entry.clock) < 0) {
          curRec[key] = cloneVal(entry.value);
          registry.setClock(op.elementId, key, entry.clock);
          mutated = true;
        }
      }
      if (mutated) {
        cur.version = (cur.version || 0) + 1;
        cur.versionNonce = Math.floor(Math.random() * 1_000_000_000);
        cur.updated = Date.now();
      }
    }
  }

  const merged = orderedIds
    .map((id) => mergedMap.get(id))
    .filter((el): el is BaseElement => Boolean(el));

  return validateAndRepairBindings(merged);
}

/**
 * Element-level CRDT merge using version + versionNonce tie-breaking,
 * preserving soft deletions, groupIds, and arrow bindings.
 */
export function reconcileElements(
  local: BaseElement[],
  remote: BaseElement[],
): BaseElement[] {
  const mergedMap = new Map<string, BaseElement>();
  const orderedIds: string[] = [];

  for (const el of local) {
    mergedMap.set(el.id, el);
    orderedIds.push(el.id);
  }

  for (const rem of remote) {
    const cur = mergedMap.get(rem.id);
    if (!cur) {
      mergedMap.set(rem.id, rem);
      orderedIds.push(rem.id);
      continue;
    }

    const remoteWins =
      rem.version > cur.version ||
      (rem.version === cur.version && rem.versionNonce > cur.versionNonce);

    if (remoteWins) {
      mergedMap.set(rem.id, rem);
    }
  }

  const merged = orderedIds
    .map((id) => mergedMap.get(id))
    .filter((el): el is BaseElement => Boolean(el));

  return validateAndRepairBindings(merged);
}
