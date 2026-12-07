import type { BaseElement, BoundingBox } from '../../core/types';
import { getElementBounds } from '../../geometry/Bounds';
import {
  computeContrastRatio,
  parseCssColor,
} from '../staging/OffscreenInspector';

export interface TopologyAnalysis {
  nodeIds: string[];
  edgeIds: string[];
  adjacency: Record<string, string[]>;
  inDegree: Record<string, number>;
  outDegree: Record<string, number>;
  orphanNodeIds: string[];
  hubNodeIds: string[];
  hasCycles: boolean;
  cycleSample: string[];
  connectedComponents: string[][];
  maxDepth: number;
  brokenEdgeIds: string[];
  selfLoopEdgeIds: string[];
  parallelEdgePairs: Array<{ from: string; to: string; edgeIds: string[] }>;
}

export interface AestheticsScoreBreakdown {
  overall: number;
  contrastScore: number;
  alignmentScore: number;
  overlapPenaltyScore: number;
  whitespaceScore: number;
  hierarchyScore: number;
  topologyScore: number;
  issues: Array<{
    code: string;
    severity: 'critical' | 'major' | 'minor';
    elementIds: string[];
    message: string;
    autoFixHint: string;
  }>;
}

function isConnector(el: BaseElement): boolean {
  return el.type === 'arrow' || el.type === 'line' || el.type === 'bezier';
}

function isNodeCandidate(el: BaseElement): boolean {
  return !el.isDeleted && !isConnector(el) && el.type !== 'freedraw';
}

export function analyzeGraphTopology(elements: BaseElement[]): TopologyAnalysis {
  const nodes = elements.filter((el) => isNodeCandidate(el) && el.type !== 'frame');
  const nodeSet = new Set(nodes.map((n) => n.id));
  const edges = elements.filter((el) => !el.isDeleted && isConnector(el));

  const adjacency: Record<string, string[]> = {};
  const undirected: Record<string, Set<string>> = {};
  const inDegree: Record<string, number> = {};
  const outDegree: Record<string, number> = {};

  for (const id of nodeSet) {
    adjacency[id] = [];
    undirected[id] = new Set();
    inDegree[id] = 0;
    outDegree[id] = 0;
  }

  const brokenEdgeIds: string[] = [];
  const selfLoopEdgeIds: string[] = [];
  const pairBuckets = new Map<string, string[]>();

  for (const edge of edges) {
    const fromId = edge.startBinding?.elementId ?? null;
    const toId = edge.endBinding?.elementId ?? null;

    if (!fromId || !toId || !nodeSet.has(fromId) || !nodeSet.has(toId)) {
      if (edge.type === 'arrow') {
        brokenEdgeIds.push(edge.id);
      }
      continue;
    }

    if (fromId === toId) {
      selfLoopEdgeIds.push(edge.id);
      continue;
    }

    adjacency[fromId].push(toId);
    undirected[fromId].add(toId);
    undirected[toId].add(fromId);
    outDegree[fromId] += 1;
    inDegree[toId] += 1;

    const sortedPair = fromId < toId ? `${fromId}::${toId}` : `${toId}::${fromId}`;
    const bucket = pairBuckets.get(sortedPair) ?? [];
    bucket.push(edge.id);
    pairBuckets.set(sortedPair, bucket);
  }

  const parallelEdgePairs: TopologyAnalysis['parallelEdgePairs'] = [];
  for (const [key, list] of pairBuckets.entries()) {
    if (list.length > 1) {
      const [from, to] = key.split('::');
      parallelEdgePairs.push({ from, to, edgeIds: list });
    }
  }

  const orphanNodeIds: string[] = [];
  const hubNodeIds: string[] = [];
  for (const id of nodeSet) {
    const total = inDegree[id] + outDegree[id];
    if (total === 0 && nodes.length > 1) {
      orphanNodeIds.push(id);
    }
    if (total >= 4) {
      hubNodeIds.push(id);
    }
  }

  // Detect cycles via 3-color DFS
  const color = new Map<string, 0 | 1 | 2>();
  const parentStack: string[] = [];
  let cycleSample: string[] = [];
  let hasCycles = false;

  const dfsCycle = (u: string) => {
    color.set(u, 1);
    parentStack.push(u);
    for (const v of adjacency[u] ?? []) {
      const c = color.get(v) ?? 0;
      if (c === 1 && !hasCycles) {
        hasCycles = true;
        const idx = parentStack.indexOf(v);
        cycleSample = idx >= 0 ? [...parentStack.slice(idx), v] : [u, v];
      } else if (c === 0) {
        dfsCycle(v);
      }
    }
    parentStack.pop();
    color.set(u, 2);
  };

  for (const id of nodeSet) {
    if ((color.get(id) ?? 0) === 0) {
      dfsCycle(id);
    }
  }

  // Connected components
  const visited = new Set<string>();
  const connectedComponents: string[][] = [];
  for (const id of nodeSet) {
    if (visited.has(id)) continue;
    const comp: string[] = [];
    const queue = [id];
    visited.add(id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const nxt of undirected[cur] ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    connectedComponents.push(comp);
  }

  // DAG longest path estimate
  const depth = new Map<string, number>();
  const roots = Array.from(nodeSet).filter((id) => inDegree[id] === 0);
  const queue = roots.length > 0 ? [...roots] : Array.from(nodeSet).slice(0, 1);
  for (const r of queue) depth.set(r, 0);

  let maxDepth = 0;
  let guard = 0;
  while (queue.length > 0 && guard++ < nodeSet.size * 6) {
    const cur = queue.shift()!;
    const d = depth.get(cur) ?? 0;
    if (d > maxDepth) maxDepth = d;
    for (const nxt of adjacency[cur] ?? []) {
      const prev = depth.get(nxt) ?? -1;
      if (d + 1 > prev && d + 1 <= nodeSet.size) {
        depth.set(nxt, d + 1);
        queue.push(nxt);
      }
    }
  }

  return {
    nodeIds: Array.from(nodeSet),
    edgeIds: edges.map((e) => e.id),
    adjacency,
    inDegree,
    outDegree,
    orphanNodeIds,
    hubNodeIds,
    hasCycles,
    cycleSample,
    connectedComponents,
    maxDepth,
    brokenEdgeIds,
    selfLoopEdgeIds,
    parallelEdgePairs,
  };
}

function boxesOverlapArea(a: BoundingBox, b: BoundingBox, pad = 0): number {
  const ix = Math.max(0, Math.min(a.x + a.width + pad, b.x + b.width + pad) - Math.max(a.x - pad, b.x - pad));
  const iy = Math.max(0, Math.min(a.y + a.height + pad, b.y + b.height + pad) - Math.max(a.y - pad, b.y - pad));
  return ix * iy;
}

export function evaluateDiagramQualityScorecard(
  elements: BaseElement[],
  canvasBg = '#ffffff',
): AestheticsScoreBreakdown {
  const active = elements.filter((e) => !e.isDeleted);
  const nodes = active.filter((e) => isNodeCandidate(e) && e.type !== 'frame');
  const topology = analyzeGraphTopology(active);
  const issues: AestheticsScoreBreakdown['issues'] = [];

  // 1. Contrast score (WCAG AA threshold 3.5 / 4.5)
  let contrastFailures = 0;
  const parsedCanvasBg = parseCssColor(canvasBg) ?? { r: 255, g: 255, b: 255, a: 1 };
  const inferredTheme =
    (parsedCanvasBg.r + parsedCanvasBg.g + parsedCanvasBg.b) / 3 < 120 ? 'dark' : 'light';
  for (const node of nodes) {
    if (!node.text?.trim() && node.type !== 'text') continue;
    const bgColor =
      node.backgroundColor && node.backgroundColor !== 'transparent'
        ? node.backgroundColor
        : canvasBg;
    const fgColor = node.strokeColor || '#1e293b';
    if (parseCssColor(fgColor)) {
      const ratio = computeContrastRatio(fgColor, bgColor, inferredTheme);
      if (ratio < 3.5) {
        contrastFailures++;
        issues.push({
          code: 'LOW_CONTRAST',
          severity: ratio < 2.2 ? 'critical' : 'major',
          elementIds: [node.id],
          message: `Element "${(node.text || node.id).slice(0, 24)}" has low contrast ratio (${ratio.toFixed(2)}:1).`,
          autoFixHint: 'Adjust strokeColor to #0f172a on light fill or #f8fafc on dark fill.',
        });
      }
    }
  }
  const contrastScore = Math.max(0, 100 - contrastFailures * 18);

  // 2. Overlap penalty
  const nodeBoxes = nodes.map((n) => ({ el: n, box: getElementBounds(n) }));
  let overlapPairs = 0;
  for (let i = 0; i < nodeBoxes.length; i++) {
    for (let j = i + 1; j < nodeBoxes.length; j++) {
      const a = nodeBoxes[i];
      const b = nodeBoxes[j];
      // Ignore child inside sticky frame
      if (a.el.frameId === b.el.id || b.el.frameId === a.el.id) continue;
      if (boxesOverlapArea(a.box, b.box, 2) > 48) {
        overlapPairs++;
        issues.push({
          code: 'NODE_OVERLAP',
          severity: 'critical',
          elementIds: [a.el.id, b.el.id],
          message: `Nodes "${(a.el.text || a.el.id).slice(0, 18)}" and "${(b.el.text || b.el.id).slice(0, 18)}" overlap.`,
          autoFixHint: 'Separate overlapping nodes with minimum 28px gap.',
        });
      }
    }
  }
  const overlapPenaltyScore = Math.max(0, 100 - overlapPairs * 24);

  // 3. Alignment & grid coherence score
  let jitterCount = 0;
  const xCoords = nodeBoxes.map((n) => Math.round(n.box.x));
  const yCoords = nodeBoxes.map((n) => Math.round(n.box.y));
  for (let i = 0; i < nodeBoxes.length; i++) {
    for (let j = i + 1; j < nodeBoxes.length; j++) {
      const dx = Math.abs(xCoords[i] - xCoords[j]);
      const dy = Math.abs(yCoords[i] - yCoords[j]);
      if (dx > 0 && dx < 12) jitterCount++;
      if (dy > 0 && dy < 12) jitterCount++;
    }
  }
  if (jitterCount > 0) {
    issues.push({
      code: 'ALIGNMENT_JITTER',
      severity: 'minor',
      elementIds: nodes.slice(0, 4).map((n) => n.id),
      message: `Detected ${jitterCount} subtle near-alignment coordinate offsets (<12px jitter).`,
      autoFixHint: 'Snap sibling columns/rows to shared centerlines.',
    });
  }
  const alignmentScore = Math.max(0, 100 - Math.min(60, jitterCount * 6));

  // 4. Topology score
  let topoPenalty =
    topology.brokenEdgeIds.length * 18 +
    topology.selfLoopEdgeIds.length * 10 +
    topology.parallelEdgePairs.length * 6;
  if (topology.brokenEdgeIds.length > 0) {
    issues.push({
      code: 'BROKEN_CONNECTOR',
      severity: 'major',
      elementIds: topology.brokenEdgeIds,
      message: `${topology.brokenEdgeIds.length} arrow(s) lack both start and end element bindings.`,
      autoFixHint: 'Snap endpoints to nearest node ports.',
    });
  }
  const topologyScore = Math.max(0, 100 - topoPenalty);

  // 5. Whitespace balance & bounding utilization
  let whitespaceScore = 92;
  if (nodeBoxes.length >= 2) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let sumArea = 0;
    for (const nb of nodeBoxes) {
      minX = Math.min(minX, nb.box.x);
      minY = Math.min(minY, nb.box.y);
      maxX = Math.max(maxX, nb.box.x + nb.box.width);
      maxY = Math.max(maxY, nb.box.y + nb.box.height);
      sumArea += nb.box.width * nb.box.height;
    }
    const unionArea = Math.max(1, (maxX - minX) * (maxY - minY));
    const density = sumArea / unionArea;
    if (density > 0.78) {
      whitespaceScore = 62;
      issues.push({
        code: 'CROWDED_LAYOUT',
        severity: 'major',
        elementIds: nodes.map((n) => n.id),
        message: `Layout density is high (${Math.round(density * 100)}%); breathing room is cramped.`,
        autoFixHint: 'Increase node spacing in AutoLayout.',
      });
    } else if (density < 0.08 && nodes.length >= 3) {
      whitespaceScore = 70;
      issues.push({
        code: 'SPARSE_SCATTER',
        severity: 'minor',
        elementIds: nodes.map((n) => n.id),
        message: `Elements are scattered too sparsely across the canvas (${Math.round(density * 100)}% density).`,
        autoFixHint: 'Compact layers toward unified origin.',
      });
    }
  }

  // 6. Visual hierarchy score
  const fontSizes = new Set(nodes.map((n) => n.fontSize));
  const fillColors = new Set(nodes.map((n) => n.backgroundColor));
  const hierarchyScore =
    nodes.length <= 1
      ? 95
      : Math.min(100, 68 + fontSizes.size * 6 + Math.min(4, fillColors.size) * 5);

  const overall = Math.round(
    contrastScore * 0.22 +
      overlapPenaltyScore * 0.28 +
      alignmentScore * 0.14 +
      topologyScore * 0.18 +
      whitespaceScore * 0.1 +
      hierarchyScore * 0.08,
  );

  return {
    overall: Math.max(0, Math.min(100, overall)),
    contrastScore,
    alignmentScore,
    overlapPenaltyScore,
    whitespaceScore,
    hierarchyScore,
    topologyScore,
    issues,
  };
}
