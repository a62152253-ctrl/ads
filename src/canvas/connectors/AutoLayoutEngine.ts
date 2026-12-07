import { syncBoundArrows } from './ArrowBinding';
import type { BaseElement, BoundingBox } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { boundsCenter, getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { translateElement } from '../geometry/TransformGeometry';

export type AutoLayoutDirection =
  | 'LR'
  | 'TD'
  | 'RL'
  | 'BT'
  | 'grid'
  | 'tree'
  | 'radial'
  | 'mindmap'
  | 'swimlane'
  | 'org_tree'
  | 'force';

export interface AutoLayoutOptions {
  direction?: AutoLayoutDirection;
  gapX?: number;
  gapY?: number;
  resizeFrames?: boolean;
}

interface LayoutNode {
  el: BaseElement;
  box: BoundingBox;
}

/**
 * Arranges connected diagrams and groups using layered hierarchical Sugiyama-style placement,
 * barycenter crossing minimization, tree ordering, or compact grid packing, then re-routes bound arrows.
 */
export function autoLayoutElements(
  allElements: BaseElement[],
  targetIds?: string[],
  options: AutoLayoutOptions = {},
): BaseElement[] {
  const dir = options.direction ?? 'LR';
  if (
    dir === 'radial' ||
    dir === 'mindmap' ||
    dir === 'swimlane' ||
    dir === 'org_tree' ||
    dir === 'force'
  ) {
    return runExtendedLayoutMode(allElements, targetIds, { ...options, direction: dir });
  }
  const gapX = Math.max(32, options.gapX ?? 76);
  const gapY = Math.max(28, options.gapY ?? 64);

  const active = allElements.filter((el) => !el.isDeleted);
  const filterSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;

  const isConnector = (el: BaseElement) =>
    el.type === 'arrow' || el.type === 'line' || el.type === 'bezier';

  const candidates = active.filter(
    (el) =>
      el.type !== 'frame'
      && !isConnector(el)
      && !el.locked
      && (!filterSet || filterSet.has(el.id)),
  );

  if (candidates.length === 0) return allElements;

  const anchorBox = getGroupBounds(candidates) ?? { x: 100, y: 100, width: 200, height: 120 };
  const originX = anchorBox.x;
  const originY = anchorBox.y;

  const nodeMap = new Map<string, LayoutNode>();
  for (const el of candidates) {
    nodeMap.set(el.id, { el, box: getElementBounds(el) });
  }

  // Extract directed graph edges among candidate nodes from bound arrows/lines
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const id of nodeMap.keys()) {
    outgoing.set(id, []);
    incoming.set(id, []);
    inDegree.set(id, 0);
  }

  for (const el of active) {
    if (!isConnector(el)) continue;
    const fromId = el.startBinding?.elementId;
    const toId = el.endBinding?.elementId;
    if (fromId && toId && fromId !== toId && nodeMap.has(fromId) && nodeMap.has(toId)) {
      outgoing.get(fromId)!.push(toId);
      incoming.get(toId)!.push(fromId);
      inDegree.set(toId, (inDegree.get(toId) ?? 0) + 1);
    }
  }

  const targetCoords = new Map<string, { x: number; y: number }>();

  if (dir === 'grid') {
    const cols = Math.max(1, Math.ceil(Math.sqrt(candidates.length)));
    const sorted = [...candidates].sort((a, b) => {
      const ba = nodeMap.get(a.id)!.box;
      const bb = nodeMap.get(b.id)!.box;
      const rowDiff = Math.round((ba.y - bb.y) / 80);
      return rowDiff !== 0 ? ba.y - bb.y : ba.x - bb.x;
    });

    const rowHeights: number[] = [];
    const colWidths: number[] = [];
    sorted.forEach((el, idx) => {
      const b = nodeMap.get(el.id)!.box;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      colWidths[col] = Math.max(colWidths[col] ?? 0, b.width);
      rowHeights[row] = Math.max(rowHeights[row] ?? 0, b.height);
    });

    const colOffsets: number[] = [originX];
    for (let c = 1; c < cols; c += 1) {
      colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + gapX;
    }
    const rowOffsets: number[] = [originY];
    for (let r = 1; r < rowHeights.length; r += 1) {
      rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + gapY;
    }

    sorted.forEach((el, idx) => {
      const b = nodeMap.get(el.id)!.box;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      targetCoords.set(el.id, {
        x: colOffsets[col] + (colWidths[col] - b.width) / 2,
        y: rowOffsets[row] + (rowHeights[row] - b.height) / 2,
      });
    });
  } else {
    // Hierarchical Longest-Path Layering (handles DAGs cleanly and breaks cycles gracefully)
    const layerOf = new Map<string, number>();
    const visitState = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done

    const roots = candidates
      .map((c) => c.id)
      .filter((id) => (inDegree.get(id) ?? 0) === 0);
    const orderedIds = [
      ...roots,
      ...candidates.map((c) => c.id).filter((id) => !roots.includes(id)),
    ];

    const dfsLayer = (id: string): number => {
      const state = visitState.get(id) ?? 0;
      if (state === 2) return layerOf.get(id) ?? 0;
      if (state === 1) return layerOf.get(id) ?? 0; // Break cycle cleanly
      visitState.set(id, 1);

      let maxParentLayer = -1;
      for (const pId of incoming.get(id) ?? []) {
        if ((visitState.get(pId) ?? 0) === 1) continue; // Ignore back-edge
        maxParentLayer = Math.max(maxParentLayer, dfsLayer(pId));
      }
      const myLayer = maxParentLayer + 1;
      layerOf.set(id, myLayer);
      visitState.set(id, 2);
      return myLayer;
    };

    for (const id of orderedIds) {
      dfsLayer(id);
    }

    // Group into layers
    let maxLayer = 0;
    const layers = new Map<number, string[]>();
    for (const el of candidates) {
      const l = layerOf.get(el.id) ?? 0;
      maxLayer = Math.max(maxLayer, l);
      const bucket = layers.get(l) ?? [];
      bucket.push(el.id);
      layers.set(l, bucket);
    }

    // Seed initial order in layer 0 from existing coordinate geometry
    const isHorizontal = dir === 'LR' || dir === 'RL' || dir === 'tree';
    for (let l = 0; l <= maxLayer; l += 1) {
      const arr = layers.get(l);
      if (!arr) continue;
      arr.sort((a, b) => {
        const ba = nodeMap.get(a)!.box;
        const bb = nodeMap.get(b)!.box;
        return isHorizontal ? ba.y - bb.y : ba.x - bb.x;
      });
    }

    // Two barycenter sweeps to minimize edge crossings
    const indexInLayer = new Map<string, number>();
    const refreshIndices = () => {
      for (let l = 0; l <= maxLayer; l += 1) {
        (layers.get(l) ?? []).forEach((id, idx) => indexInLayer.set(id, idx));
      }
    };
    refreshIndices();

    for (let sweep = 0; sweep < 2; sweep += 1) {
      for (let l = 1; l <= maxLayer; l += 1) {
        const arr = layers.get(l);
        if (!arr || arr.length <= 1) continue;
        arr.sort((a, b) => {
          const pa = incoming.get(a) ?? [];
          const pb = incoming.get(b) ?? [];
          const avgA = pa.length > 0
            ? pa.reduce((s, p) => s + (indexInLayer.get(p) ?? 0), 0) / pa.length
            : (indexInLayer.get(a) ?? 0);
          const avgB = pb.length > 0
            ? pb.reduce((s, p) => s + (indexInLayer.get(p) ?? 0), 0) / pb.length
            : (indexInLayer.get(b) ?? 0);
          return avgA - avgB;
        });
      }
      refreshIndices();

      for (let l = maxLayer - 1; l >= 0; l -= 1) {
        const arr = layers.get(l);
        if (!arr || arr.length <= 1) continue;
        arr.sort((a, b) => {
          const ca = outgoing.get(a) ?? [];
          const cb = outgoing.get(b) ?? [];
          const avgA = ca.length > 0
            ? ca.reduce((s, c) => s + (indexInLayer.get(c) ?? 0), 0) / ca.length
            : (indexInLayer.get(a) ?? 0);
          const avgB = cb.length > 0
            ? cb.reduce((s, c) => s + (indexInLayer.get(c) ?? 0), 0) / cb.length
            : (indexInLayer.get(b) ?? 0);
          return avgA - avgB;
        });
      }
      refreshIndices();
    }

    // Compute per-layer thickness & total cross-axis span to center layers neatly
    const layerIndices = Array.from({ length: maxLayer + 1 }, (_, i) => i).filter(
      (i) => (layers.get(i)?.length ?? 0) > 0,
    );
    const orderedLayerSeq =
      dir === 'RL' || dir === 'BT' ? [...layerIndices].reverse() : layerIndices;

    const primarySize = new Map<number, number>();
    const crossSpan = new Map<number, number>();
    let maxCrossSpan = 0;

    for (const l of orderedLayerSeq) {
      const ids = layers.get(l) ?? [];
      let maxPrim = 0;
      let totalCross = 0;
      ids.forEach((id, idx) => {
        const b = nodeMap.get(id)!.box;
        if (isHorizontal) {
          maxPrim = Math.max(maxPrim, b.width);
          totalCross += b.height + (idx > 0 ? gapY : 0);
        } else {
          maxPrim = Math.max(maxPrim, b.height);
          totalCross += b.width + (idx > 0 ? gapX : 0);
        }
      });
      primarySize.set(l, maxPrim);
      crossSpan.set(l, totalCross);
      maxCrossSpan = Math.max(maxCrossSpan, totalCross);
    }

    let cursorPrimary = isHorizontal ? originX : originY;
    for (const l of orderedLayerSeq) {
      const ids = layers.get(l) ?? [];
      const pMax = primarySize.get(l) ?? 120;
      const cSpan = crossSpan.get(l) ?? 0;
      let cursorCross = (isHorizontal ? originY : originX) + (maxCrossSpan - cSpan) / 2;

      for (const id of ids) {
        const b = nodeMap.get(id)!.box;
        if (isHorizontal) {
          targetCoords.set(id, {
            x: Math.round(cursorPrimary + (pMax - b.width) / 2),
            y: Math.round(cursorCross),
          });
          cursorCross += b.height + gapY;
        } else {
          targetCoords.set(id, {
            x: Math.round(cursorCross),
            y: Math.round(cursorPrimary + (pMax - b.height) / 2),
          });
          cursorCross += b.width + gapX;
        }
      }
      cursorPrimary += pMax + (isHorizontal ? gapX : gapY);
    }
  }

  const movedIds = new Set<string>();
  let nextElements = allElements.map((el) => {
    const dest = targetCoords.get(el.id);
    if (!dest) return el;
    const b = nodeMap.get(el.id)!.box;
    const dx = dest.x - b.x;
    const dy = dest.y - b.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return el;
    movedIds.add(el.id);
    return translateElement(el, dx, dy);
  });

  if (movedIds.size > 0) {
    nextElements = syncBoundArrows(nextElements, movedIds);
  }

  // Optionally resize any frames whose children moved so frame encloses them with padding
  if (options.resizeFrames !== false && movedIds.size > 0) {
    nextElements = nextElements.map((el) => {
      if (el.isDeleted || el.type !== 'frame') return el;
      const children = nextElements.filter(
        (c) => !c.isDeleted && c.frameId === el.id && c.type !== 'frame',
      );
      if (children.length === 0 || !children.some((c) => movedIds.has(c.id))) return el;
      const box = getGroupBounds(children);
      if (!box) return el;
      const pad = 28;
      return bumpElementVersion({
        ...el,
        x: Math.round(box.x - pad),
        y: Math.round(box.y - pad - 12),
        width: Math.round(box.width + pad * 2),
        height: Math.round(box.height + pad * 2 + 12),
      });
    });
  }

  return nextElements;
}

/**
 * Resolves bounding-box collisions among shapes by nudging overlapping neighbors apart while preserving flow order.
 */
export function resolveElementOverlaps(
  allElements: BaseElement[],
  targetIds?: string[],
  minGap = 28,
): BaseElement[] {
  const active = allElements.filter((el) => !el.isDeleted);
  const filterSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
  const shapes = active
    .filter(
      (el) =>
        el.type !== 'frame'
        && el.type !== 'arrow'
        && el.type !== 'line'
        && el.type !== 'bezier'
        && !el.locked
        && !(el.customData && typeof el.customData === 'object' && (el.customData as { chartPrimitive?: unknown }).chartPrimitive)
        && (!filterSet || filterSet.has(el.id)),
    )
    .map((el) => ({ el, box: getElementBounds(el) }))
    .sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);

  if (shapes.length < 2) return allElements;

  const shifts = new Map<string, { dx: number; dy: number }>();
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i < shapes.length; i += 1) {
      for (let j = i + 1; j < shapes.length; j += 1) {
        const a = shapes[i].box;
        const b = shapes[j].box;
        const ox = Math.min(a.x + a.width + minGap, b.x + b.width + minGap) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.height + minGap, b.y + b.height + minGap) - Math.max(a.y, b.y);
        if (ox > 0 && oy > 0) {
          const moveX = ox <= oy;
          const dx = moveX ? ox : 0;
          const dy = moveX ? 0 : oy;
          b.x += dx;
          b.y += dy;
          const prev = shifts.get(shapes[j].el.id) ?? { dx: 0, dy: 0 };
          shifts.set(shapes[j].el.id, { dx: prev.dx + dx, dy: prev.dy + dy });
        }
      }
    }
  }

  if (shifts.size === 0) return allElements;
  const movedIds = new Set(shifts.keys());
  const next = allElements.map((el) => {
    const s = shifts.get(el.id);
    return s ? translateElement(el, s.dx, s.dy) : el;
  });
  return syncBoundArrows(next, movedIds);
}

function runExtendedLayoutMode(
  allElements: BaseElement[],
  targetIds: string[] | undefined,
  options: AutoLayoutOptions & { direction: 'radial' | 'mindmap' | 'swimlane' | 'org_tree' | 'force' },
): BaseElement[] {
  const active = allElements.filter((el) => !el.isDeleted);
  const filterSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
  const isConnector = (el: BaseElement) =>
    el.type === 'arrow' || el.type === 'line' || el.type === 'bezier';

  const candidates = active.filter(
    (el) =>
      el.type !== 'frame' &&
      !isConnector(el) &&
      !el.locked &&
      (!filterSet || filterSet.has(el.id)),
  );
  if (candidates.length === 0) return allElements;

  const nodeIds = new Set(candidates.map((c) => c.id));
  const nodeMap = new Map<string, LayoutNode>(
    candidates.map((el) => [el.id, { el, box: getElementBounds(el) }]),
  );

  // Build adjacency and roots
  const outEdges = new Map<string, string[]>();
  const inCount = new Map<string, number>();
  for (const id of nodeIds) {
    outEdges.set(id, []);
    inCount.set(id, 0);
  }
  for (const el of active) {
    if (!isConnector(el)) continue;
    const fromId = el.startBinding?.elementId;
    const toId = el.endBinding?.elementId;
    if (fromId && toId && fromId !== toId && nodeIds.has(fromId) && nodeIds.has(toId)) {
      outEdges.get(fromId)!.push(toId);
      inCount.set(toId, (inCount.get(toId) ?? 0) + 1);
    }
  }

  const gapX = Math.max(36, options.gapX ?? 76);
  const gapY = Math.max(32, options.gapY ?? 64);

  const origBounds = getGroupBounds(candidates)!;
  const originCenter = boundsCenter(origBounds);

  const targetCoords = new Map<string, { x: number; y: number }>();

  if (options.direction === 'radial') {
    const roots = candidates.filter((c) => (inCount.get(c.id) ?? 0) === 0);
    const rootId = (roots[0] ?? candidates[0]).id;
    const depth = new Map<string, number>([[rootId, 0]]);
    const queue = [rootId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const d = depth.get(cur) ?? 0;
      for (const nxt of outEdges.get(cur) ?? []) {
        if (!depth.has(nxt)) {
          depth.set(nxt, d + 1);
          queue.push(nxt);
        }
      }
    }
    for (const c of candidates) {
      if (!depth.has(c.id)) depth.set(c.id, 1);
    }

    const rings = new Map<number, string[]>();
    for (const [id, d] of depth.entries()) {
      const list = rings.get(d) ?? [];
      list.push(id);
      rings.set(d, list);
    }

    const ringSpacing = Math.max(210, gapX + 150);
    for (const [ringIdx, ids] of rings.entries()) {
      if (ringIdx === 0 && ids.length === 1) {
        const node = nodeMap.get(ids[0])!;
        targetCoords.set(ids[0], {
          x: Math.round(originCenter.x - node.box.width / 2),
          y: Math.round(originCenter.y - node.box.height / 2),
        });
        continue;
      }
      const radius = ringIdx * ringSpacing;
      ids.forEach((id, i) => {
        const node = nodeMap.get(id)!;
        const angle = (2 * Math.PI * i) / Math.max(1, ids.length) - Math.PI / 2;
        targetCoords.set(id, {
          x: Math.round(originCenter.x + Math.cos(angle) * radius - node.box.width / 2),
          y: Math.round(originCenter.y + Math.sin(angle) * radius - node.box.height / 2),
        });
      });
    }
  } else if (options.direction === 'mindmap') {
    const roots = candidates.filter((c) => (inCount.get(c.id) ?? 0) === 0);
    const rootId = (roots[0] ?? candidates[0]).id;
    const rootNode = nodeMap.get(rootId)!;
    targetCoords.set(rootId, {
      x: Math.round(originCenter.x - rootNode.box.width / 2),
      y: Math.round(originCenter.y - rootNode.box.height / 2),
    });

    const visited = new Set<string>([rootId]);
    const childrenMap = new Map<string, string[]>();
    const q = [rootId];
    while (q.length > 0) {
      const cur = q.shift()!;
      const kids: string[] = [];
      for (const nxt of outEdges.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          kids.push(nxt);
          q.push(nxt);
        }
      }
      childrenMap.set(cur, kids);
    }
    for (const c of candidates) {
      if (!visited.has(c.id)) {
        visited.add(c.id);
        const kids = childrenMap.get(rootId) ?? [];
        kids.push(c.id);
        childrenMap.set(rootId, kids);
      }
    }

    const subtreeHeight = (id: string): number => {
      const kids = childrenMap.get(id) ?? [];
      const h = nodeMap.get(id)!.box.height;
      if (kids.length === 0) return h + gapY * 0.6;
      return Math.max(h + gapY * 0.6, kids.reduce((acc, k) => acc + subtreeHeight(k), 0));
    };

    const layoutBranch = (id: string, side: -1 | 1, depth: number, centerY: number) => {
      const node = nodeMap.get(id)!;
      const x = originCenter.x + side * depth * (node.box.width + gapX + 40) - node.box.width / 2;
      targetCoords.set(id, { x: Math.round(x), y: Math.round(centerY - node.box.height / 2) });
      const kids = childrenMap.get(id) ?? [];
      if (kids.length === 0) return;
      const totalH = kids.reduce((s, k) => s + subtreeHeight(k), 0);
      let cursorY = centerY - totalH / 2;
      for (const kid of kids) {
        const kh = subtreeHeight(kid);
        layoutBranch(kid, side, depth + 1, cursorY + kh / 2);
        cursorY += kh;
      }
    };

    const topKids = childrenMap.get(rootId) ?? [];
    const rightKids = topKids.filter((_, idx) => idx % 2 === 0);
    const leftKids = topKids.filter((_, idx) => idx % 2 === 1);

    const placeSide = (sideKids: string[], side: -1 | 1) => {
      const totalH = sideKids.reduce((s, k) => s + subtreeHeight(k), 0);
      let cy = originCenter.y - totalH / 2;
      for (const k of sideKids) {
        const kh = subtreeHeight(k);
        layoutBranch(k, side, 1, cy + kh / 2);
        cy += kh;
      }
    };
    placeSide(rightKids, 1);
    placeSide(leftKids, -1);
  } else if (options.direction === 'swimlane') {
    const laneGroups = new Map<string, LayoutNode[]>();
    for (const c of candidates) {
      const laneKey = c.frameId ?? c.groupIds[0] ?? 'lane_default';
      const arr = laneGroups.get(laneKey) ?? [];
      arr.push(nodeMap.get(c.id)!);
      laneGroups.set(laneKey, arr);
    }
    let curY = origBounds.y;
    for (const group of laneGroups.values()) {
      group.sort((a, b) => a.box.x - b.box.x);
      let curX = origBounds.x;
      let maxH = 0;
      for (const item of group) {
        targetCoords.set(item.el.id, { x: Math.round(curX), y: Math.round(curY) });
        curX += item.box.width + gapX;
        maxH = Math.max(maxH, item.box.height);
      }
      curY += maxH + gapY + 24;
    }
  } else if (options.direction === 'org_tree') {
    const roots = candidates.filter((c) => (inCount.get(c.id) ?? 0) === 0);
    const rootId = (roots[0] ?? candidates[0]).id;
    const visited = new Set<string>([rootId]);
    const treeKids = new Map<string, string[]>();
    const bfs = [rootId];
    while (bfs.length > 0) {
      const cur = bfs.shift()!;
      const kids: string[] = [];
      for (const nxt of outEdges.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          kids.push(nxt);
          bfs.push(nxt);
        }
      }
      treeKids.set(cur, kids);
    }
    for (const c of candidates) {
      if (!visited.has(c.id)) {
        visited.add(c.id);
        const rk = treeKids.get(rootId) ?? [];
        rk.push(c.id);
        treeKids.set(rootId, rk);
      }
    }

    const subtreeWidth = (id: string): number => {
      const kids = treeKids.get(id) ?? [];
      const w = nodeMap.get(id)!.box.width + gapX * 0.7;
      if (kids.length === 0) return w;
      return Math.max(w, kids.reduce((s, k) => s + subtreeWidth(k), 0));
    };

    const placeTree = (id: string, leftX: number, topY: number) => {
      const sw = subtreeWidth(id);
      const node = nodeMap.get(id)!;
      targetCoords.set(id, {
        x: Math.round(leftX + sw / 2 - node.box.width / 2),
        y: Math.round(topY),
      });
      const kids = treeKids.get(id) ?? [];
      let kx = leftX;
      for (const k of kids) {
        const kw = subtreeWidth(k);
        placeTree(k, kx, topY + node.box.height + gapY + 20);
        kx += kw;
      }
    };
    placeTree(rootId, origBounds.x, origBounds.y);
  } else {
    // Deterministic Force-Directed layout
    const positions = new Map<string, { x: number; y: number }>();
    candidates.forEach((c, idx) => {
      const box = nodeMap.get(c.id)!.box;
      positions.set(c.id, {
        x: box.x + (idx % 3) * 4,
        y: box.y + Math.floor(idx / 3) * 4,
      });
    });

    const idealDist = 240;
    const iterations = 65;
    for (let iter = 0; iter < iterations; iter++) {
      const temp = Math.max(4, 28 * (1 - iter / iterations));
      const disp = new Map<string, { dx: number; dy: number }>();
      for (const c of candidates) disp.set(c.id, { dx: 0, dy: 0 });

      // Repulsion
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const u = candidates[i];
          const v = candidates[j];
          const pu = positions.get(u.id)!;
          const pv = positions.get(v.id)!;
          const dx = pu.x - pv.x;
          const dy = pu.y - pv.y;
          const dist = Math.max(12, Math.hypot(dx, dy));
          const force = (idealDist * idealDist) / (dist * dist) * 18;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          disp.get(u.id)!.dx += fx;
          disp.get(u.id)!.dy += fy;
          disp.get(v.id)!.dx -= fx;
          disp.get(v.id)!.dy -= fy;
        }
      }

      // Edge spring attraction
      for (const [uId, targets] of outEdges.entries()) {
        for (const vId of targets) {
          const pu = positions.get(uId)!;
          const pv = positions.get(vId)!;
          const dx = pu.x - pv.x;
          const dy = pu.y - pv.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const force = (dist - idealDist) * 0.22;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          disp.get(uId)!.dx -= fx;
          disp.get(uId)!.dy -= fy;
          disp.get(vId)!.dx += fx;
          disp.get(vId)!.dy += fy;
        }
      }

      for (const c of candidates) {
        const d = disp.get(c.id)!;
        const mag = Math.max(0.001, Math.hypot(d.dx, d.dy));
        const step = Math.min(temp, mag);
        const pos = positions.get(c.id)!;
        pos.x += (d.dx / mag) * step;
        pos.y += (d.dy / mag) * step;
      }
    }
    for (const [id, pos] of positions.entries()) {
      targetCoords.set(id, { x: Math.round(pos.x), y: Math.round(pos.y) });
    }
  }

  const movedIds = new Set<string>();
  let nextElements = allElements.map((el) => {
    const dest = targetCoords.get(el.id);
    if (!dest) return el;
    const dx = dest.x - el.x;
    const dy = dest.y - el.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return el;
    movedIds.add(el.id);
    return translateElement(el, dx, dy);
  });

  if (movedIds.size > 0) {
    nextElements = resolveElementOverlaps(nextElements, candidates.map((c) => c.id), 28);
    nextElements = syncBoundArrows(nextElements, new Set(candidates.map((c) => c.id)));
  }

  if (options.resizeFrames !== false && movedIds.size > 0) {
    nextElements = nextElements.map((el) => {
      if (el.isDeleted || el.type !== 'frame') return el;
      const children = nextElements.filter(
        (c) => !c.isDeleted && c.frameId === el.id && c.type !== 'frame',
      );
      if (children.length === 0 || !children.some((c) => movedIds.has(c.id))) return el;
      const box = getGroupBounds(children);
      if (!box) return el;
      const pad = 28;
      return bumpElementVersion({
        ...el,
        x: Math.round(box.x - pad),
        y: Math.round(box.y - pad - 12),
        width: Math.round(box.width + pad * 2),
        height: Math.round(box.height + pad * 2 + 12),
      });
    });
  }

  return nextElements;
}
