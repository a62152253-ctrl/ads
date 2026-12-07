import type { BaseElement, BoundingBox, Point } from '../core/types';
import { boundsCenter, expandBounds, getElementBounds } from '../geometry/Bounds';
import { boxContainsPoint, lineIntersectsBox } from '../geometry/Intersections';
import { computeOrthogonalPoints } from '../geometry/LinearGeometry';

type FaceNormal = 'top' | 'right' | 'bottom' | 'left';

function detectFaceNormal(target: BaseElement, point: Point): FaceNormal {
  const box = getElementBounds(target);
  const center = boundsCenter(box);
  const dx = (point.x - center.x) / Math.max(1, box.width / 2);
  const dy = (point.y - center.y) / Math.max(1, box.height / 2);

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'bottom' : 'top';
}

function offsetFromNormal(p: Point, normal: FaceNormal, stub = 20): Point {
  if (normal === 'left') return { x: p.x - stub, y: p.y };
  if (normal === 'right') return { x: p.x + stub, y: p.y };
  if (normal === 'top') return { x: p.x, y: p.y - stub };
  return { x: p.x, y: p.y + stub };
}

export function routeElbowPoints(
  start: Point,
  end: Point,
  startTarget?: BaseElement,
  endTarget?: BaseElement,
): Point[] {
  if (!startTarget && !endTarget) {
    return computeOrthogonalPoints(start, end);
  }

  const startNormal = startTarget ? detectFaceNormal(startTarget, start) : null;
  const endNormal = endTarget ? detectFaceNormal(endTarget, end) : null;

  const p1 = startNormal ? offsetFromNormal(start, startNormal, 22) : start;
  const p2 = endNormal ? offsetFromNormal(end, endNormal, 22) : end;

  const startDir =
    startNormal === 'left' || startNormal === 'right'
      ? 'horizontal'
      : startNormal === 'top' || startNormal === 'bottom'
        ? 'vertical'
        : undefined;

  const mid = computeOrthogonalPoints(p1, p2, startDir);
  const combined: Point[] = [];
  if (startNormal) combined.push(start);
  for (const pt of mid) combined.push(pt);
  if (endNormal) combined.push(end);

  // Deduplicate adjacent identical points
  const deduped: Point[] = [];
  for (const pt of combined) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.5) {
      deduped.push(pt);
    }
  }
  return deduped;
}

function segmentBlockedByObstacles(
  a: Point,
  b: Point,
  obstacles: BoundingBox[],
): boolean {
  for (const box of obstacles) {
    if (lineIntersectsBox(a, b, box)) return true;
  }
  return false;
}

interface HeapNode {
  k: string;
  ix: number;
  iy: number;
  d: number;
}

function heapPush(heap: HeapNode[], item: HeapNode): void {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].d <= heap[i].d) break;
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function heapPop(heap: HeapNode[]): HeapNode | undefined {
  if (heap.length === 0) return undefined;
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const n = heap.length;
    while (true) {
      let smallest = i;
      const l = i * 2 + 1;
      const r = i * 2 + 2;
      if (l < n && heap[l].d < heap[smallest].d) smallest = l;
      if (r < n && heap[r].d < heap[smallest].d) smallest = r;
      if (smallest === i) break;
      const tmp = heap[i];
      heap[i] = heap[smallest];
      heap[smallest] = tmp;
      i = smallest;
    }
  }
  return top;
}

export function routeObstacleAvoidingElbow(
  start: Point,
  end: Point,
  startTarget?: BaseElement,
  endTarget?: BaseElement,
  allElements: BaseElement[] = [],
  stubDistance = 24,
): Point[] {
  const basePath = routeElbowPoints(start, end, startTarget, endTarget);
  const startNormal = startTarget ? detectFaceNormal(startTarget, start) : null;
  const endNormal = endTarget ? detectFaceNormal(endTarget, end) : null;
  const p1 = startNormal ? offsetFromNormal(start, startNormal, stubDistance) : start;
  const p2 = endNormal ? offsetFromNormal(end, endNormal, stubDistance) : end;

  const obstacles: BoundingBox[] = [];
  for (const el of allElements) {
    if (
      el.isDeleted ||
      el.id === startTarget?.id ||
      el.id === endTarget?.id ||
      el.type === 'arrow' ||
      el.type === 'line' ||
      el.type === 'frame'
    ) {
      continue;
    }
    const rawBox = getElementBounds(el);
    const expanded = expandBounds(rawBox, 20);
    if (!boxContainsPoint(expanded, p1) && !boxContainsPoint(expanded, p2)) {
      obstacles.push(expanded);
    } else if (!boxContainsPoint(rawBox, p1) && !boxContainsPoint(rawBox, p2)) {
      obstacles.push(rawBox);
    }
  }

  let baseClear = true;
  for (let i = 0; i < basePath.length - 1; i++) {
    if (segmentBlockedByObstacles(basePath[i], basePath[i + 1], obstacles)) {
      baseClear = false;
      break;
    }
  }
  if (baseClear || obstacles.length === 0) {
    return basePath;
  }

  // Hanan grid coordinates
  const xs = new Set<number>([p1.x, p2.x, (p1.x + p2.x) / 2]);
  const ys = new Set<number>([p1.y, p2.y, (p1.y + p2.y) / 2]);
  for (const box of obstacles) {
    xs.add(box.x - 4);
    xs.add(box.x + box.width + 4);
    ys.add(box.y - 4);
    ys.add(box.y + box.height + 4);
  }
  const sortedX = Array.from(xs).sort((a, b) => a - b);
  const sortedY = Array.from(ys).sort((a, b) => a - b);

  const xi = (x: number) => sortedX.indexOf(x);
  const yi = (y: number) => sortedY.indexOf(y);
  const startKey = `${xi(p1.x)},${yi(p1.y)}`;
  const endKey = `${xi(p2.x)},${yi(p2.y)}`;

  const dist = new Map<string, number>([[startKey, 0]]);
  const prev = new Map<string, string>();
  const visited = new Set<string>();
  const queue: HeapNode[] = [
    { k: startKey, ix: xi(p1.x), iy: yi(p1.y), d: 0 },
  ];

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let found = false;
  let guard = 0;
  while (queue.length > 0 && guard++ < 4000) {
    const cur = heapPop(queue)!;
    if (visited.has(cur.k)) continue;
    visited.add(cur.k);
    if (cur.k === endKey) {
      found = true;
      break;
    }

    const ptA = { x: sortedX[cur.ix], y: sortedY[cur.iy] };
    for (const [dx, dy] of dirs) {
      const nx = cur.ix + dx;
      const ny = cur.iy + dy;
      if (nx < 0 || ny < 0 || nx >= sortedX.length || ny >= sortedY.length) continue;
      const nk = `${nx},${ny}`;
      if (visited.has(nk)) continue;
      const ptB = { x: sortedX[nx], y: sortedY[ny] };
      if (segmentBlockedByObstacles(ptA, ptB, obstacles)) continue;
      const stepCost = Math.abs(ptB.x - ptA.x) + Math.abs(ptB.y - ptA.y);
      const nextDist = cur.d + stepCost;
      if (nextDist < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nextDist);
        prev.set(nk, cur.k);
        heapPush(queue, { k: nk, ix: nx, iy: ny, d: nextDist });
      }
    }
  }

  if (!found) return basePath;

  const gridPts: Point[] = [];
  let trace: string | undefined = endKey;
  while (trace) {
    const [sx, sy] = trace.split(',').map(Number);
    gridPts.unshift({ x: sortedX[sx], y: sortedY[sy] });
    trace = prev.get(trace);
  }

  const full: Point[] = [];
  if (startNormal) full.push(start);
  for (const pt of gridPts) full.push(pt);
  if (endNormal) full.push(end);

  // Collinear reduction
  const simplified: Point[] = [];
  for (const pt of full) {
    if (simplified.length >= 2) {
      const a = simplified[simplified.length - 2];
      const b = simplified[simplified.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - pt.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - pt.y) < 0.5;
      if (sameX || sameY) {
        simplified[simplified.length - 1] = pt;
        continue;
      }
    }
    simplified.push(pt);
  }
  return simplified.length >= 2 ? simplified : basePath;
}

export interface ConnectorCrossing {
  x: number;
  y: number;
  edgeAId: string;
  edgeBId: string;
}

export function detectConnectorIntersections(
  elements: BaseElement[],
): ConnectorCrossing[] {
  const connectors = elements.filter(
    (e) => !e.isDeleted && (e.type === 'arrow' || e.type === 'line') && (e.points?.length ?? 0) >= 2,
  );
  const crossings: ConnectorCrossing[] = [];

  for (let i = 0; i < connectors.length; i++) {
    const a = connectors[i];
    for (let j = i + 1; j < connectors.length; j++) {
      const b = connectors[j];
      // Skip sharing endpoint nodes so star hubs don't false-trigger crossings
      if (
        (a.startBinding?.elementId &&
          (a.startBinding.elementId === b.startBinding?.elementId ||
            a.startBinding.elementId === b.endBinding?.elementId)) ||
        (a.endBinding?.elementId &&
          (a.endBinding.elementId === b.startBinding?.elementId ||
            a.endBinding.elementId === b.endBinding?.elementId))
      ) {
        continue;
      }

      const ptsA = a.points ?? [];
      const ptsB = b.points ?? [];
      for (let sa = 0; sa < ptsA.length - 1; sa++) {
        const a1 = { x: a.x + ptsA[sa].x, y: a.y + ptsA[sa].y };
        const a2 = { x: a.x + ptsA[sa + 1].x, y: a.y + ptsA[sa + 1].y };
        for (let sb = 0; sb < ptsB.length - 1; sb++) {
          const b1 = { x: b.x + ptsB[sb].x, y: b.y + ptsB[sb].y };
          const b2 = { x: b.x + ptsB[sb + 1].x, y: b.y + ptsB[sb + 1].y };

          const denom = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
          if (Math.abs(denom) < 0.001) continue;
          const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / denom;
          const u = -((a1.x - a2.x) * (a1.y - b1.y) - (a1.y - a2.y) * (a1.x - b1.x)) / denom;
          if (t > 0.08 && t < 0.92 && u > 0.08 && u < 0.92) {
            crossings.push({
              x: Math.round(a1.x + t * (a2.x - a1.x)),
              y: Math.round(a1.y + t * (a2.y - a1.y)),
              edgeAId: a.id,
              edgeBId: b.id,
            });
          }
        }
      }
    }
  }
  return crossings;
}

export function routeMultiChannelConnectors(
  elements: BaseElement[],
  laneStep = 14,
): BaseElement[] {
  const elbowArrows = elements.filter(
    (e) => !e.isDeleted && e.type === 'arrow' && e.elbowed && (e.points?.length ?? 0) >= 4,
  );
  if (elbowArrows.length < 2) return elements;

  const hLanes = new Map<number, string[]>();
  const vLanes = new Map<number, string[]>();

  for (const edge of elbowArrows) {
    const pts = edge.points ?? [];
    for (let i = 1; i < pts.length - 2; i++) {
      const pA = { x: edge.x + pts[i].x, y: edge.y + pts[i].y };
      const pB = { x: edge.x + pts[i + 1].x, y: edge.y + pts[i + 1].y };
      if (Math.abs(pA.y - pB.y) < 1 && Math.abs(pA.x - pB.x) > 12) {
        const key = Math.round(pA.y / 6) * 6;
        const list = hLanes.get(key) ?? [];
        if (!list.includes(edge.id)) list.push(edge.id);
        hLanes.set(key, list);
      } else if (Math.abs(pA.x - pB.x) < 1 && Math.abs(pA.y - pB.y) > 12) {
        const key = Math.round(pA.x / 6) * 6;
        const list = vLanes.get(key) ?? [];
        if (!list.includes(edge.id)) list.push(edge.id);
        vLanes.set(key, list);
      }
    }
  }

  return elements.map((el) => {
    if (el.isDeleted || el.type !== 'arrow' || !el.elbowed || !el.points || el.points.length < 4) {
      return el;
    }
    const nextPts = el.points.map((p) => ({ ...p }));
    let modified = false;

    for (let i = 1; i < nextPts.length - 2; i++) {
      const pA = { x: el.x + nextPts[i].x, y: el.y + nextPts[i].y };
      const pB = { x: el.x + nextPts[i + 1].x, y: el.y + nextPts[i + 1].y };

      if (Math.abs(pA.y - pB.y) < 1 && Math.abs(pA.x - pB.x) > 12) {
        const key = Math.round(pA.y / 6) * 6;
        const group = hLanes.get(key);
        if (group && group.length > 1) {
          const rank = group.indexOf(el.id);
          const offset = (rank - (group.length - 1) / 2) * laneStep;
          if (Math.abs(offset) > 0.5) {
            nextPts[i].y += offset;
            nextPts[i + 1].y += offset;
            modified = true;
          }
        }
      } else if (Math.abs(pA.x - pB.x) < 1 && Math.abs(pA.y - pB.y) > 12) {
        const key = Math.round(pA.x / 6) * 6;
        const group = vLanes.get(key);
        if (group && group.length > 1) {
          const rank = group.indexOf(el.id);
          const offset = (rank - (group.length - 1) / 2) * laneStep;
          if (Math.abs(offset) > 0.5) {
            nextPts[i].x += offset;
            nextPts[i + 1].x += offset;
            modified = true;
          }
        }
      }
    }

    return modified ? { ...el, points: nextPts, version: el.version + 1 } : el;
  });
}

export function computeOptimalEdgeLabelPosition(
  points: Point[],
  originX: number,
  originY: number,
  obstacles: BoundingBox[] = [],
): Point {
  if (points.length === 0) return { x: originX, y: originY };
  if (points.length === 1) return { x: originX + points[0].x, y: originY + points[0].y };

  let bestMid: Point = {
    x: originX + (points[0].x + points[points.length - 1].x) / 2,
    y: originY + (points[0].y + points[points.length - 1].y) / 2,
  };
  let bestScore = -Infinity;

  for (let i = 0; i < points.length - 1; i++) {
    const a = { x: originX + points[i].x, y: originY + points[i].y };
    const b = { x: originX + points[i + 1].x, y: originY + points[i + 1].y };
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (const t of [0.5, 0.35, 0.65]) {
      const pt = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const blocked = obstacles.some((box) => boxContainsPoint(expandBounds(box, 12), pt));
      const endBonus = i === 0 || i === points.length - 2 ? 4 : 10;
      const tPenalty = Math.abs(t - 0.5) * 40;
      const score = len + endBonus - tPenalty - (blocked ? 2000 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestMid = pt;
      }
    }
  }
  return bestMid;
}

/**
 * Computes collision-free label anchor positions (`customData.labelAnchor`) across all labeled arrows,
 * ensuring labels sit on open segments away from node boxes and never pile on top of other arrow labels.
 */
export function computeCollisionFreeEdgeLabels(elements: BaseElement[]): BaseElement[] {
  const nodeBoxes: BoundingBox[] = elements
    .filter(
      (e) =>
        !e.isDeleted &&
        e.type !== 'frame' &&
        e.type !== 'arrow' &&
        e.type !== 'line' &&
        e.type !== 'bezier' &&
        !(e.customData && typeof e.customData === 'object' && (e.customData as { chartPrimitive?: unknown }).chartPrimitive),
    )
    .map((e) => expandBounds(getElementBounds(e), 12));

  const placedLabelBoxes: BoundingBox[] = [];

  const boxesOverlap = (a: BoundingBox, b: BoundingBox): boolean =>
    !(
      a.x + a.width + 6 <= b.x ||
      b.x + b.width + 6 <= a.x ||
      a.y + a.height + 6 <= b.y ||
      b.y + b.height + 6 <= a.y
    );

  return elements.map((el) => {
    if (el.isDeleted || (el.type !== 'arrow' && el.type !== 'line') || !el.text?.trim() || !el.points || el.points.length < 2) {
      return el;
    }

    const labelW = Math.max(44, Math.min(220, el.text.trim().length * 7.2 + 18));
    const labelH = 22;

    let bestPt: Point | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < el.points.length - 1; i++) {
      const a = { x: el.x + el.points[i].x, y: el.y + el.points[i].y };
      const b = { x: el.x + el.points[i + 1].x, y: el.y + el.points[i + 1].y };
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 16) continue;
      const isHoriz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);

      for (const t of [0.5, 0.34, 0.66, 0.22, 0.78]) {
        const base = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        for (const shift of [0, -16, 16, -28, 28]) {
          const cand = isHoriz
            ? { x: base.x, y: base.y + shift }
            : { x: base.x + shift, y: base.y };
          const candBox: BoundingBox = {
            x: cand.x - labelW / 2,
            y: cand.y - labelH / 2,
            width: labelW,
            height: labelH,
          };
          const hitsNode = nodeBoxes.some((nb) => boxesOverlap(candBox, nb));
          const hitsLabel = placedLabelBoxes.some((lb) => boxesOverlap(candBox, lb));
          const score =
            len -
            Math.abs(t - 0.5) * 60 -
            Math.abs(shift) * 2.2 -
            (hitsNode ? 3000 : 0) -
            (hitsLabel ? 2200 : 0);
          if (score > bestScore) {
            bestScore = score;
            bestPt = cand;
          }
        }
      }
    }

    if (!bestPt) {
      bestPt = computeOptimalEdgeLabelPosition(el.points, el.x, el.y, nodeBoxes);
    }
    placedLabelBoxes.push({
      x: bestPt.x - labelW / 2,
      y: bestPt.y - labelH / 2,
      width: labelW,
      height: labelH,
    });

    return {
      ...el,
      customData: {
        ...(el.customData ?? {}),
        labelAnchor: { x: Math.round(bestPt.x), y: Math.round(bestPt.y) },
      },
    };
  });
}
