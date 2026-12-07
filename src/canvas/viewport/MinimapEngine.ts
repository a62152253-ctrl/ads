import type { BaseElement, BoundingBox, CameraState } from '../core/types';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { getViewportWorldBounds } from './ViewportBounds';

export interface MinimapSnapshot {
  worldBox: BoundingBox;
  viewportBox: BoundingBox;
  elementBoxes: Array<{ box: BoundingBox; color: string }>;
}

export function buildMinimapSnapshot(
  elements: BaseElement[],
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
): MinimapSnapshot {
  const viewportBox = getViewportWorldBounds(
    viewportWidth,
    viewportHeight,
    camera,
  );
  const contentBox = getGroupBounds(elements);

  const minX = contentBox
    ? Math.min(contentBox.x, viewportBox.x) - 100
    : viewportBox.x - 100;
  const minY = contentBox
    ? Math.min(contentBox.y, viewportBox.y) - 100
    : viewportBox.y - 100;
  const maxX = contentBox
    ? Math.max(contentBox.x + contentBox.width, viewportBox.x + viewportBox.width) + 100
    : viewportBox.x + viewportBox.width + 100;
  const maxY = contentBox
    ? Math.max(contentBox.y + contentBox.height, viewportBox.y + viewportBox.height) + 100
    : viewportBox.y + viewportBox.height + 100;

  return {
    worldBox: {
      x: minX,
      y: minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
    viewportBox,
    elementBoxes: elements.map((el) => ({
      box: getElementBounds(el),
      color: el.strokeColor,
    })),
  };
}

export function minimapClickToCamera(
  clickX: number,
  clickY: number,
  minimapWidth: number,
  minimapHeight: number,
  worldBox: BoundingBox,
  viewportWidth: number,
  viewportHeight: number,
  zoom: number,
): CameraState {
  const worldX = worldBox.x + (clickX / minimapWidth) * worldBox.width;
  const worldY = worldBox.y + (clickY / minimapHeight) * worldBox.height;
  return {
    zoom,
    scrollX: viewportWidth / 2 - worldX * zoom,
    scrollY: viewportHeight / 2 - worldY * zoom,
  };
}
