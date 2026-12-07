import type { CameraState } from '../core/types';
import { zoomAtPoint } from './ZoomController';

export function handleWheelCamera(
  event: {
    deltaX: number;
    deltaY: number;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    offsetX: number;
    offsetY: number;
  },
  camera: CameraState,
): CameraState {
  if (event.ctrlKey || event.metaKey) {
    const factor = event.deltaY < 0 ? 1.08 : 0.92;
    return zoomAtPoint(
      camera,
      camera.zoom * factor,
      event.offsetX,
      event.offsetY,
    );
  }

  const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
  const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;

  return {
    ...camera,
    scrollX: camera.scrollX - dx,
    scrollY: camera.scrollY - dy,
  };
}
