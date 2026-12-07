import type { BaseElement, BinaryFileData, ThemeMode } from '../canvas/core/types';
import type { CanvasDocument, CanvasSummary, SaveCanvasPayload } from './canvasService';

const LOCAL_BOARDS_STORAGE_KEY = 'excalicanvas_local_boards_v1';
const PREFERRED_THEME_STORAGE_KEY = 'excalicanvas_home_preferred_theme';
const VIEW_MODE_STORAGE_KEY = 'excalicanvas_home_view_mode';

export const LOCAL_BOARD_ID_PREFIX = 'local_';

export function isLocalBoardId(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(LOCAL_BOARD_ID_PREFIX));
}

function readStoredBoards(): CanvasDocument[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_BOARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CanvasDocument[]) : [];
  } catch {
    return [];
  }
}

function writeStoredBoards(boards: CanvasDocument[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_BOARDS_STORAGE_KEY, JSON.stringify(boards));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

function toSummary(doc: CanvasDocument): CanvasSummary {
  const active = (doc.elements ?? []).filter((e) => !e.isDeleted);
  return {
    id: doc.id,
    title: doc.title,
    elementCount: active.length,
    previewElements: active.slice(0, 40),
    boardTheme: doc.boardTheme === 'dark' ? 'dark' : 'light',
    isPinned: Boolean(doc.isPinned),
    updatedAt: doc.updatedAt,
    createdAt: doc.createdAt,
  };
}

export const localBoardsService = {
  listBoards(): CanvasSummary[] {
    const boards = readStoredBoards();
    return boards
      .map(toSummary)
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  },

  getBoard(id: string): CanvasDocument | null {
    const boards = readStoredBoards();
    return boards.find((b) => b.id === id) ?? null;
  },

  createBoard(payload: SaveCanvasPayload): CanvasDocument {
    const now = new Date().toISOString();
    const id = `${LOCAL_BOARD_ID_PREFIX}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const doc: CanvasDocument = {
      id,
      title: (payload.title || 'Lokalny canvas').trim().slice(0, 120) || 'Lokalny canvas',
      elements: payload.elements ?? [],
      files: (payload.files ?? {}) as Record<string, BinaryFileData>,
      boardTheme: payload.boardTheme === 'dark' ? 'dark' : 'light',
      isPinned: Boolean(payload.isPinned),
      createdAt: now,
      updatedAt: now,
    };
    const boards = readStoredBoards();
    boards.unshift(doc);
    writeStoredBoards(boards);
    return doc;
  },

  updateBoard(id: string, payload: Partial<SaveCanvasPayload>): CanvasDocument | null {
    const boards = readStoredBoards();
    const idx = boards.findIndex((b) => b.id === id);
    if (idx < 0) return null;
    const prev = boards[idx];
    const contentTouched =
      payload.title !== undefined ||
      payload.elements !== undefined ||
      payload.files !== undefined ||
      payload.boardTheme !== undefined;

    const next: CanvasDocument = {
      ...prev,
      title:
        payload.title !== undefined
          ? payload.title.trim().slice(0, 120) || 'Lokalny canvas'
          : prev.title,
      elements: (payload.elements ?? prev.elements) as BaseElement[],
      files: (payload.files ?? prev.files) as Record<string, BinaryFileData>,
      boardTheme: payload.boardTheme ?? prev.boardTheme,
      isPinned: payload.isPinned !== undefined ? payload.isPinned : Boolean(prev.isPinned),
      updatedAt: contentTouched ? new Date().toISOString() : prev.updatedAt,
    };
    boards[idx] = next;
    writeStoredBoards(boards);
    return next;
  },

  duplicateBoard(id: string): CanvasDocument | null {
    const source = this.getBoard(id);
    if (!source) return null;
    return this.createBoard({
      title: `${source.title} (Kopia)`.slice(0, 120),
      elements: source.elements,
      files: source.files,
      boardTheme: source.boardTheme,
      isPinned: false,
    });
  },

  deleteBoard(id: string): boolean {
    const boards = readStoredBoards();
    const filtered = boards.filter((b) => b.id !== id);
    if (filtered.length === boards.length) return false;
    writeStoredBoards(filtered);
    return true;
  },
};

export const homePreferencesStorage = {
  getPreferredBoardTheme(): ThemeMode {
    try {
      const val = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFERRED_THEME_STORAGE_KEY) : null;
      return val === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  },
  setPreferredBoardTheme(theme: ThemeMode): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PREFERRED_THEME_STORAGE_KEY, theme);
      }
    } catch {
      // Ignore storage access errors
    }
  },
  getViewMode(): 'grid' | 'list' {
    try {
      const val = typeof localStorage !== 'undefined' ? localStorage.getItem(VIEW_MODE_STORAGE_KEY) : null;
      return val === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  },
  setViewMode(mode: 'grid' | 'list'): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
      }
    } catch {
      // Ignore storage access errors
    }
  },
};
