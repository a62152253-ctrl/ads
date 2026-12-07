import type { BaseElement, SceneData } from '../core/types';
import { createElement } from '../elements/ElementFactory';

export function deserializeScene(raw: string): {
  scene: SceneData | null;
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.elements)) {
      return {
        scene: null,
        error: 'Nieprawidłowy plik sceny: brak tablicy elements.',
      };
    }

    const elements: BaseElement[] = [];
    for (const item of parsed.elements) {
      if (!item || typeof item !== 'object') continue;
      const rawEl = item as Record<string, unknown>;
      if (typeof rawEl.type !== 'string') continue;

      elements.push(
        createElement({
          ...(rawEl as Partial<BaseElement>),
          type: rawEl.type as BaseElement['type'],
          x: Number(rawEl.x ?? 0),
          y: Number(rawEl.y ?? 0),
        }),
      );
    }

    return {
      scene: {
        elements,
        files:
          parsed.files && typeof parsed.files === 'object'
            ? (parsed.files as SceneData['files'])
            : {},
        appState:
          parsed.appState && typeof parsed.appState === 'object'
            ? (parsed.appState as SceneData['appState'])
            : undefined,
      },
    };
  } catch {
    return { scene: null, error: 'Nie udało się sparsować pliku JSON sceny.' };
  }
}
