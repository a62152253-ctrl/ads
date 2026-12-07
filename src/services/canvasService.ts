import type {
  BaseElement,
  BinaryFileData,
  ThemeMode,
} from '../canvas/core/types';
import { requestJson, tokenStorage } from './authService';

export interface CanvasSummary {
  id: string;
  title: string;
  elementCount: number;
  previewElements?: BaseElement[];
  boardTheme: ThemeMode;
  isPinned?: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface CanvasDocument {
  id: string;
  title: string;
  elements: BaseElement[];
  files: Record<string, BinaryFileData>;
  boardTheme: ThemeMode;
  isPinned?: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface SaveCanvasPayload {
  title: string;
  elements: BaseElement[];
  files?: Record<string, BinaryFileData>;
  boardTheme: ThemeMode;
  isPinned?: boolean;
}

function getAuthHeaders(): HeadersInit {
  const token = tokenStorage.getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const DRAFT_STORAGE_PREFIX = 'excalicanvas_draft_';

export function saveLocalCanvasDraft(canvasId: string, payload: SaveCanvasPayload): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = `${DRAFT_STORAGE_PREFIX}${canvasId || 'new'}`;
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), payload }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalCanvasDraft(
  canvasId: string,
): { savedAt: number; payload: SaveCanvasPayload } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${canvasId || 'new'}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; payload?: SaveCanvasPayload };
    if (!parsed?.payload || typeof parsed.savedAt !== 'number') return null;
    return { savedAt: parsed.savedAt, payload: parsed.payload };
  } catch {
    return null;
  }
}

export function clearLocalCanvasDraft(canvasId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${canvasId || 'new'}`);
  } catch {
    // Ignore storage restrictions
  }
}

export const canvasService = {
  async listCanvases(signal?: AbortSignal): Promise<CanvasSummary[]> {
    const data = await requestJson<{ canvases: CanvasSummary[] }>('/canvases', {
      method: 'GET',
      headers: getAuthHeaders(),
      signal,
    });
    return data.canvases;
  },

  getCanvas(id: string, signal?: AbortSignal): Promise<CanvasDocument> {
    return requestJson<CanvasDocument>(`/canvases/${id}`, {
      method: 'GET',
      headers: getAuthHeaders(),
      signal,
    });
  },

  createCanvas(payload: SaveCanvasPayload): Promise<CanvasDocument> {
    return requestJson<CanvasDocument>('/canvases', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
  },

  updateCanvas(
    id: string,
    payload: Partial<SaveCanvasPayload>,
  ): Promise<CanvasDocument> {
    return requestJson<CanvasDocument>(`/canvases/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
  },

  deleteCanvas(id: string): Promise<void> {
    clearLocalCanvasDraft(id);
    return requestJson<void>(`/canvases/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  async duplicateCanvas(id: string, titleSuffix = ' (Kopia)'): Promise<CanvasDocument> {
    try {
      return await requestJson<CanvasDocument>(`/canvases/${id}/duplicate`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
    } catch {
      const source = await this.getCanvas(id);
      return this.createCanvas({
        title: `${source.title}${titleSuffix}`.slice(0, 120),
        elements: source.elements,
        files: source.files,
        boardTheme: source.boardTheme,
      });
    }
  },

  togglePin(id: string, isPinned: boolean): Promise<CanvasDocument> {
    return this.updateCanvas(id, { isPinned });
  },

  async searchCanvases(query: string, signal?: AbortSignal): Promise<CanvasSummary[]> {
    const all = await this.listCanvases(signal);
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => c.title.toLowerCase().includes(q));
  },
};
