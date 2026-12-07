import { bumpElementVersion, deepCloneElement } from '../elements/BaseElement';
import type { BaseElement, ElementPatch } from './types';

export interface SceneBatchContext {
  add: (element: BaseElement) => void;
  update: (id: string, patch: ElementPatch) => BaseElement | null;
  softDelete: (ids: string[]) => string[];
}

export class Scene {
  private elements: BaseElement[] = [];
  private elementMap = new Map<string, BaseElement>();
  private elementIndexMap = new Map<string, number>();
  private frameChildrenMap = new Map<string, BaseElement[]>();
  private groupMembersMap = new Map<string, BaseElement[]>();
  private activeElementsCache: BaseElement[] | null = null;
  private revision = 0;

  constructor(initialElements: BaseElement[] = []) {
    this.replaceAll(initialElements);
  }

  replaceAll(elements: BaseElement[]): void {
    this.elements = elements.map((el) => deepCloneElement(el));
    this.revision += 1;
    this.activeElementsCache = null;
    this.rebuildIndex();
  }

  computeFingerprint(): string {
    const activeCount = this.elements.reduce((n, e) => (e.isDeleted ? n : n + 1), 0);
    const parts = this.elements.map(
      (e) =>
        `${e.id}:${e.version}:${e.versionNonce}:${e.isDeleted ? 1 : 0}:${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.width)}x${Math.round(e.height)}`,
    );
    return `rev=${this.revision}|active=${activeCount}|${parts.join(';')}`;
  }

  private rebuildIndex(): void {
    this.elementMap.clear();
    this.elementIndexMap.clear();
    this.frameChildrenMap.clear();
    this.groupMembersMap.clear();

    for (let i = 0; i < this.elements.length; i++) {
      const el = this.elements[i];
      this.elementMap.set(el.id, el);
      this.elementIndexMap.set(el.id, i);
      if (el.isDeleted) continue;
      this.addToSecondaryIndices(el);
    }
  }

  private addToSecondaryIndices(el: BaseElement): void {
    if (el.isDeleted) return;
    if (el.frameId) {
      const list = this.frameChildrenMap.get(el.frameId);
      if (list) {
        list.push(el);
      } else {
        this.frameChildrenMap.set(el.frameId, [el]);
      }
    }
    for (const gid of el.groupIds) {
      const glist = this.groupMembersMap.get(gid);
      if (glist) {
        glist.push(el);
      } else {
        this.groupMembersMap.set(gid, [el]);
      }
    }
  }

  private removeFromSecondaryIndices(el: BaseElement): void {
    if (el.frameId) {
      const list = this.frameChildrenMap.get(el.frameId);
      if (list) {
        const filtered = list.filter((item) => item.id !== el.id);
        if (filtered.length > 0) {
          this.frameChildrenMap.set(el.frameId, filtered);
        } else {
          this.frameChildrenMap.delete(el.frameId);
        }
      }
    }
    for (const gid of el.groupIds) {
      const glist = this.groupMembersMap.get(gid);
      if (glist) {
        const filtered = glist.filter((item) => item.id !== el.id);
        if (filtered.length > 0) {
          this.groupMembersMap.set(gid, filtered);
        } else {
          this.groupMembersMap.delete(gid);
        }
      }
    }
  }

  private updateSecondaryIndices(prev: BaseElement | null, next: BaseElement): void {
    if (prev) {
      this.removeFromSecondaryIndices(prev);
    }
    this.addToSecondaryIndices(next);
  }

  getRevision(): number {
    return this.revision;
  }

  getElements(includeDeleted = false): BaseElement[] {
    if (includeDeleted) {
      return [...this.elements];
    }
    if (!this.activeElementsCache) {
      this.activeElementsCache = this.elements.filter((el) => !el.isDeleted);
    }
    return [...this.activeElementsCache];
  }

  getElementById(id: string): BaseElement | undefined {
    const el = this.elementMap.get(id);
    return el && !el.isDeleted ? el : undefined;
  }

  getElementsInFrame(frameId: string): BaseElement[] {
    return this.frameChildrenMap.get(frameId) ?? [];
  }

  getElementsInGroup(groupId: string): BaseElement[] {
    return this.groupMembersMap.get(groupId) ?? [];
  }

  addElement(element: BaseElement): void {
    const existingIdx = this.elementIndexMap.get(element.id);
    if (existingIdx !== undefined) {
      const prev = this.elements[existingIdx];
      this.elements[existingIdx] = element;
      this.elementMap.set(element.id, element);
      this.updateSecondaryIndices(prev, element);
    } else {
      const idx = this.elements.length;
      this.elements.push(element);
      this.elementMap.set(element.id, element);
      this.elementIndexMap.set(element.id, idx);
      this.addToSecondaryIndices(element);
    }
    this.activeElementsCache = null;
    this.revision += 1;
  }

  updateElement(id: string, patch: ElementPatch): BaseElement | null {
    const idx = this.elementIndexMap.get(id);
    if (idx === undefined) return null;
    const prev = this.elements[idx];
    if (!prev) return null;

    const updated = bumpElementVersion({
      ...prev,
      ...patch,
      id,
    });
    this.elements[idx] = updated;
    this.elementMap.set(id, updated);
    this.updateSecondaryIndices(prev, updated);
    this.activeElementsCache = null;
    this.revision += 1;
    return updated;
  }

  softDelete(ids: string[]): string[] {
    if (ids.length === 0) return [];
    const deleted: string[] = [];

    for (const id of ids) {
      const idx = this.elementIndexMap.get(id);
      if (idx === undefined) continue;
      const prev = this.elements[idx];
      if (!prev || prev.isDeleted) continue;

      const updated = bumpElementVersion({ ...prev, isDeleted: true });
      this.elements[idx] = updated;
      this.elementMap.set(id, updated);
      this.removeFromSecondaryIndices(prev);
      deleted.push(id);
    }

    if (deleted.length > 0) {
      this.activeElementsCache = null;
      this.revision += 1;
    }
    return deleted;
  }

  batchMutate(mutator: (ctx: SceneBatchContext) => void): void {
    const revBefore = this.revision;
    let dirty = false;

    const ctx: SceneBatchContext = {
      add: (el) => {
        this.addElement(el);
        dirty = true;
      },
      update: (id, patch) => {
        const res = this.updateElement(id, patch);
        if (res) dirty = true;
        return res;
      },
      softDelete: (ids) => {
        const del = this.softDelete(ids);
        if (del.length > 0) dirty = true;
        return del;
      },
    };

    mutator(ctx);
    if (dirty) {
      this.revision = revBefore + 1;
    }
  }

  compactDeleted(): number {
    const before = this.elements.length;
    this.elements = this.elements.filter((el) => !el.isDeleted);
    const removed = before - this.elements.length;
    if (removed > 0) {
      this.activeElementsCache = null;
      this.revision += 1;
      this.rebuildIndex();
    }
    return removed;
  }

  hardClear(): void {
    this.elements = [];
    this.activeElementsCache = null;
    this.revision += 1;
    this.rebuildIndex();
  }
}
