import type { BaseElement, BoundingBox, CameraState } from '../core/types';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { evaluateSmartBlock } from '../smart/coreRegistry';
import { clampZoom } from './CameraEngine';

export interface PresentationSlide {
  id: string;
  index: number;
  title: string;
  bounds: BoundingBox;
  childCount: number;
  bullets: string[];
}

export function extractPresentationSlides(elements: BaseElement[]): PresentationSlide[] {
  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const frames = active
    .filter((e) => e.type === 'frame')
    .sort((a, b) => {
      const ba = getElementBounds(a);
      const bb = getElementBounds(b);
      const rowDiff = Math.round((ba.y - bb.y) / 140);
      return rowDiff !== 0 ? ba.y - bb.y : ba.x - bb.x;
    });

  if (frames.length === 0) {
    const allBox = getGroupBounds(active);
    if (!allBox) return [];
    const bullets = active
      .filter((e) => e.type !== 'arrow' && e.type !== 'line')
      .slice(0, 6)
      .map((e) => {
        const smart = evaluateSmartBlock(e);
        return String(smart?.instance.props?.title ?? e.text ?? e.type).split('\n')[0].trim();
      })
      .filter(Boolean);
    return [
      {
        id: '__overview__',
        index: 0,
        title: 'Cała tablica',
        bounds: allBox,
        childCount: active.length,
        bullets,
      },
    ];
  }

  return frames.map((frame, index) => {
    const fb = getElementBounds(frame);
    const children = active.filter(
      (e) =>
        e.id !== frame.id
        && (e.frameId === frame.id
          || (e.type !== 'frame'
            && e.x + e.width / 2 >= fb.x
            && e.x + e.width / 2 <= fb.x + fb.width
            && e.y + e.height / 2 >= fb.y
            && e.y + e.height / 2 <= fb.y + fb.height)),
    );
    const bullets = children
      .filter((c) => c.type !== 'arrow' && c.type !== 'line')
      .slice(0, 6)
      .map((c) => {
        const smart = evaluateSmartBlock(c);
        return String(smart?.instance.props?.title ?? c.text ?? c.type).split('\n')[0].trim();
      })
      .filter(Boolean);

    return {
      id: frame.id,
      index,
      title: (frame.name || frame.text || `Slajd ${index + 1}`).trim(),
      bounds: fb,
      childCount: children.length,
      bullets,
    };
  });
}

export function computeSlideCamera(
  slide: PresentationSlide,
  viewportWidth: number,
  viewportHeight: number,
  padding = 52,
): CameraState {
  const b = slide.bounds;
  if (!b || b.width <= 0 || b.height <= 0) {
    return { scrollX: 0, scrollY: 0, zoom: 1 };
  }
  const availW = Math.max(120, viewportWidth - padding * 2);
  const availH = Math.max(120, viewportHeight - padding * 2);
  const zoom = clampZoom(Math.min(2, availW / b.width, availH / b.height));
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  return {
    zoom,
    scrollX: viewportWidth / 2 - cx * zoom,
    scrollY: viewportHeight / 2 - cy * zoom,
  };
}
