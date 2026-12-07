import type { BaseElement, BoundingBox } from '../core/types';
import { getElementBounds } from '../geometry/Bounds';
import { boxesIntersect } from '../geometry/Intersections';

const CELL_SIZE = 256;

export class SpatialIndex {
  private cells = new Map<string, Map<string, BaseElement>>();
  private elementBoxes = new Map<string, BoundingBox>();
  private elementCellKeys = new Map<string, string[]>();
  private elementById = new Map<string, BaseElement>();
  private elementSignatures = new Map<string, string>();
  private orderIds: string[] = [];

  private cellKey(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private signatureFor(el: BaseElement): string {
    return `${el.version}:${el.versionNonce}:${el.x}:${el.y}:${el.width}:${el.height}:${el.angle}:${el.isDeleted ? 1 : 0}`;
  }

  rebuild(elements: BaseElement[]): void {
    this.cells.clear();
    this.elementBoxes.clear();
    this.elementCellKeys.clear();
    this.elementById.clear();
    this.elementSignatures.clear();
    this.orderIds = [];

    for (const el of elements) {
      if (el.isDeleted) continue;
      this.orderIds.push(el.id);
      this.insertIntoGrid(el);
    }
  }

  private insertIntoGrid(el: BaseElement): void {
    const box = getElementBounds(el);
    const keys: string[] = [];
    const minCx = Math.floor(box.x / CELL_SIZE);
    const maxCx = Math.floor((box.x + box.width) / CELL_SIZE);
    const minCy = Math.floor(box.y / CELL_SIZE);
    const maxCy = Math.floor((box.y + box.height) / CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = this.cellKey(cx, cy);
        keys.push(key);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = new Map();
          this.cells.set(key, bucket);
        }
        bucket.set(el.id, el);
      }
    }

    this.elementById.set(el.id, el);
    this.elementBoxes.set(el.id, box);
    this.elementCellKeys.set(el.id, keys);
    this.elementSignatures.set(el.id, this.signatureFor(el));
  }

  removeElement(id: string): boolean {
    if (!this.elementById.has(id)) return false;
    const oldKeys = this.elementCellKeys.get(id) ?? [];
    for (const key of oldKeys) {
      const bucket = this.cells.get(key);
      if (bucket) {
        bucket.delete(id);
        if (bucket.size === 0) {
          this.cells.delete(key);
        }
      }
    }
    this.elementById.delete(id);
    this.elementBoxes.delete(id);
    this.elementCellKeys.delete(id);
    this.elementSignatures.delete(id);
    return true;
  }

  upsertElement(el: BaseElement): boolean {
    if (el.isDeleted) {
      return this.removeElement(el.id);
    }
    const nextSig = this.signatureFor(el);
    const prevSig = this.elementSignatures.get(el.id);
    if (prevSig === nextSig) {
      return false;
    }
    const existed = this.elementById.has(el.id);
    if (existed) {
      this.removeElement(el.id);
    } else {
      this.orderIds.push(el.id);
    }
    this.insertIntoGrid(el);
    return true;
  }

  syncIncremental(elements: BaseElement[]): { updated: number; removed: number } {
    let updated = 0;
    let removed = 0;
    const activeIds = new Set<string>();
    const nextOrder: string[] = [];

    for (const el of elements) {
      if (el.isDeleted) continue;
      activeIds.add(el.id);
      nextOrder.push(el.id);
      const nextSig = this.signatureFor(el);
      if (this.elementSignatures.get(el.id) !== nextSig) {
        if (this.elementById.has(el.id)) {
          this.removeElement(el.id);
        }
        this.insertIntoGrid(el);
        updated += 1;
      }
    }

    for (const existingId of Array.from(this.elementById.keys())) {
      if (!activeIds.has(existingId)) {
        if (this.removeElement(existingId)) {
          removed += 1;
        }
      }
    }

    this.orderIds = nextOrder;
    return { updated, removed };
  }

  queryBox(region: BoundingBox): BaseElement[] {
    if (this.elementById.size <= 40) {
      const out: BaseElement[] = [];
      for (const id of this.orderIds) {
        const box = this.elementBoxes.get(id);
        const el = this.elementById.get(id);
        if (el && box && boxesIntersect(box, region)) {
          out.push(el);
        }
      }
      return out;
    }

    const seen = new Set<string>();
    const result: BaseElement[] = [];
    const minCx = Math.floor(region.x / CELL_SIZE);
    const maxCx = Math.floor((region.x + region.width) / CELL_SIZE);
    const minCy = Math.floor(region.y / CELL_SIZE);
    const maxCy = Math.floor((region.y + region.height) / CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(this.cellKey(cx, cy));
        if (!bucket) continue;
        for (const [id, el] of bucket) {
          if (!seen.has(id)) {
            seen.add(id);
            const box = this.elementBoxes.get(id);
            if (!box || boxesIntersect(box, region)) {
              result.push(el);
            }
          }
        }
      }
    }
    return result;
  }
}
