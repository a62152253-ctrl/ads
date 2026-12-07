import type { BoundingBox } from '../core/types';

export class RenderScheduler {
  private rafId: number | null = null;
  private callback: (() => void) | null = null;
  private executions = 0;

  schedule(renderFn: () => void): void {
    this.callback = renderFn;
    if (this.rafId !== null) return;
    if (typeof requestAnimationFrame === 'undefined') {
      const fn = this.callback;
      this.callback = null;
      this.executions += 1;
      fn?.();
      return;
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      const fn = this.callback;
      this.callback = null;
      this.executions += 1;
      fn?.();
    });
  }

  getRenderCount(): number {
    return this.executions;
  }

  resetStats(): void {
    this.executions = 0;
  }

  cancel(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.callback = null;
  }
}

export interface LayerRenderMetrics {
  sceneRenders: number;
  overlayRenders: number;
  lastDirtySceneBox: BoundingBox | null;
  lastDirtyOverlayBox: BoundingBox | null;
}

/**
 * Coordinates independent invalidation of the static scene layer vs. the interactive
 * overlay layer so pointer motion, selection changes, marquee dragging, or cursor updates
 * never force a full scene re-render.
 */
export class LayerInvalidationController {
  private lastSceneKey = '';
  private lastOverlayKey = '';
  private dirtySceneRegions: BoundingBox[] = [];
  private dirtyOverlayRegions: BoundingBox[] = [];
  private sceneRenders = 0;
  private overlayRenders = 0;

  evaluateLayers(input: {
    sceneKey: string;
    overlayKey: string;
    forceScene?: boolean;
    forceOverlay?: boolean;
  }): { shouldRenderScene: boolean; shouldRenderOverlay: boolean } {
    const shouldRenderScene =
      Boolean(input.forceScene) || input.sceneKey !== this.lastSceneKey;
    const shouldRenderOverlay =
      Boolean(input.forceOverlay) ||
      shouldRenderScene ||
      input.overlayKey !== this.lastOverlayKey;

    return { shouldRenderScene, shouldRenderOverlay };
  }

  markSceneDirtyRegion(box: BoundingBox): void {
    this.dirtySceneRegions.push(box);
  }

  markOverlayDirtyRegion(box: BoundingBox): void {
    this.dirtyOverlayRegions.push(box);
  }

  recordSceneRendered(sceneKey: string): void {
    this.lastSceneKey = sceneKey;
    this.sceneRenders += 1;
    this.dirtySceneRegions = [];
  }

  recordOverlayRendered(overlayKey: string): void {
    this.lastOverlayKey = overlayKey;
    this.overlayRenders += 1;
    this.dirtyOverlayRegions = [];
  }

  getMetrics(): LayerRenderMetrics {
    return {
      sceneRenders: this.sceneRenders,
      overlayRenders: this.overlayRenders,
      lastDirtySceneBox:
        this.dirtySceneRegions[this.dirtySceneRegions.length - 1] ?? null,
      lastDirtyOverlayBox:
        this.dirtyOverlayRegions[this.dirtyOverlayRegions.length - 1] ?? null,
    };
  }
}
