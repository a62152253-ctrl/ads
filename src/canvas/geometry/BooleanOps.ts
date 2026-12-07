import type { BaseElement, BezierNode, ElementType, Point } from '../core/types';
import { bumpElementVersion, generateElementId, generateSeed } from '../elements/BaseElement';
import { createBezierElement } from '../elements/LinearElement';
import { getPointsBounds } from './Bounds';
import { sampleBezierSegments } from './CurveGeometry';
import { getElementOutlinePolygon, isPointInPolygon } from './ShapeGeometry';

export type BooleanOpMode = 'union' | 'subtract' | 'intersect';

export type MorphTargetType =
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'callout'
  | 'note';

export function computePolygonSignedArea(poly: Point[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export function ensureOrientation(poly: Point[], ccw = true): Point[] {
  const area = computePolygonSignedArea(poly);
  if ((ccw && area < 0) || (!ccw && area > 0)) {
    return [...poly].reverse();
  }
  return poly;
}

function dedupeConsecutive(pts: Point[], eps = 1e-4): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push({ x: p.x, y: p.y });
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= eps) {
      out.pop();
    }
  }
  return out;
}

function getWorldPolygonForBoolean(el: BaseElement): Point[] {
  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length >= 3) {
    return dedupeConsecutive(sampleBezierSegments(el.x, el.y, el.bezierNodes, true, 10));
  }
  return dedupeConsecutive(getElementOutlinePolygon(el));
}

function segmentIntersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
): { pt: Point; tA: number; tB: number } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;

  const qpx = c.x - a.x;
  const qpy = c.y - a.y;
  const tA = (qpx * sY - qpy * sX) / denom;
  const tB = (qpx * rY - qpy * rX) / denom;

  if (tA > 1e-6 && tA < 1 - 1e-6 && tB > 1e-6 && tB < 1 - 1e-6) {
    return {
      pt: { x: a.x + tA * rX, y: a.y + tA * rY },
      tA,
      tB,
    };
  }
  return null;
}

interface PolyNode {
  x: number;
  y: number;
  isIntersect: boolean;
  entry: boolean;
  visited: boolean;
  neighborIndex: number;
  nextIndex: number;
  prevIndex: number;
  alpha: number;
}

function linkPolygonRing(pts: Point[]): PolyNode[] {
  const nodes: PolyNode[] = pts.map((p, idx) => ({
    x: p.x,
    y: p.y,
    isIntersect: false,
    entry: false,
    visited: false,
    neighborIndex: -1,
    nextIndex: (idx + 1) % pts.length,
    prevIndex: (idx - 1 + pts.length) % pts.length,
    alpha: 0,
  }));
  return nodes;
}

function insertNodeSorted(
  ring: PolyNode[],
  edgeStartIdx: number,
  edgeEndIdx: number,
  newNodeIdx: number,
): void {
  let cur = ring[edgeStartIdx].nextIndex;
  const targetAlpha = ring[newNodeIdx].alpha;
  while (cur !== edgeEndIdx && ring[cur].isIntersect && ring[cur].alpha < targetAlpha) {
    cur = ring[cur].nextIndex;
  }
  const prev = ring[cur].prevIndex;
  ring[prev].nextIndex = newNodeIdx;
  ring[newNodeIdx].prevIndex = prev;
  ring[newNodeIdx].nextIndex = cur;
  ring[cur].prevIndex = newNodeIdx;
}

/**
 * Computes Weiler-Atherton / Greiner-Hormann style exact boundary polygons for union, subtract, or intersect.
 */
export function booleanPolygons(
  rawPolyA: Point[],
  rawPolyB: Point[],
  mode: BooleanOpMode,
): Point[][] {
  const polyA = ensureOrientation(dedupeConsecutive(rawPolyA), true);
  const polyB = ensureOrientation(dedupeConsecutive(rawPolyB), true);
  if (polyA.length < 3 || polyB.length < 3) return [];

  // Slightly nudge B by sub-pixel deterministic epsilon when vertex/edge coincident collisions occur
  const nudgeB = polyB.map((p) => ({ x: p.x + 1e-4, y: p.y + 1.3e-4 }));

  const ringA = linkPolygonRing(polyA);
  const ringB = linkPolygonRing(nudgeB);
  const countA = polyA.length;
  const countB = nudgeB.length;

  let intersectCount = 0;
  for (let i = 0; i < countA; i += 1) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % countA];
    const endIdxA = (i + 1) % countA;

    for (let j = 0; j < countB; j += 1) {
      const b1 = nudgeB[j];
      const b2 = nudgeB[(j + 1) % countB];
      const endIdxB = (j + 1) % countB;

      const hit = segmentIntersection(a1, a2, b1, b2);
      if (!hit) continue;

      const idxA = ringA.length;
      const idxB = ringB.length;

      ringA.push({
        x: hit.pt.x,
        y: hit.pt.y,
        isIntersect: true,
        entry: false,
        visited: false,
        neighborIndex: idxB,
        nextIndex: -1,
        prevIndex: -1,
        alpha: hit.tA,
      });

      ringB.push({
        x: hit.pt.x,
        y: hit.pt.y,
        isIntersect: true,
        entry: false,
        visited: false,
        neighborIndex: idxA,
        nextIndex: -1,
        prevIndex: -1,
        alpha: hit.tB,
      });

      insertNodeSorted(ringA, i, endIdxA, idxA);
      insertNodeSorted(ringB, j, endIdxB, idxB);
      intersectCount += 1;
    }
  }

  // Handle non-intersecting cases cleanly
  if (intersectCount === 0) {
    const aInsideB = isPointInPolygon(polyA[0], polyB);
    const bInsideA = isPointInPolygon(polyB[0], polyA);

    if (mode === 'intersect') {
      if (aInsideB) return [polyA];
      if (bInsideA) return [polyB];
      return [];
    }
    if (mode === 'union') {
      if (aInsideB) return [polyB];
      if (bInsideA) return [polyA];
      return [polyA, polyB];
    }
    // subtract: A \ B
    if (aInsideB) return [];
    return [polyA];
  }

  // Mark entry/exit statuses along ringA & ringB depending on boolean operation
  const startInsideB = isPointInPolygon({ x: ringA[0].x, y: ringA[0].y }, nudgeB);
  let statusA = mode === 'union' ? !startInsideB : mode === 'intersect' ? startInsideB : !startInsideB;
  let curA = 0;
  do {
    if (ringA[curA].isIntersect) {
      ringA[curA].entry = statusA;
      statusA = !statusA;
    }
    curA = ringA[curA].nextIndex;
  } while (curA !== 0);

  const startInsideA = isPointInPolygon({ x: ringB[0].x, y: ringB[0].y }, polyA);
  let statusB = mode === 'union' ? !startInsideA : mode === 'intersect' ? startInsideA : !startInsideA;
  let curB = 0;
  do {
    if (ringB[curB].isIntersect) {
      ringB[curB].entry = statusB;
      statusB = !statusB;
    }
    curB = ringB[curB].nextIndex;
  } while (curB !== 0);

  const results: Point[][] = [];

  for (let i = 0; i < ringA.length; i += 1) {
    const startNode = ringA[i];
    if (!startNode.isIntersect || startNode.visited) continue;

    const poly: Point[] = [];
    let onA = true;
    let currentIdx = i;
    let safety = 0;

    while (safety < 4000) {
      safety += 1;
      const ring = onA ? ringA : ringB;
      const node = ring[currentIdx];

      if (poly.length > 0 && onA && currentIdx === i) break;

      node.visited = true;
      if (node.neighborIndex >= 0) {
        (onA ? ringB : ringA)[node.neighborIndex].visited = true;
      }

      poly.push({ x: node.x, y: node.y });

      if (node.isIntersect) {
        if (onA) {
          if (node.entry) {
            currentIdx = node.nextIndex;
          } else {
            onA = false;
            currentIdx = node.neighborIndex;
            const bNode = ringB[currentIdx];
            currentIdx = mode === 'subtract' ? bNode.prevIndex : bNode.nextIndex;
          }
        } else {
          const goForwardOnB = mode !== 'subtract';
          if (node.entry) {
            currentIdx = goForwardOnB ? node.nextIndex : node.prevIndex;
          } else {
            onA = true;
            currentIdx = ringA[node.neighborIndex].nextIndex;
          }
        }
      } else {
        currentIdx =
          !onA && mode === 'subtract' ? node.prevIndex : node.nextIndex;
      }

      if (onA && currentIdx === i) break;
    }

    const cleaned = dedupeConsecutive(poly, 0.5);
    if (cleaned.length >= 3 && Math.abs(computePolygonSignedArea(cleaned)) > 8) {
      results.push(cleaned);
    }
  }

  return results;
}

export function polygonToBezierElement(
  vertices: Point[],
  template: BaseElement,
): BaseElement {
  const origin = vertices[0];
  const bounds = getPointsBounds(vertices);
  const nodes: BezierNode[] = vertices.map((v) => ({
    x: v.x - origin.x,
    y: v.y - origin.y,
    inX: 0,
    inY: 0,
    outX: 0,
    outY: 0,
  }));

  return createBezierElement({
    type: 'bezier',
    x: origin.x,
    y: origin.y,
    width: bounds.width,
    height: bounds.height,
    strokeColor: template.strokeColor,
    backgroundColor: template.backgroundColor,
    fillStyle: template.fillStyle,
    strokeWidth: template.strokeWidth,
    strokeStyle: template.strokeStyle,
    roughness: template.roughness,
    opacity: template.opacity,
    text: template.text,
    bezierNodes: nodes,
    closed: true,
    frameId: template.frameId,
  });
}

export function convertElementToBezier(el: BaseElement): BaseElement | null {
  if (el.isDeleted || el.type === 'bezier') return null;
  const poly = getWorldPolygonForBoolean(el);
  if (poly.length < 3) return null;
  return {
    ...polygonToBezierElement(poly, el),
    id: generateElementId(),
    seed: generateSeed(),
  };
}

export function morphShapeElement(
  el: BaseElement,
  targetType: MorphTargetType,
): BaseElement {
  const patch: Partial<BaseElement> = {
    type: targetType as ElementType,
    angle: el.angle,
  };
  if (targetType === 'polygon' && !el.polygonSides) {
    patch.polygonSides = 6;
  } else if (targetType === 'star') {
    patch.polygonSides = el.polygonSides ?? 5;
    patch.starInnerRatio = el.starInnerRatio ?? 0.44;
  } else if (targetType === 'callout' && !el.tailPoint) {
    patch.tailPoint = { x: Math.max(24, el.width * 0.25), y: el.height + 30 };
  } else if (targetType === 'note' && el.backgroundColor === 'transparent') {
    patch.backgroundColor = '#fef08a';
    patch.fillStyle = 'solid';
  }
  return bumpElementVersion({ ...el, ...patch });
}

export function booleanCombineElements(
  allElements: BaseElement[],
  idA: string,
  idB: string,
  mode: BooleanOpMode,
): { nextElements: BaseElement[]; createdIds: string[] } {
  const elA = allElements.find((e) => e.id === idA && !e.isDeleted);
  const elB = allElements.find((e) => e.id === idB && !e.isDeleted);
  if (!elA || !elB) {
    return { nextElements: allElements, createdIds: [] };
  }

  const polyA = getWorldPolygonForBoolean(elA);
  const polyB = getWorldPolygonForBoolean(elB);
  const outPolys = booleanPolygons(polyA, polyB, mode);
  if (outPolys.length === 0) {
    return { nextElements: allElements, createdIds: [] };
  }

  const created = outPolys.map((poly) => polygonToBezierElement(poly, elA));
  const nextElements = allElements
    .filter((e) => e.id !== elA.id && e.id !== elB.id)
    .concat(created);

  return {
    nextElements,
    createdIds: created.map((c) => c.id),
  };
}
