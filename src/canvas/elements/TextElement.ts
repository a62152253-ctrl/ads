import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function measureTextDimensions(
  text: string,
  fontSize: number,
): { width: number; height: number } {
  const lines = (text || ' ').split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return {
    width: Math.max(24, longest * fontSize * 0.58),
    height: Math.max(fontSize * 1.3, lines.length * fontSize * 1.35),
  };
}

export function createTextElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  const fontSize = input.fontSize ?? defaults?.fontSize ?? 20;
  const text = input.text ?? '';
  const dims = measureTextDimensions(text, fontSize);

  return {
    ...base,
    text,
    fontSize,
    fontFamily: input.fontFamily ?? defaults?.fontFamily ?? 'virgil',
    textAlign: input.textAlign ?? defaults?.textAlign ?? 'left',
    containerId: input.containerId ?? null,
    width: input.width || dims.width,
    height: input.height || dims.height,
  };
}
