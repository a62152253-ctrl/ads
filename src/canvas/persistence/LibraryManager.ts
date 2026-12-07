import type { BaseElement, LibraryItem } from '../core/types';
import { generateElementId } from '../elements/BaseElement';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';

const LIBRARY_STORAGE_KEY = 'excalicanvas_user_library_v1';

export class LibraryManager {
  loadItems(): LibraryItem[] {
    try {
      const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as LibraryItem[]) : [];
    } catch {
      return [];
    }
  }

  saveItems(items: LibraryItem[]): void {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors
    }
  }

  addSelectionToLibrary(
    name: string,
    selectedElements: BaseElement[],
  ): LibraryItem[] {
    const items = this.loadItems();
    const bounds = getGroupBounds(selectedElements);
    const offsetX = bounds ? -bounds.x : 0;
    const offsetY = bounds ? -bounds.y : 0;

    const normalized = cloneElementsWithNewIds(
      selectedElements,
      offsetX,
      offsetY,
    ).clones;

    const nextItem: LibraryItem = {
      id: `lib_${generateElementId()}`,
      name: name.trim() || `Komponent ${items.length + 1}`,
      elements: normalized,
      createdAt: Date.now(),
    };

    const nextList = [nextItem, ...items];
    this.saveItems(nextList);
    return nextList;
  }

  instantiateItem(
    item: LibraryItem,
    targetX: number,
    targetY: number,
  ): BaseElement[] {
    return cloneElementsWithNewIds(item.elements, targetX, targetY).clones.map(
      (el) => translateElement(el, 0, 0),
    );
  }

  removeItem(id: string): LibraryItem[] {
    const next = this.loadItems().filter((i) => i.id !== id);
    this.saveItems(next);
    return next;
  }
}
