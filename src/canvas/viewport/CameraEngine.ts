import type { CameraState } from '../core/types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5.0;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(zoom.toFixed(3))));
}

export class CameraEngine {
  private state: CameraState;

  constructor(initial?: Partial<CameraState>) {
    this.state = {
      scrollX: initial?.scrollX ?? 0,
      scrollY: initial?.scrollY ?? 0,
      zoom: clampZoom(initial?.zoom ?? 1),
    };
  }

  getState(): CameraState {
    return { ...this.state };
  }

  setState(patch: Partial<CameraState>): CameraState {
    this.state = {
      scrollX: patch.scrollX ?? this.state.scrollX,
      scrollY: patch.scrollY ?? this.state.scrollY,
      zoom: patch.zoom !== undefined ? clampZoom(patch.zoom) : this.state.zoom,
    };
    return this.getState();
  }

  reset(): CameraState {
    this.state = { scrollX: 0, scrollY: 0, zoom: 1 };
    return this.getState();
  }
}
