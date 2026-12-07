import type { CameraState, Point } from '../core/types';

export function screenToWorld(
  screenX: number,
  screenY: number,
  camera: CameraState,
): Point {
  return {
    x: (screenX - camera.scrollX) / camera.zoom,
    y: (screenY - camera.scrollY) / camera.zoom,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  camera: CameraState,
): Point {
  return {
    x: worldX * camera.zoom + camera.scrollX,
    y: worldY * camera.zoom + camera.scrollY,
  };
}
