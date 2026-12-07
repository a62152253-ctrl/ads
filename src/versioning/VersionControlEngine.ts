import type { BaseElement } from '../canvas/core/types';
import { deepCloneElement } from '../canvas/elements/BaseElement';
import { diffElementKeys } from '../core/commands/UnifiedCommandEngine';

export interface ScenePatchDelta {
  upserts: BaseElement[];
  removedIds: string[];
  orderedIds: string[];
}

export interface CanvasCommit {
  id: string;
  message: string;
  author: string;
  source: 'user' | 'ai' | 'copilot' | 'merge' | 'checkpoint';
  branch: string;
  timestamp: number;
  parentCommitIds: string[];
  checkpointElements?: BaseElement[];
  deltaPatch?: ScenePatchDelta;
  elementCount: number;
  tags: string[];
}

export interface CanvasBranch {
  name: string;
  headCommitId: string | null;
  isAiBranch: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VisualDiffItem {
  elementId: string;
  kind: 'added' | 'removed' | 'modified';
  label: string;
  changedFields: string[];
  before: BaseElement | null;
  after: BaseElement | null;
}

export interface VisualDiffReport {
  fromCommitId: string | null;
  toCommitId: string;
  items: VisualDiffItem[];
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
}

export interface MergeConflict {
  elementId: string;
  label: string;
  reason: 'same_property_edited' | 'modified_vs_deleted';
  conflictingFields: string[];
  baseElement: BaseElement | null;
  oursElement: BaseElement | null;
  theirsElement: BaseElement | null;
}

export interface ThreeWayMergeResult {
  merged: boolean;
  fastForward: boolean;
  lcaCommitId: string | null;
  mergeCommit?: CanvasCommit;
  mergedElements: BaseElement[];
  conflicts: MergeConflict[];
}

const VCS_CHECKPOINT_EVERY = 10;

function activeMap(elements: BaseElement[]): Map<string, BaseElement> {
  const m = new Map<string, BaseElement>();
  for (const el of elements) {
    if (!el.isDeleted) m.set(el.id, deepCloneElement(el));
  }
  return m;
}

function getLabel(el: BaseElement | null): string {
  if (!el) return '(usunięty)';
  return (el.text || el.name || el.type || el.id).slice(0, 48);
}

function buildSceneDelta(
  prevElements: BaseElement[],
  nextElements: BaseElement[],
): ScenePatchDelta {
  const prevMap = new Map<string, BaseElement>(
    prevElements.map((e) => [e.id, e]),
  );
  const nextIds = new Set<string>();
  const upserts: BaseElement[] = [];

  for (const el of nextElements) {
    nextIds.add(el.id);
    const prev = prevMap.get(el.id);
    if (!prev || diffElementKeys(prev, el).length > 0 || Boolean(prev.isDeleted) !== Boolean(el.isDeleted)) {
      upserts.push(deepCloneElement(el));
    }
  }

  const removedIds: string[] = [];
  for (const prev of prevElements) {
    if (!nextIds.has(prev.id)) removedIds.push(prev.id);
  }

  return {
    upserts,
    removedIds,
    orderedIds: nextElements.map((e) => e.id),
  };
}

function applyDelta(baseElements: BaseElement[], delta: ScenePatchDelta): BaseElement[] {
  const map = new Map<string, BaseElement>(
    baseElements.map((e) => [e.id, deepCloneElement(e)]),
  );
  for (const remId of delta.removedIds) {
    map.delete(remId);
  }
  for (const up of delta.upserts) {
    map.set(up.id, deepCloneElement(up));
  }
  return delta.orderedIds
    .map((id) => map.get(id))
    .filter((el): el is BaseElement => Boolean(el));
}

export class VersionControlEngine {
  private commits = new Map<string, CanvasCommit>();
  private branches = new Map<string, CanvasBranch>();
  private currentBranch = 'main';
  private commitCounter = 0;

  constructor(initialElements?: BaseElement[], author = 'System') {
    const now = Date.now();
    this.branches.set('main', {
      name: 'main',
      headCommitId: null,
      isAiBranch: false,
      createdAt: now,
      updatedAt: now,
    });
    if (initialElements) {
      this.commit({
        message: 'Initial commit',
        author,
        source: 'checkpoint',
        elements: initialElements,
      });
    }
  }

  getCurrentBranch(): string {
    return this.currentBranch;
  }

  getHeadCommitId(branchName = this.currentBranch): string | null {
    return this.branches.get(branchName)?.headCommitId ?? null;
  }

  getBranch(name: string): CanvasBranch | undefined {
    return this.branches.get(name);
  }

  listBranches(): CanvasBranch[] {
    return Array.from(this.branches.values());
  }

  getCommit(id: string): CanvasCommit | undefined {
    return this.commits.get(id);
  }

  listCommits(branchName?: string): CanvasCommit[] {
    const all = Array.from(this.commits.values());
    const filtered = branchName ? all.filter((c) => c.branch === branchName) : all;
    return filtered.sort((a, b) => b.timestamp - a.timestamp);
  }

  private getDepthFromRoot(commitId: string | null): number {
    let depth = 0;
    let cur = commitId ? this.commits.get(commitId) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.checkpointElements) break;
      depth += 1;
      cur = cur.parentCommitIds[0] ? this.commits.get(cur.parentCommitIds[0]) : undefined;
    }
    return depth;
  }

  materializeCommit(commitId: string | null): BaseElement[] {
    if (!commitId) return [];
    const chain: CanvasCommit[] = [];
    let cur = this.commits.get(commitId);
    const visited = new Set<string>();

    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      chain.push(cur);
      if (cur.checkpointElements) break;
      cur = cur.parentCommitIds[0] ? this.commits.get(cur.parentCommitIds[0]) : undefined;
    }

    chain.reverse();
    let working: BaseElement[] = [];
    for (const c of chain) {
      if (c.checkpointElements) {
        working = c.checkpointElements.map((e) => deepCloneElement(e));
      } else if (c.deltaPatch) {
        working = applyDelta(working, c.deltaPatch);
      }
    }
    return working;
  }

  commit(input: {
    message: string;
    author: string;
    elements: BaseElement[];
    source?: CanvasCommit['source'];
    branch?: string;
    parentCommitIds?: string[];
  }): CanvasCommit {
    const targetBranchName = input.branch ?? this.currentBranch;
    let branch = this.branches.get(targetBranchName);
    const now = Date.now();
    if (!branch) {
      branch = {
        name: targetBranchName,
        headCommitId: null,
        isAiBranch: targetBranchName.startsWith('ai/'),
        createdAt: now,
        updatedAt: now,
      };
      this.branches.set(targetBranchName, branch);
    }

    const parents =
      input.parentCommitIds ?? (branch.headCommitId ? [branch.headCommitId] : []);
    const depthSinceCheckpoint = this.getDepthFromRoot(parents[0] ?? null);
    const shouldStoreCheckpoint =
      parents.length === 0 || depthSinceCheckpoint >= VCS_CHECKPOINT_EVERY;

    const cloned = input.elements.map((e) => deepCloneElement(e));
    const prevElements = parents[0] ? this.materializeCommit(parents[0]) : [];

    this.commitCounter += 1;
    const id = `c_${now.toString(36)}_${this.commitCounter}`;

    const commitObj: CanvasCommit = {
      id,
      message: input.message.trim() || 'Canvas update',
      author: input.author || 'User',
      source: input.source ?? 'user',
      branch: targetBranchName,
      timestamp: now + this.commitCounter,
      parentCommitIds: parents,
      checkpointElements: shouldStoreCheckpoint ? cloned : undefined,
      deltaPatch: shouldStoreCheckpoint ? undefined : buildSceneDelta(prevElements, cloned),
      elementCount: cloned.filter((e) => !e.isDeleted).length,
      tags: [],
    };

    this.commits.set(id, commitObj);
    branch.headCommitId = id;
    branch.updatedAt = commitObj.timestamp;
    return commitObj;
  }

  createBranch(name: string, options?: { fromCommitId?: string | null; isAiBranch?: boolean }): CanvasBranch {
    if (this.branches.has(name)) {
      throw new Error(`Gałąź "${name}" już istnieje.`);
    }
    const baseHead =
      options?.fromCommitId !== undefined
        ? options.fromCommitId
        : this.getHeadCommitId(this.currentBranch);
    const now = Date.now();
    const branch: CanvasBranch = {
      name,
      headCommitId: baseHead,
      isAiBranch: options?.isAiBranch ?? name.startsWith('ai/'),
      createdAt: now,
      updatedAt: now,
    };
    this.branches.set(name, branch);
    return branch;
  }

  checkout(branchName: string): { branch: CanvasBranch; elements: BaseElement[] } {
    const branch = this.branches.get(branchName);
    if (!branch) {
      throw new Error(`Nie znaleziono gałęzi "${branchName}".`);
    }
    this.currentBranch = branchName;
    return {
      branch,
      elements: this.materializeCommit(branch.headCommitId),
    };
  }

  tagCommit(commitId: string, tag: string): boolean {
    const c = this.commits.get(commitId);
    if (!c) return false;
    const clean = tag.trim();
    if (clean && !c.tags.includes(clean)) {
      c.tags.push(clean);
    }
    return true;
  }

  createAiExperimentBranch(options: {
    prefix?: string;
    message: string;
    elements: BaseElement[];
    author?: string;
  }): { branch: CanvasBranch; commit: CanvasCommit } {
    const slug = `${options.prefix ?? 'ai/proposal'}-${Date.now().toString(36)}`;
    const branch = this.createBranch(slug, { isAiBranch: true });
    const commit = this.commit({
      message: options.message,
      author: options.author ?? 'AI Agent',
      source: 'ai',
      branch: branch.name,
      elements: options.elements,
    });
    return { branch, commit };
  }

  computeVisualDiff(fromCommitId: string | null, toCommitId: string): VisualDiffReport {
    const beforeMap = activeMap(this.materializeCommit(fromCommitId));
    const afterMap = activeMap(this.materializeCommit(toCommitId));
    const items: VisualDiffItem[] = [];
    const allIds = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()]));

    for (const id of allIds) {
      const b = beforeMap.get(id) ?? null;
      const a = afterMap.get(id) ?? null;
      if (!b && a) {
        items.push({
          elementId: id,
          kind: 'added',
          label: getLabel(a),
          changedFields: ['*added'],
          before: null,
          after: a,
        });
      } else if (b && !a) {
        items.push({
          elementId: id,
          kind: 'removed',
          label: getLabel(b),
          changedFields: ['*removed'],
          before: b,
          after: null,
        });
      } else if (b && a) {
        const changedFields = diffElementKeys(b, a);
        if (changedFields.length > 0) {
          items.push({
            elementId: id,
            kind: 'modified',
            label: getLabel(a),
            changedFields,
            before: b,
            after: a,
          });
        }
      }
    }

    return {
      fromCommitId,
      toCommitId,
      items,
      addedCount: items.filter((i) => i.kind === 'added').length,
      removedCount: items.filter((i) => i.kind === 'removed').length,
      modifiedCount: items.filter((i) => i.kind === 'modified').length,
    };
  }

  findLowestCommonAncestor(commitA: string | null, commitB: string | null): string | null {
    if (!commitA || !commitB) return null;
    const collectAncestors = (startId: string): Map<string, number> => {
      const dist = new Map<string, number>([[startId, 0]]);
      const q: string[] = [startId];
      while (q.length > 0) {
        const id = q.shift()!;
        const c = this.commits.get(id);
        if (!c) continue;
        const d = dist.get(id)!;
        for (const p of c.parentCommitIds) {
          if (!dist.has(p)) {
            dist.set(p, d + 1);
            q.push(p);
          }
        }
      }
      return dist;
    };

    const ancA = collectAncestors(commitA);
    const ancB = collectAncestors(commitB);
    let bestId: string | null = null;
    let bestScore = Infinity;

    for (const [id, dA] of ancA) {
      const dB = ancB.get(id);
      if (dB !== undefined && dA + dB < bestScore) {
        bestScore = dA + dB;
        bestId = id;
      }
    }
    return bestId;
  }

  mergeBranch(
    sourceBranchName: string,
    targetBranchName = this.currentBranch,
    author = 'User',
  ): ThreeWayMergeResult {
    const target = this.branches.get(targetBranchName);
    const source = this.branches.get(sourceBranchName);
    if (!target || !source || !source.headCommitId) {
      throw new Error(`Nieprawidłowa gałąź do scalenia: "${sourceBranchName}" -> "${targetBranchName}".`);
    }

    const oursId = target.headCommitId;
    const theirsId = source.headCommitId;
    if (!oursId) {
      target.headCommitId = theirsId;
      const mergedEls = this.materializeCommit(theirsId);
      return {
        merged: true,
        fastForward: true,
        lcaCommitId: null,
        mergedElements: mergedEls,
        conflicts: [],
      };
    }

    const lcaId = this.findLowestCommonAncestor(oursId, theirsId);
    if (lcaId === oursId) {
      target.headCommitId = theirsId;
      target.updatedAt = Date.now();
      return {
        merged: true,
        fastForward: true,
        lcaCommitId: lcaId,
        mergedElements: this.materializeCommit(theirsId),
        conflicts: [],
      };
    }

    const baseList = this.materializeCommit(lcaId);
    const oursList = this.materializeCommit(oursId);
    const theirsList = this.materializeCommit(theirsId);

    const baseMap = activeMap(baseList);
    const oursMap = activeMap(oursList);
    const theirsMap = activeMap(theirsList);

    const orderedIds = Array.from(
      new Set([...oursList.map((e) => e.id), ...theirsList.map((e) => e.id)]),
    );

    const mergedElements: BaseElement[] = [];
    const conflicts: MergeConflict[] = [];

    for (const id of orderedIds) {
      const base = baseMap.get(id) ?? null;
      const ours = oursMap.get(id) ?? null;
      const theirs = theirsMap.get(id) ?? null;

      if (!base && ours && !theirs) {
        mergedElements.push(deepCloneElement(ours));
        continue;
      }
      if (!base && !ours && theirs) {
        mergedElements.push(deepCloneElement(theirs));
        continue;
      }

      const oursChanged = base ? (ours ? diffElementKeys(base, ours) : ['*deleted']) : [];
      const theirsChanged = base ? (theirs ? diffElementKeys(base, theirs) : ['*deleted']) : [];

      if (oursChanged.length === 0 && theirsChanged.length === 0) {
        if (ours) mergedElements.push(deepCloneElement(ours));
        continue;
      }

      if (oursChanged.length > 0 && theirsChanged.length === 0) {
        if (ours) mergedElements.push(deepCloneElement(ours));
        continue;
      }

      if (oursChanged.length === 0 && theirsChanged.length > 0) {
        if (theirs) mergedElements.push(deepCloneElement(theirs));
        continue;
      }

      // Both changed
      if (!ours || !theirs) {
        conflicts.push({
          elementId: id,
          label: getLabel(ours ?? theirs ?? base),
          reason: 'modified_vs_deleted',
          conflictingFields: ['isDeleted'],
          baseElement: base,
          oursElement: ours,
          theirsElement: theirs,
        });
        if (ours) mergedElements.push(deepCloneElement(ours));
        continue;
      }

      const overlapping = oursChanged.filter((f) => theirsChanged.includes(f));
      if (overlapping.length === 0) {
        // Property-level automatic clean merge!
        const mergedEl = deepCloneElement(ours) as BaseElement & Record<string, unknown>;
        const theirsRec = theirs as unknown as Record<string, unknown>;
        for (const f of theirsChanged) {
          mergedEl[f] = structuredCloneVal(theirsRec[f]);
        }
        mergedEl.version = Math.max(ours.version, theirs.version) + 1;
        mergedEl.versionNonce = Math.floor(Math.random() * 1_000_000_000);
        mergedElements.push(mergedEl);
        continue;
      }

      conflicts.push({
        elementId: id,
        label: getLabel(ours),
        reason: 'same_property_edited',
        conflictingFields: overlapping,
        baseElement: base,
        oursElement: ours,
        theirsElement: theirs,
      });
      mergedElements.push(deepCloneElement(ours));
    }

    if (conflicts.length > 0) {
      return {
        merged: false,
        fastForward: false,
        lcaCommitId: lcaId,
        mergedElements,
        conflicts,
      };
    }

    const mergeCommit = this.commit({
      message: `Merge branch "${sourceBranchName}" into "${targetBranchName}"`,
      author,
      source: 'merge',
      branch: targetBranchName,
      parentCommitIds: [oursId, theirsId],
      elements: mergedElements,
    });

    return {
      merged: true,
      fastForward: false,
      lcaCommitId: lcaId,
      mergeCommit,
      mergedElements,
      conflicts: [],
    };
  }

  resolveConflictsAndCompleteMerge(options: {
    sourceBranchName: string;
    targetBranchName?: string;
    baseMergedElements: BaseElement[];
    conflicts: MergeConflict[];
    resolutions: Record<string, 'ours' | 'theirs' | 'delete'>;
    author?: string;
  }): ThreeWayMergeResult {
    const targetBranchName = options.targetBranchName ?? this.currentBranch;
    const target = this.branches.get(targetBranchName);
    const source = this.branches.get(options.sourceBranchName);
    if (!target || !source || !target.headCommitId || !source.headCommitId) {
      throw new Error('Brak gałęzi do zakończenia scalenia.');
    }

    const map = new Map<string, BaseElement>(
      options.baseMergedElements.map((e) => [e.id, deepCloneElement(e)]),
    );
    const order = options.baseMergedElements.map((e) => e.id);

    for (const conflict of options.conflicts) {
      const choice = options.resolutions[conflict.elementId] ?? 'ours';
      if (choice === 'delete') {
        map.delete(conflict.elementId);
      } else if (choice === 'theirs') {
        if (conflict.theirsElement) {
          if (!map.has(conflict.elementId)) order.push(conflict.elementId);
          map.set(conflict.elementId, deepCloneElement(conflict.theirsElement));
        } else {
          map.delete(conflict.elementId);
        }
      } else {
        if (conflict.oursElement) {
          if (!map.has(conflict.elementId)) order.push(conflict.elementId);
          map.set(conflict.elementId, deepCloneElement(conflict.oursElement));
        } else {
          map.delete(conflict.elementId);
        }
      }
    }

    const finalEls = order
      .map((id) => map.get(id))
      .filter((el): el is BaseElement => Boolean(el));

    const mergeCommit = this.commit({
      message: `Merge "${options.sourceBranchName}" into "${targetBranchName}" (resolved ${options.conflicts.length} conflicts)`,
      author: options.author ?? 'User',
      source: 'merge',
      branch: targetBranchName,
      parentCommitIds: [target.headCommitId, source.headCommitId],
      elements: finalEls,
    });

    return {
      merged: true,
      fastForward: false,
      lcaCommitId: this.findLowestCommonAncestor(target.headCommitId, source.headCommitId),
      mergeCommit,
      mergedElements: finalEls,
      conflicts: [],
    };
  }

  cherryPick(commitId: string, targetBranchName = this.currentBranch, author = 'User'): {
    commit: CanvasCommit;
    elements: BaseElement[];
  } {
    const picked = this.commits.get(commitId);
    if (!picked) throw new Error(`Nie znaleziono commita ${commitId}`);

    const parentId = picked.parentCommitIds[0] ?? null;
    const diff = this.computeVisualDiff(parentId, picked.id);
    const targetBranch = this.branches.get(targetBranchName);
    const currentEls = this.materializeCommit(targetBranch?.headCommitId ?? null);
    const map = new Map<string, BaseElement>(currentEls.map((e) => [e.id, deepCloneElement(e)]));
    const order = currentEls.map((e) => e.id);

    for (const item of diff.items) {
      if ((item.kind === 'added' || item.kind === 'modified') && item.after) {
        if (!map.has(item.elementId)) order.push(item.elementId);
        map.set(item.elementId, deepCloneElement(item.after));
      } else if (item.kind === 'removed') {
        map.delete(item.elementId);
      }
    }

    const nextEls = order
      .map((id) => map.get(id))
      .filter((el): el is BaseElement => Boolean(el));

    const nextCommit = this.commit({
      message: `Cherry-pick: ${picked.message}`,
      author,
      branch: targetBranchName,
      source: 'user',
      elements: nextEls,
    });

    return { commit: nextCommit, elements: nextEls };
  }

  restoreSingleElementFromCommit(
    commitId: string,
    elementId: string,
    currentElements: BaseElement[],
  ): { restored: boolean; nextElements: BaseElement[] } {
    const pastElements = this.materializeCommit(commitId);
    const pastEl = pastElements.find((e) => e.id === elementId && !e.isDeleted);
    if (!pastEl) return { restored: false, nextElements: currentElements };

    const exists = currentElements.some((e) => e.id === elementId);
    const nextElements = exists
      ? currentElements.map((e) => (e.id === elementId ? deepCloneElement(pastEl) : e))
      : [...currentElements, deepCloneElement(pastEl)];

    return { restored: true, nextElements };
  }
}

function structuredCloneVal<T>(v: T): T {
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
