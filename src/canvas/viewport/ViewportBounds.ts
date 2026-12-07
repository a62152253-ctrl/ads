import type { BoundingBox, CameraState } from '../core/types';
import { screenToWorld } from './CoordinateSystem';

export function getViewportWorldBounds(
  viewportWidth: number,
  viewportHeight: number,
  camera: CameraState,
): BoundingBox {
  const topLeft = screenToWorld(0, 0, camera);
  const bottomRight = screenToWorld(viewportWidth, viewportHeight, camera);
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}
