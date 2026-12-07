import type { BoundingBox, Point } from '../core/types';

export type TransformHandleId =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotation';

export interface TransformHandleDescriptor {
  id: TransformHandleId;
  x: number;
  y: number;
  cursor: string;
}

export function getTransformHandles(
  bounds: BoundingBox,
  includeRotation = true,
  zoom = 1,
): TransformHandleDescriptor[] {
  const pad = 8 / Math.max(0.4, zoom);
  const x1 = bounds.x - pad;
  const x2 = bounds.x + bounds.width / 2;
  const x3 = bounds.x + bounds.width + pad;
  const y1 = bounds.y - pad;
  const y2 = bounds.y + bounds.height / 2;
  const y3 = bounds.y + bounds.height + pad;

  const handles: TransformHandleDescriptor[] = [
    { id: 'nw', x: x1, y: y1, cursor: 'nwse-resize' },
    { id: 'n', x: x2, y: y1, cursor: 'ns-resize' },
    { id: 'ne', x: x3, y: y1, cursor: 'nesw-resize' },
    { id: 'e', x: x3, y: y2, cursor: 'ew-resize' },
    { id: 'se', x: x3, y: y3, cursor: 'nwse-resize' },
    { id: 's', x: x2, y: y3, cursor: 'ns-resize' },
    { id: 'sw', x: x1, y: y3, cursor: 'nesw-resize' },
    { id: 'w', x: x1, y: y2, cursor: 'ew-resize' },
  ];

  if (includeRotation) {
    handles.push({
      id: 'rotation',
      x: x2,
      y: y1 - 22 / Math.max(0.4, zoom),
      cursor: 'grab',
    });
  }

  return handles;
}

export function hitTestTransformHandle(
  point: Point,
  bounds: BoundingBox,
  includeRotation: boolean,
  zoom: number,
): TransformHandleDescriptor | null {
  const hitR = 9 / Math.max(0.4, zoom);
  for (const h of getTransformHandles(bounds, includeRotation, zoom)) {
    if (Math.abs(point.x - h.x) <= hitR && Math.abs(point.y - h.y) <= hitR) {
      return h;
    }
  }
  return null;
}
