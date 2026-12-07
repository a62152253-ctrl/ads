import type { BaseElement, ElementType } from '../core/types';
import { getSmartBlockPayload } from '../smart/types';
import { getElementBounds } from '../geometry/Bounds';

export type SelectionFilterCriterion =
  | 'same_type'
  | 'same_fill'
  | 'same_stroke'
  | 'same_smart_shape'
  | 'same_frame'
  | 'all_connectors'
  | 'all_frames'
  | 'all_notes'
  | 'all_smart_blocks'
  | 'unlocked_only';

/**
 * Selects matching elements across the canvas using Figma-grade attributes or Smart Block parity.
 */
export function selectElementsByCriterion(
  elements: BaseElement[],
  seedIds: string[],
  criterion: SelectionFilterCriterion,
): string[] {
  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const seed = active.find((e) => seedIds.includes(e.id));

  switch (criterion) {
    case 'all_connectors':
      return active
        .filter((e) => e.type === 'arrow' || e.type === 'line' || e.type === 'bezier')
        .map((e) => e.id);
    case 'all_frames':
      return active.filter((e) => e.type === 'frame').map((e) => e.id);
    case 'all_notes':
      return active.filter((e) => e.type === 'note').map((e) => e.id);
    case 'all_smart_blocks':
      return active.filter((e) => Boolean(getSmartBlockPayload(e))).map((e) => e.id);
    case 'unlocked_only':
      return active.filter((e) => !e.locked && e.type !== 'frame').map((e) => e.id);
    case 'same_type':
      if (!seed) return seedIds;
      return active.filter((e) => e.type === seed.type).map((e) => e.id);
    case 'same_fill':
      if (!seed) return seedIds;
      return active
        .filter((e) => e.backgroundColor.toLowerCase() === seed.backgroundColor.toLowerCase())
        .map((e) => e.id);
    case 'same_stroke':
      if (!seed) return seedIds;
      return active
        .filter((e) => e.strokeColor.toLowerCase() === seed.strokeColor.toLowerCase())
        .map((e) => e.id);
    case 'same_frame':
      if (!seed) return seedIds;
      return active.filter((e) => (e.frameId ?? null) === (seed.frameId ?? null) && e.id !== seed.frameId).map((e) => e.id);
    case 'same_smart_shape': {
      const seedShape = seed ? getSmartBlockPayload(seed)?.shapeId : undefined;
      if (!seedShape) return seedIds;
      return active
        .filter((e) => getSmartBlockPayload(e)?.shapeId === seedShape)
        .map((e) => e.id);
    }
    default:
      return seedIds;
  }
}

/**
 * Selects the entire reachable connected subgraph (upstream, downstream, or both) from selected seed nodes.
 */
export function selectConnectedSubgraph(
  elements: BaseElement[],
  seedIds: string[],
  direction: 'downstream' | 'upstream' | 'both' = 'both',
): string[] {
  const active = elements.filter((e) => !e.isDeleted);
  const out = new Map<string, Array<{ target: string; arrow: string }>>();
  const incoming = new Map<string, Array<{ source: string; arrow: string }>>();

  for (const el of active) {
    if (el.type === 'arrow' && el.startBinding?.elementId && el.endBinding?.elementId) {
      const u = el.startBinding.elementId;
      const v = el.endBinding.elementId;
      const oList = out.get(u) ?? [];
      oList.push({ target: v, arrow: el.id });
      out.set(u, oList);

      const iList = incoming.get(v) ?? [];
      iList.push({ source: u, arrow: el.id });
      incoming.set(v, iList);
    }
  }

  const visited = new Set<string>(seedIds);
  const queue = [...seedIds];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (direction === 'downstream' || direction === 'both') {
      for (const edge of out.get(cur) ?? []) {
        visited.add(edge.arrow);
        if (!visited.has(edge.target)) {
          visited.add(edge.target);
          queue.push(edge.target);
        }
      }
    }
    if (direction === 'upstream' || direction === 'both') {
      for (const edge of incoming.get(cur) ?? []) {
        visited.add(edge.arrow);
        if (!visited.has(edge.source)) {
          visited.add(edge.source);
          queue.push(edge.source);
        }
      }
    }
  }

  return Array.from(visited);
}

/**
 * Selects every non-frame element enclosed within a given Frame or arbitrary rectangle box.
 */
export function selectElementsInsideBounds(
  elements: BaseElement[],
  frameOrRect: { x: number; y: number; width: number; height: number },
  frameIdToIgnore?: string,
): string[] {
  const ids: string[] = [];
  for (const el of elements) {
    if (el.isDeleted || el.layerHidden || el.id === frameIdToIgnore || el.type === 'frame') continue;
    const b = getElementBounds(el);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (
      cx >= frameOrRect.x &&
      cx <= frameOrRect.x + frameOrRect.width &&
      cy >= frameOrRect.y &&
      cy <= frameOrRect.y + frameOrRect.height
    ) {
      ids.push(el.id);
    }
  }
  return ids;
}

/**
 * Inverts current selection across all unlocked visible elements.
 */
export function invertSelection(
  elements: BaseElement[],
  currentSelectedIds: string[],
): string[] {
  const cur = new Set(currentSelectedIds);
  return elements
    .filter((e) => !e.isDeleted && !e.layerHidden && !e.locked && !cur.has(e.id))
    .map((e) => e.id);
}

export function groupSelectionByElementType(
  elements: BaseElement[],
  selectedIds: string[],
): Partial<Record<ElementType, number>> {
  const sel = new Set(selectedIds);
  const counts: Partial<Record<ElementType, number>> = {};
  for (const el of elements) {
    if (!el.isDeleted && sel.has(el.id)) {
      counts[el.type] = (counts[el.type] ?? 0) + 1;
    }
  }
  return counts;
}
