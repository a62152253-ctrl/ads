import type { CameraState, Point } from '../core/types';

export class PanController {
  private dragging = false;
  private startScreen: Point = { x: 0, y: 0 };
  private startCamera: CameraState = { scrollX: 0, scrollY: 0, zoom: 1 };

  start(screenX: number, screenY: number, camera: CameraState): void {
    this.dragging = true;
    this.startScreen = { x: screenX, y: screenY };
    this.startCamera = { ...camera };
  }

  move(screenX: number, screenY: number): Partial<CameraState> | null {
    if (!this.dragging) return null;
    return {
      scrollX: this.startCamera.scrollX + (screenX - this.startScreen.x),
      scrollY: this.startCamera.scrollY + (screenY - this.startScreen.y),
    };
  }

  end(): void {
    this.dragging = false;
  }

  isPanning(): boolean {
    return this.dragging;
  }
}
