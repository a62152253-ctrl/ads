import type { BaseElement, BoundingBox, CameraState, Point } from '../core/types';
import { getGroupBounds } from '../geometry/Bounds';

export interface SavedViewportBookmark {
  id: string;
  label: string;
  camera: CameraState;
  createdAt: number;
}

export interface RulerTickMark {
  worldPos: number;
  screenPx: number;
  label: string;
  major: boolean;
}

const NICE_RULER_STEPS = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

/**
 * Computes responsive world ruler step size and labeled ticks for horizontal & vertical canvas rulers.
 */
export function computeViewportRulerTicks(
  scrollCoord: number,
  zoom: number,
  viewportPx: number,
  minPxGap = 64,
): RulerTickMark[] {
  const safeZoom = Math.max(0.05, zoom);
  const rawWorldStep = minPxGap / safeZoom;
  const worldStep = NICE_RULER_STEPS.find((s) => s >= rawWorldStep) ?? 5000;
  const minorStep = worldStep / 2;

  const worldStart = -scrollCoord;
  const worldEnd = worldStart + viewportPx / safeZoom;
  const firstTick = Math.floor(worldStart / minorStep) * minorStep;

  const ticks: RulerTickMark[] = [];
  let guard = 0;
  for (let w = firstTick; w <= worldEnd && guard++ < 160; w += minorStep) {
    const screenPx = (w + scrollCoord) * safeZoom;
    if (screenPx < -20 || screenPx > viewportPx + 20) continue;
    const isMajor = Math.abs(Math.round(w / worldStep) * worldStep - w) < 0.01;
    ticks.push({
      worldPos: Math.round(w),
      screenPx,
      label: isMajor ? String(Math.round(w)) : '',
      major: isMajor,
    });
  }
  return ticks;
}

/**
 * Computes an exact camera framing target elements with comfortable padding and zoom bounds.
 */
export function computeFocusCameraForElements(
  elements: BaseElement[],
  viewportWidth: number,
  viewportHeight: number,
  padding = 72,
  minZoom = 0.15,
  maxZoom = 1.65,
): CameraState | null {
  const box: BoundingBox | null = getGroupBounds(elements.filter((e) => !e.isDeleted));
  if (!box) return null;

  const usableW = Math.max(120, viewportWidth - padding * 2);
  const usableH = Math.max(120, viewportHeight - padding * 2);
  const scaleX = usableW / Math.max(40, box.width);
  const scaleY = usableH / Math.max(40, box.height);
  const zoom = Math.max(minZoom, Math.min(maxZoom, Math.min(scaleX, scaleY)));

  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  return {
    zoom,
    scrollX: -centerX + viewportWidth / (2 * zoom),
    scrollY: -centerY + viewportHeight / (2 * zoom),
  };
}

/**
 * Interpolates smoothly between two cameras using ease-out cubic easing.
 */
export function interpolateCameraEaseOut(
  from: CameraState,
  to: CameraState,
  t: number,
): CameraState {
  const clamped = Math.max(0, Math.min(1, t));
  const eased = 1 - Math.pow(1 - clamped, 3);
  return {
    scrollX: from.scrollX + (to.scrollX - from.scrollX) * eased,
    scrollY: from.scrollY + (to.scrollY - from.scrollY) * eased,
    zoom: from.zoom + (to.zoom - from.zoom) * eased,
  };
}

/**
 * Zooms smoothly around a fixed screen focal point (e.g. cursor position).
 */
export function zoomCameraAroundScreenPoint(
  camera: CameraState,
  screenPoint: Point,
  targetZoom: number,
  minZoom = 0.08,
  maxZoom = 4.0,
): CameraState {
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, targetZoom));
  const worldBefore = {
    x: screenPoint.x / camera.zoom - camera.scrollX,
    y: screenPoint.y / camera.zoom - camera.scrollY,
  };
  return {
    zoom: nextZoom,
    scrollX: screenPoint.x / nextZoom - worldBefore.x,
    scrollY: screenPoint.y / nextZoom - worldBefore.y,
  };
}

/**
 * Bookmarks store managing quick camera views ("Overview", "Backend Tier", etc.).
 */
export class CameraBookmarkRegistry {
  private bookmarks: SavedViewportBookmark[] = [];

  constructor(initial: SavedViewportBookmark[] = []) {
    this.bookmarks = initial.map((b) => ({ ...b, camera: { ...b.camera } }));
  }

  public addBookmark(label: string, camera: CameraState): SavedViewportBookmark {
    const clean = label.trim() || `Widok ${this.bookmarks.length + 1}`;
    const entry: SavedViewportBookmark = {
      id: `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: clean,
      camera: { ...camera },
      createdAt: Date.now(),
    };
    this.bookmarks = [entry, ...this.bookmarks].slice(0, 16);
    return entry;
  }

  public removeBookmark(id: string): void {
    this.bookmarks = this.bookmarks.filter((b) => b.id !== id);
  }

  public list(): SavedViewportBookmark[] {
    return this.bookmarks.map((b) => ({ ...b, camera: { ...b.camera } }));
  }

  public find(id: string): SavedViewportBookmark | undefined {
    return this.bookmarks.find((b) => b.id === id);
  }
}
