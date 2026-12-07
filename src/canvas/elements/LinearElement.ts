import type {
  BaseElement,
  ElementInput,
  Point,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

export function createLinearElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement;
export function createLinearElement(
  type: 'arrow' | 'line' | 'freedraw' | 'bezier',
  origin: Point,
  extras?: Partial<ElementInput>,
  defaults?: Partial<StyleDefaults>,
): BaseElement;
export function createLinearElement(
  inputOrType: ElementInput | ('arrow' | 'line' | 'freedraw' | 'bezier'),
  defaultsOrOrigin?: Partial<StyleDefaults> | Point,
  extras?: Partial<ElementInput>,
  maybeDefaults?: Partial<StyleDefaults>,
): BaseElement {
  const input: ElementInput =
    typeof inputOrType === 'string'
      ? {
          ...(extras ?? {}),
          type: inputOrType,
          x: (defaultsOrOrigin as Point | undefined)?.x ?? 0,
          y: (defaultsOrOrigin as Point | undefined)?.y ?? 0,
        }
      : inputOrType;
  const defaults: Partial<StyleDefaults> | undefined =
    typeof inputOrType === 'string'
      ? maybeDefaults
      : (defaultsOrOrigin as Partial<StyleDefaults> | undefined);

  const base = createBaseElementProps(input, defaults);
  const points: Point[] = input.points?.length
    ? input.points.map((p) => ({ ...p }))
    : [
        { x: 0, y: 0 },
        { x: input.width ?? 0, y: input.height ?? 0 },
      ];

  const isArrow = input.type === 'arrow';

  return {
    ...base,
    points,
    startBinding: input.startBinding ?? null,
    endBinding: input.endBinding ?? null,
    startArrowhead:
      input.startArrowhead ??
      (isArrow ? defaults?.startArrowhead ?? 'none' : 'none'),
    endArrowhead:
      input.endArrowhead ??
      (isArrow ? defaults?.endArrowhead ?? 'arrow' : 'none'),
    elbowed: input.elbowed ?? defaults?.elbowed ?? false,
    text: input.text,
    fontSize: input.fontSize ?? defaults?.fontSize,
    fontFamily: input.fontFamily ?? defaults?.fontFamily,
    textAlign: input.textAlign ?? defaults?.textAlign,
  };
}

export function createBezierElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  const nodes = input.bezierNodes?.length
    ? input.bezierNodes.map((n) => ({ ...n }))
    : [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }];
  return {
    ...base,
    bezierNodes: nodes,
    closed: input.closed ?? false,
    startArrowhead: input.startArrowhead ?? 'none',
    endArrowhead: input.endArrowhead ?? 'none',
  };
}

export function isLinearElementType(type: BaseElement['type']): boolean {
  return type === 'line' || type === 'arrow';
}
