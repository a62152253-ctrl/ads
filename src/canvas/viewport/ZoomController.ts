import type { CameraState } from '../core/types';
import { clampZoom } from './CameraEngine';
import { screenToWorld } from './CoordinateSystem';

export function zoomAtPoint(
  camera: CameraState,
  targetZoom: number,
  anchorScreenX: number,
  anchorScreenY: number,
): CameraState {
  const nextZoom = clampZoom(targetZoom);
  const worldBefore = screenToWorld(anchorScreenX, anchorScreenY, camera);
  return {
    zoom: nextZoom,
    scrollX: anchorScreenX - worldBefore.x * nextZoom,
    scrollY: anchorScreenY - worldBefore.y * nextZoom,
  };
}

export function stepZoom(
  camera: CameraState,
  factor: number,
  centerScreenX: number,
  centerScreenY: number,
): CameraState {
  return zoomAtPoint(
    camera,
    camera.zoom * factor,
    centerScreenX,
    centerScreenY,
  );
}
