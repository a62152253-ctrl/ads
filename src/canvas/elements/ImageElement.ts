import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function createImageElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  return {
    ...base,
    fileId: input.fileId ?? null,
    crop: input.crop ?? null,
    cropShape: input.cropShape ?? defaults?.cropShape ?? 'rect',
    width: input.width ?? 240,
    height: input.height ?? 180,
  };
}
