import type { BaseElement } from '../core/types';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';

export class ClipboardManager {
  private buffer: BaseElement[] = [];
  private pasteCount = 0;

  copy(elements: BaseElement[], selectedIds: string[]): number {
    const set = new Set(selectedIds);
    const picked = elements.filter((el) => set.has(el.id) && !el.isDeleted);
    this.buffer = picked.map((el) => ({
      ...el,
      points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
      bezierNodes: el.bezierNodes ? el.bezierNodes.map((n) => ({ ...n })) : undefined,
      tailPoint: el.tailPoint ? { ...el.tailPoint } : undefined,
      groupIds: [...el.groupIds],
      boundElements: el.boundElements.map((b) => ({ ...b })),
      startBinding: el.startBinding ? { ...el.startBinding } : null,
      endBinding: el.endBinding ? { ...el.endBinding } : null,
      crop: el.crop ? { ...el.crop } : null,
      customData: el.customData ? { ...el.customData } : undefined,
    }));
    this.pasteCount = 0;
    return this.buffer.length;
  }

  hasItems(): boolean {
    return this.buffer.length > 0;
  }

  paste(): BaseElement[] {
    if (this.buffer.length === 0) return [];
    this.pasteCount += 1;
    const offset = 24 * this.pasteCount;
    return cloneElementsWithNewIds(this.buffer, offset, offset).clones;
  }
}
