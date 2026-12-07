import type { LibraryItem } from '../core/types';
import { generateElementId } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { createSmartElement } from '../smart/coreRegistry';

export function getBuiltInStarterLibrary(): LibraryItem[] {
  return [
    {
      id: 'starter_api_card',
      name: 'API Gateway (Smart)',
      createdAt: 1,
      elements: [createSmartElement('arch.api_gateway', 0, 0)],
    },
    {
      id: 'starter_decision',
      name: 'Decyzja Tak/Nie (Smart)',
      createdAt: 2,
      elements: [createSmartElement('flow.decision', 0, 0)],
    },
    {
      id: 'starter_ui_card',
      name: 'Browser Frame (Smart)',
      createdAt: 3,
      elements: [createSmartElement('ui.browser_frame', 0, 0)],
    },
  ];
}

export function importExcalidrawLibJson(raw: string): {
  items: LibraryItem[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawItems = Array.isArray(parsed.libraryItems)
      ? parsed.libraryItems
      : Array.isArray(parsed.library)
        ? parsed.library
        : null;

    if (!rawItems) {
      return { items: [], error: 'Nieprawidłowy plik .excalidrawlib.' };
    }

    const items: LibraryItem[] = [];
    rawItems.forEach((entry, idx) => {
      if (Array.isArray(entry)) {
        const elems = entry.map((e) =>
          createElement({
            ...(e as Record<string, unknown>),
            type: String((e as { type?: string }).type ?? 'rectangle') as never,
            x: Number((e as { x?: number }).x ?? 0),
            y: Number((e as { y?: number }).y ?? 0),
          }),
        );
        items.push({
          id: `imp_${generateElementId()}`,
          name: `Zaimportowany #${idx + 1}`,
          elements: elems,
          createdAt: Date.now(),
        });
      } else if (
        entry &&
        typeof entry === 'object' &&
        Array.isArray((entry as { elements?: unknown[] }).elements)
      ) {
        const obj = entry as { name?: string; elements: unknown[] };
        items.push({
          id: `imp_${generateElementId()}`,
          name: obj.name || `Zaimportowany #${idx + 1}`,
          elements: obj.elements.map((e) =>
            createElement({
              ...(e as Record<string, unknown>),
              type: String((e as { type?: string }).type ?? 'rectangle') as never,
              x: Number((e as { x?: number }).x ?? 0),
              y: Number((e as { y?: number }).y ?? 0),
            }),
          ),
          createdAt: Date.now(),
        });
      }
    });

    return { items };
  } catch {
    return { items: [], error: 'Nie udało się odczytać pliku .excalidrawlib.' };
  }
}
