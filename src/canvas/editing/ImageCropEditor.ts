import type { BaseElement, ImageCrop } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';

export function applyImageCrop(
  el: BaseElement,
  naturalWidth: number,
  naturalHeight: number,
  cropPatch: Partial<ImageCrop>,
): BaseElement {
  const prev = el.crop ?? {
    x: 0,
    y: 0,
    width: naturalWidth,
    height: naturalHeight,
  };

  const x = Math.max(0, Math.min(naturalWidth - 10, cropPatch.x ?? prev.x));
  const y = Math.max(0, Math.min(naturalHeight - 10, cropPatch.y ?? prev.y));
  const width = Math.max(
    10,
    Math.min(naturalWidth - x, cropPatch.width ?? prev.width),
  );
  const height = Math.max(
    10,
    Math.min(naturalHeight - y, cropPatch.height ?? prev.height),
  );

  return bumpElementVersion({
    ...el,
    crop: { x, y, width, height },
  });
}

export function resetImageCrop(el: BaseElement): BaseElement {
  return bumpElementVersion({
    ...el,
    crop: null,
  });
}
