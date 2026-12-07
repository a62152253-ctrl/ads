import { createEndBinding } from '../connectors/ArrowBinding';
import { autoLayoutElements, resolveElementOverlaps } from '../connectors/AutoLayoutEngine';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import { routeObstacleAvoidingElbow } from '../connectors/ElbowRouting';
import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { createLinearElement } from '../elements/LinearElement';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { createSmartElement } from '../smart/coreRegistry';

export interface MindmapBranchStats {
  rootIds: string[];
  totalNodes: number;
  maxDepth: number;
  leafCount: number;
  subtreeCounts: Record<string, number>;
}

const BRANCH_THEMES: Array<{ stroke: string; bg: string; label: string }> = [
  { stroke: '#0284c7', bg: '#e0f2fe', label: 'Azure' },
  { stroke: '#15803d', bg: '#dcfce7', label: 'Emerald' },
  { stroke: '#7c3aed', bg: '#f3e8ff', label: 'Violet' },
  { stroke: '#d97706', bg: '#fef3c7', label: 'Amber' },
  { stroke: '#e11d48', bg: '#ffe4e6', label: 'Rose' },
  { stroke: '#0f766e', bg: '#ccfbf1', label: 'Teal' },
];

export function analyzeMindmapTree(elements: BaseElement[]): MindmapBranchStats {
  const active = elements.filter((e) => !e.isDeleted);
  const shapes = active.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const shapeSet = new Set(shapes.map((s) => s.id));
  const out = new Map<string, string[]>();
  const inDeg = new Map<string, number>();

  for (const id of shapeSet) {
    out.set(id, []);
    inDeg.set(id, 0);
  }
  for (const el of active) {
    if (el.type !== 'arrow') continue;
    const f = el.startBinding?.elementId;
    const t = el.endBinding?.elementId;
    if (f && t && f !== t && shapeSet.has(f) && shapeSet.has(t)) {
      out.get(f)!.push(t);
      inDeg.set(t, (inDeg.get(t) ?? 0) + 1);
    }
  }

  const rootIds = shapes.filter((s) => (inDeg.get(s.id) ?? 0) === 0).map((s) => s.id);
  const visited = new Set<string>();
  let maxDepth = 0;

  const countSubtree = (id: string, depth: number, map: Record<string, number>): number => {
    if (visited.has(id)) return 0;
    visited.add(id);
    if (depth > maxDepth) maxDepth = depth;
    const kids = out.get(id) ?? [];
    let total = 1;
    for (const k of kids) {
      total += countSubtree(k, depth + 1, map);
    }
    map[id] = total - 1;
    return total;
  };

  const subtreeCounts: Record<string, number> = {};
  for (const r of rootIds) {
    countSubtree(r, 0, subtreeCounts);
  }
  const leafCount = shapes.filter((s) => (out.get(s.id)?.length ?? 0) === 0).length;

  return {
    rootIds,
    totalNodes: shapes.length,
    maxDepth,
    leafCount,
    subtreeCounts,
  };
}

/**
 * Generates an entire multi-branch Mindmap tree from an outline string (indented text or Markdown bullets).
 */
export function buildMindmapFromOutline(
  outlineText: string,
  originX: number,
  originY: number,
  rootTitle = 'Mapa Myśli',
): BaseElement[] {
  const lines = outlineText
    .split(/\r?\n/)
    .map((line) => ({
      indent: line.match(/^\s*/)?.[0].length ?? 0,
      text: line.replace(/^\s*[-*•\d.)]+\s*/, '').trim(),
    }))
    .filter((item) => item.text.length > 0);

  const root = createSmartElement('flow.start', originX, originY, {
    title: lines.length === 1 ? lines[0].text : rootTitle,
    subtitle: 'Temat główny',
  });
  root.width = 216;
  root.height = 76;

  if (lines.length <= 1) return [root];

  const elements: BaseElement[] = [root];
  const stack: Array<{ indent: number; element: BaseElement; branchColorIdx: number }> = [
    { indent: -1, element: root, branchColorIdx: 0 },
  ];

  let topLevelCounter = 0;

  for (const item of lines) {
    while (stack.length > 1 && stack[stack.length - 1].indent >= item.indent) {
      stack.pop();
    }
    const parentEntry = stack[stack.length - 1];
    const isTopBranch = parentEntry.element.id === root.id;
    const colorIdx = isTopBranch ? topLevelCounter++ : parentEntry.branchColorIdx;
    const palette = BRANCH_THEMES[colorIdx % BRANCH_THEMES.length];

    const pBox = getElementBounds(parentEntry.element);
    const node = createElement({
      type: 'rectangle',
      x: Math.round(pBox.x + pBox.width + 180),
      y: Math.round(pBox.y + elements.length * 46),
      width: Math.max(176, Math.min(248, item.text.length * 9 + 42)),
      height: 58,
      roundness: true,
      strokeColor: palette.stroke,
      backgroundColor: palette.bg,
      fillStyle: 'solid',
      text: item.text.slice(0, 64),
    });

    const pStart = { x: pBox.x + pBox.width, y: pBox.y + pBox.height / 2 };
    const pEnd = { x: node.x, y: node.y + node.height / 2 };
    const worldPts = routeObstacleAvoidingElbow(pStart, pEnd, parentEntry.element, node, elements);
    const orig = worldPts[0] ?? pStart;
    const arrow = createLinearElement('arrow', orig, {
      strokeColor: palette.stroke,
      strokeWidth: 2,
      endArrowhead: 'arrow',
      elbowed: true,
    });
    arrow.points = worldPts.map((pt) => ({ x: pt.x - orig.x, y: pt.y - orig.y }));
    arrow.startBinding = createEndBinding(parentEntry.element, pStart, elements);
    arrow.endBinding = createEndBinding(node, pEnd, elements);

    elements.push(node, arrow);
    stack.push({ indent: item.indent, element: node, branchColorIdx: colorIdx });
  }

  const repaired = validateAndRepairBindings(elements);
  return autoLayoutElements(repaired, undefined, { direction: 'mindmap' });
}

/**
 * Harmonizes branch colors recursively from root children downward in any existing mindmap.
 */
export function colorizeMindmapBranches(elements: BaseElement[], rootId: string): BaseElement[] {
  const active = elements.filter((e) => !e.isDeleted);
  const outMap = new Map<string, Array<{ targetId: string; arrowId: string }>>();
  for (const el of active) {
    if (el.type === 'arrow' && el.startBinding?.elementId && el.endBinding?.elementId) {
      const f = el.startBinding.elementId;
      const list = outMap.get(f) ?? [];
      list.push({ targetId: el.endBinding.elementId, arrowId: el.id });
      outMap.set(f, list);
    }
  }

  const colorAssign = new Map<string, { stroke: string; bg: string }>();
  const topBranches = outMap.get(rootId) ?? [];

  const paintSubtree = (nodeId: string, pal: { stroke: string; bg: string }, seen: Set<string>) => {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    colorAssign.set(nodeId, pal);
    for (const edge of outMap.get(nodeId) ?? []) {
      colorAssign.set(edge.arrowId, pal);
      paintSubtree(edge.targetId, pal, seen);
    }
  };

  const visited = new Set<string>([rootId]);
  topBranches.forEach((branch, idx) => {
    const pal = BRANCH_THEMES[idx % BRANCH_THEMES.length];
    colorAssign.set(branch.arrowId, pal);
    paintSubtree(branch.targetId, pal, visited);
  });

  return elements.map((el) => {
    const assigned = colorAssign.get(el.id);
    if (!assigned || el.locked) return el;
    if (el.type === 'arrow') {
      return bumpElementVersion({ ...el, strokeColor: assigned.stroke });
    }
    return bumpElementVersion({
      ...el,
      strokeColor: assigned.stroke,
      backgroundColor: assigned.bg,
    });
  });
}

/**
 * Clusters unframed sticky notes into thematic groups by keyword similarity and wraps each cluster inside a labeled Frame.
 */
export function clusterStickyNotesSemantically(elements: BaseElement[]): BaseElement[] {
  const notes = elements.filter((e) => !e.isDeleted && e.type === 'note' && !e.frameId);
  if (notes.length < 3) return elements;

  const categories: Array<{ key: string; title: string; re: RegExp; stroke: string; bg: string }> = [
    { key: 'risk', title: 'Ryzyka i Blokery', re: /ryzyk|risk|problem|uwag|błąd|error|blocker|alert/i, stroke: '#e11d48', bg: 'rgba(225, 29, 72, 0.05)' },
    { key: 'task', title: 'Zadania i Akcje', re: /zadani|task|todo|wdroż|fix|implement|build|zrób/i, stroke: '#ca8a04', bg: 'rgba(202, 138, 4, 0.05)' },
    { key: 'idea', title: 'Pomysły i Rozwój', re: /pomysł|idea|usprawn|propozy|growth|feature|nowy/i, stroke: '#0284c7', bg: 'rgba(2, 132, 199, 0.05)' },
    { key: 'summary', title: 'Wnioski i Decyzje', re: /wniosek|summary|decyzj|wynik|metric|kpi/i, stroke: '#15803d', bg: 'rgba(21, 128, 61, 0.05)' },
  ];

  const grouped = new Map<string, BaseElement[]>();
  for (const n of notes) {
    const text = n.text ?? '';
    const cat = categories.find((c) => c.re.test(text))?.key ?? 'summary';
    const arr = grouped.get(cat) ?? [];
    arr.push(n);
    grouped.set(cat, arr);
  }

  const baseAnchorBox = getGroupBounds(notes) ?? { x: 100, y: 100, width: 600, height: 400 };
  let cursorX = Math.round(baseAnchorBox.x);
  const baseY = Math.round(baseAnchorBox.y);

  const updates = new Map<string, BaseElement>();
  const createdFrames: BaseElement[] = [];

  for (const cat of categories) {
    const list = grouped.get(cat.key);
    if (!list || list.length === 0) continue;

    const noteW = 228;
    const noteH = 160;
    const gap = 18;
    const pad = 26;
    const cols = Math.min(2, list.length);
    const rows = Math.ceil(list.length / cols);
    const frameW = cols * noteW + (cols - 1) * gap + pad * 2;
    const frameH = rows * noteH + (rows - 1) * gap + pad + 52;

    const frame = createElement({
      type: 'frame',
      x: cursorX,
      y: baseY,
      width: frameW,
      height: frameH,
      name: cat.title,
      strokeColor: cat.stroke,
      backgroundColor: cat.bg,
    });
    createdFrames.push(frame);

    list.forEach((n, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      updates.set(
        n.id,
        bumpElementVersion({
          ...n,
          x: cursorX + pad + c * (noteW + gap),
          y: baseY + 50 + r * (noteH + gap),
          width: noteW,
          height: noteH,
          frameId: frame.id,
        }),
      );
    });

    cursorX += frameW + 44;
  }

  const next = elements.map((el) => updates.get(el.id) ?? el);
  return [...createdFrames, ...next];
}

export function buildSequentialFlowChain(
  steps: string[],
  originX: number,
  originY: number,
  direction: 'LR' | 'TD' = 'LR',
): BaseElement[] {
  const clean = steps.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return [];
  const nodes: BaseElement[] = [];
  const arrows: BaseElement[] = [];

  clean.forEach((label, idx) => {
    const shapeId =
      idx === 0
        ? 'flow.start'
        : idx === clean.length - 1
          ? 'flow.end'
          : label.endsWith('?')
            ? 'flow.decision'
            : 'flow.process';
    const x = direction === 'LR' ? originX + idx * 256 : originX;
    const y = direction === 'LR' ? originY : originY + idx * 144;
    nodes.push(createSmartElement(shapeId, x, y, { title: label }));
  });

  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const pStart =
      direction === 'LR'
        ? { x: a.x + a.width, y: a.y + a.height / 2 }
        : { x: a.x + a.width / 2, y: a.y + a.height };
    const pEnd =
      direction === 'LR'
        ? { x: b.x, y: b.y + b.height / 2 }
        : { x: b.x + b.width / 2, y: b.y };

    const arrow = createLinearElement('arrow', pStart, {
      strokeColor: '#334155',
      endArrowhead: 'arrow',
      elbowed: true,
    });
    arrow.points = [
      { x: 0, y: 0 },
      { x: pEnd.x - pStart.x, y: pEnd.y - pStart.y },
    ];
    arrow.startBinding = { elementId: a.id, focus: 0, gap: 4 };
    arrow.endBinding = { elementId: b.id, focus: 0, gap: 4 };
    arrows.push(arrow);
  }

  const repaired = validateAndRepairBindings([...nodes, ...arrows]);
  return resolveElementOverlaps(repaired, undefined, 24);
}
