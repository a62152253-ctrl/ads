import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { validateAndRepairBindings } from '../connectors/BindingValidator';

export interface SceneSanitizationReport {
  elements: BaseElement[];
  deduplicatedIdsCount: number;
  repairedCoordsCount: number;
  brokenCyclesCount: number;
  cleanedLinksCount: number;
}

const UNSAFE_HREF_RE = /^\s*(?:javascript|data:text\/html|vbscript):/i;

/**
 * Sanitizes, migrates, deduplicates, breaks circular parent-frame references,
 * and ensures finite numeric coordinates across loaded or pasted canvas documents.
 */
export function sanitizeAndRepairLoadedScene(elements: BaseElement[]): SceneSanitizationReport {
  const seenIds = new Set<string>();
  let deduplicatedIdsCount = 0;
  let repairedCoordsCount = 0;
  let brokenCyclesCount = 0;
  let cleanedLinksCount = 0;

  const deduped: BaseElement[] = [];
  for (const raw of elements) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) continue;
    let id = raw.id;
    if (seenIds.has(id)) {
      deduplicatedIdsCount++;
      id = `${raw.id}_${deduplicatedIdsCount}_${Math.random().toString(36).slice(2, 5)}`;
    }
    seenIds.add(id);

    const x = Number.isFinite(raw.x) ? raw.x : 0;
    const y = Number.isFinite(raw.y) ? raw.y : 0;
    const width = Number.isFinite(raw.width) ? raw.width : 120;
    const height = Number.isFinite(raw.height) ? raw.height : 80;
    const angle = Number.isFinite(raw.angle) ? raw.angle : 0;
    const opacity = Number.isFinite(raw.opacity) ? Math.max(0, Math.min(100, raw.opacity)) : 100;
    if (
      x !== raw.x ||
      y !== raw.y ||
      width !== raw.width ||
      height !== raw.height ||
      angle !== raw.angle ||
      opacity !== raw.opacity
    ) {
      repairedCoordsCount++;
    }

    let safeLink = raw.link ?? null;
    if (safeLink && UNSAFE_HREF_RE.test(safeLink)) {
      safeLink = null;
      cleanedLinksCount++;
    }

    deduped.push({
      ...raw,
      id,
      x,
      y,
      width,
      height,
      angle,
      opacity,
      link: safeLink,
      groupIds: Array.isArray(raw.groupIds) ? raw.groupIds : [],
      boundElements: Array.isArray(raw.boundElements) ? raw.boundElements : [],
      points: Array.isArray(raw.points)
        ? raw.points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
        : [],
    });
  }

  // Break any circular frameId chains (e.g. Frame A -> Frame B -> Frame A)
  const byId = new Map(deduped.map((e) => [e.id, e]));
  const normalized = deduped.map((el) => {
    if (!el.frameId) return el;
    const visited = new Set<string>([el.id]);
    let curParentId: string | null = el.frameId;
    while (curParentId) {
      if (visited.has(curParentId)) {
        brokenCyclesCount++;
        return bumpElementVersion({ ...el, frameId: null });
      }
      visited.add(curParentId);
      const parentEl = byId.get(curParentId);
      if (!parentEl || parentEl.type !== 'frame') {
        return bumpElementVersion({ ...el, frameId: null });
      }
      curParentId = parentEl.frameId ?? null;
    }
    return el;
  });

  return {
    elements: validateAndRepairBindings(normalized),
    deduplicatedIdsCount,
    repairedCoordsCount,
    brokenCyclesCount,
    cleanedLinksCount,
  };
}

/**
 * Computes a fast deterministic structural checksum for revision verification and caching.
 */
export function computeSceneIntegrityChecksum(elements: BaseElement[]): string {
  let hash = 2166136261;
  for (const el of elements) {
    if (el.isDeleted) continue;
    const signature = `${el.id}|${el.type}|${Math.round(el.x)}|${Math.round(el.y)}|${Math.round(el.width)}|${Math.round(el.height)}|${el.version}`;
    for (let i = 0; i < signature.length; i++) {
      hash ^= signature.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `fnv1a_${(hash >>> 0).toString(16)}`;
}
