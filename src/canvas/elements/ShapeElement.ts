import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function createShapeElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  return {
    ...base,
    width: input.width ?? 0,
    height: input.height ?? 0,
    polygonSides:
      input.polygonSides ??
      defaults?.polygonSides ??
      (input.type === 'star' ? 5 : 6),
    starInnerRatio:
      input.type === 'star'
        ? (input.starInnerRatio ?? defaults?.starInnerRatio ?? 0.44)
        : input.starInnerRatio,
    customKind: input.customKind ?? defaults?.customKind ?? 'heart',
    startAngle:
      input.type === 'arc'
        ? (input.startAngle ?? defaults?.startAngle ?? -45)
        : input.startAngle,
    endAngle:
      input.type === 'arc'
        ? (input.endAngle ?? defaults?.endAngle ?? 225)
        : input.endAngle,
    tailPoint:
      input.type === 'callout'
        ? (input.tailPoint ? { ...input.tailPoint } : undefined)
        : undefined,
    text:
      input.text ??
      (input.type === 'step' ? '1' : input.type === 'tape' ? 'SPOILER' : undefined),
    fontSize: input.fontSize ?? (input.type === 'step' ? 18 : defaults?.fontSize),
    fontFamily: input.fontFamily ?? defaults?.fontFamily,
    textAlign:
      input.textAlign ??
      (input.type === 'step' || input.type === 'callout' || input.type === 'tape'
        ? 'center'
        : defaults?.textAlign),
    stepPreset:
      input.type === 'step' ? (input.stepPreset ?? defaults?.stepPreset ?? 'number') : undefined,
    revealed: input.type === 'tape' ? (input.revealed ?? false) : undefined,
    redactMode:
      input.type === 'redact'
        ? (input.redactMode ?? defaults?.redactMode ?? 'pixelate')
        : undefined,
    backgroundColor:
      input.backgroundColor ??
      (input.type === 'step' && (!defaults?.backgroundColor || defaults.backgroundColor === 'transparent')
        ? '#6965db'
        : input.type === 'tape' && (!defaults?.backgroundColor || defaults.backgroundColor === 'transparent')
          ? '#ffd43b'
          : input.type === 'callout' && (!defaults?.backgroundColor || defaults.backgroundColor === 'transparent')
            ? '#ffffff'
            : defaults?.backgroundColor ?? 'transparent'),
    fillStyle:
      input.fillStyle ??
      (input.type === 'step' || input.type === 'tape'
        ? 'solid'
        : defaults?.fillStyle ?? 'hachure'),
    strokeColor:
      input.strokeColor ??
      (input.type === 'step' ? '#ffffff' : defaults?.strokeColor ?? '#1e1e1e'),
  };
}

export function isShapeElementType(type: BaseElement['type']): boolean {
  return (
    type === 'rectangle' ||
    type === 'diamond' ||
    type === 'ellipse' ||
    type === 'triangle' ||
    type === 'polygon' ||
    type === 'star' ||
    type === 'arc' ||
    type === 'callout' ||
    type === 'step' ||
    type === 'tape' ||
    type === 'redact' ||
    type === 'custom'
  );
}
