import type { BaseElement, Point, StyleDefaults } from '../core/types';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';
import { createLinearElement } from '../elements/LinearElement';
import {
  computeBoundEndpoint,
  createEndBinding,
  findBindableElementAt,
} from './ArrowBinding';
import { routeElbowPoints } from './ElbowRouting';

export interface BuildArrowOptions {
  elbowed?: boolean;
  dashed?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  label?: string;
  defaults?: Partial<StyleDefaults>;
}

export function buildConnectedArrow(
  elements: BaseElement[],
  startWorld: Point,
  endWorld: Point,
  options?: BuildArrowOptions,
): BaseElement;
export function buildConnectedArrow(
  source: BaseElement,
  target: BaseElement,
  options?: BuildArrowOptions,
): BaseElement;
export function buildConnectedArrow(
  elementsOrSource: BaseElement[] | BaseElement,
  startWorldOrTarget: Point | BaseElement,
  endWorldOrOptions?: Point | BuildArrowOptions,
  maybeOptions?: BuildArrowOptions,
): BaseElement {
  let startTarget: BaseElement | null = null;
  let endTarget: BaseElement | null = null;
  let startWorld: Point;
  let endWorld: Point;
  let options: BuildArrowOptions | undefined;

  if (Array.isArray(elementsOrSource)) {
    startWorld = startWorldOrTarget as Point;
    endWorld = endWorldOrOptions as Point;
    options = maybeOptions;
    startTarget = findBindableElementAt(elementsOrSource, startWorld);
    endTarget = findBindableElementAt(elementsOrSource, endWorld, startTarget?.id);
  } else {
    startTarget = elementsOrSource;
    endTarget = startWorldOrTarget as BaseElement;
    startWorld = boundsCenter(getElementBounds(startTarget));
    endWorld = boundsCenter(getElementBounds(endTarget));
    options = endWorldOrOptions as BuildArrowOptions | undefined;
  }

  const pStart = startTarget
    ? computeBoundEndpoint(startTarget, endWorld)
    : startWorld;
  const pEnd = endTarget
    ? computeBoundEndpoint(endTarget, pStart)
    : endWorld;

  const useElbow = options?.elbowed ?? (!Array.isArray(elementsOrSource) ? true : false);
  const absPoints = useElbow
    ? routeElbowPoints(pStart, pEnd, startTarget ?? undefined, endTarget ?? undefined)
    : [pStart, pEnd];

  const origin = absPoints[0];
  return createLinearElement({
    type: 'arrow',
    x: origin.x,
    y: origin.y,
    width: pEnd.x - origin.x,
    height: pEnd.y - origin.y,
    points: absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
    startBinding: startTarget ? createEndBinding(startTarget, pStart) : null,
    endBinding: endTarget ? createEndBinding(endTarget, pEnd) : null,
    elbowed: useElbow,
    strokeStyle: options?.dashed ? 'dashed' : options?.defaults?.strokeStyle ?? 'solid',
    strokeColor: options?.strokeColor ?? options?.defaults?.strokeColor,
    strokeWidth: options?.strokeWidth ?? options?.defaults?.strokeWidth,
    text: options?.label,
  });
}
