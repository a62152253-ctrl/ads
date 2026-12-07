import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { measureTextDimensions } from '../elements/TextElement';
import { isSmartBlockElement, syncSmartTextProp } from '../smart/coreRegistry';

export function updateTextContent(
  el: BaseElement,
  nextText: string,
): BaseElement {
  if (isSmartBlockElement(el)) {
    return syncSmartTextProp(el, nextText);
  }
  const fontSize = el.fontSize ?? 20;
  if (el.type === 'text') {
    const dims = measureTextDimensions(nextText, fontSize);
    return bumpElementVersion({
      ...el,
      text: nextText,
      width: dims.width,
      height: dims.height,
    });
  }

  if (el.type === 'frame') {
    const label = nextText.trim() || 'Frame';
    return bumpElementVersion({
      ...el,
      text: label,
      name: label,
    });
  }

  if (
    el.type === 'rectangle' ||
    el.type === 'diamond' ||
    el.type === 'ellipse' ||
    el.type === 'callout' ||
    el.type === 'note'
  ) {
    const lines = Math.max(1, nextText.split('\n').length);
    const minNeededH = lines * fontSize * 1.35 + 24;
    return bumpElementVersion({
      ...el,
      text: nextText,
      height: Math.max(el.height, minNeededH),
    });
  }

  return bumpElementVersion({
    ...el,
    text: nextText,
  });
}
