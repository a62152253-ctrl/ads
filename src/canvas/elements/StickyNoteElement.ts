import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function createStickyNoteElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  const bg =
    input.backgroundColor && input.backgroundColor !== 'transparent'
      ? input.backgroundColor
      : '#fef08a';

  return {
    ...base,
    text: input.text ?? 'Nowa notatka',
    fontSize: input.fontSize ?? defaults?.fontSize ?? 18,
    fontFamily: input.fontFamily ?? defaults?.fontFamily ?? 'virgil',
    textAlign: input.textAlign ?? 'left',
    backgroundColor: bg,
    fillStyle: 'solid',
    strokeColor: input.strokeColor ?? '#ca8a04',
    width: input.width ?? 190,
    height: input.height ?? 160,
  };
}
