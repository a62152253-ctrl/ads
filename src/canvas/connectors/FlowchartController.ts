import type { BaseElement, BoundingBox, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { expandBounds, getElementBounds } from '../geometry/Bounds';
import { boxesIntersect } from '../geometry/Intersections';
import { buildConnectedArrow } from './ArrowEngine';

export type FlowchartDirection = 'right' | 'down' | 'left' | 'up';

export function createNextFlowchartNode(
  source: BaseElement,
  allElements: BaseElement[],
  direction: FlowchartDirection,
  defaults?: Partial<StyleDefaults>,
): { node: BaseElement; arrow: BaseElement } {
  const box = getElementBounds(source);
  const gap = 90;
  const nodeW = Math.max(120, box.width);
  const nodeH = Math.max(64, box.height);

  let nx = box.x;
  let ny = box.y;
  if (direction === 'right') nx = box.x + box.width + gap;
  if (direction === 'left') nx = box.x - nodeW - gap;
  if (direction === 'down') ny = box.y + box.height + gap;
  if (direction === 'up') ny = box.y - nodeH - gap;

  const existingBoxes: BoundingBox[] = allElements
    .filter((el) => !el.isDeleted && el.type !== 'arrow' && el.type !== 'line' && el.type !== 'frame')
    .map((el) => expandBounds(getElementBounds(el), 12));

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate: BoundingBox = { x: nx, y: ny, width: nodeW, height: nodeH };
    const collides = existingBoxes.some((b) => boxesIntersect(candidate, b));
    if (!collides) break;
    if (direction === 'right' || direction === 'left') {
      ny += nodeH + 36;
    } else {
      nx += nodeW + 36;
    }
  }

  const nextType =
    source.type === 'rectangle' || source.type === 'ellipse'
      ? source.type
      : 'rectangle';

  const node = createElement(
    {
      type: nextType,
      x: nx,
      y: ny,
      width: nodeW,
      height: nodeH,
      text: 'Krok',
      strokeColor: source.strokeColor,
      backgroundColor: source.backgroundColor,
      fillStyle: source.fillStyle,
    },
    defaults,
  );

  const startCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const endCenter = {
    x: node.x + node.width / 2,
    y: node.y + node.height / 2,
  };

  const arrow = buildConnectedArrow([...allElements, node], startCenter, endCenter, {
    strokeColor: source.strokeColor,
    strokeWidth: source.strokeWidth,
  });

  return { node, arrow };
}
