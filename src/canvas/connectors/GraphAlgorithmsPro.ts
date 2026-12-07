import type { BaseElement } from '../core/types';

export interface GraphPathResult {
  found: boolean;
  nodeIds: string[];
  arrowIds: string[];
  hopCount: number;
}

export interface CriticalPathAnalysis {
  longestChainNodeIds: string[];
  longestChainArrowIds: string[];
  depth: number;
  bottleneckNodeIds: string[];
}

interface DirectedEdge {
  to: string;
  arrowId: string;
}

function buildAdjacency(elements: BaseElement[]): {
  nodes: BaseElement[];
  out: Map<string, DirectedEdge[]>;
  inDeg: Map<string, number>;
} {
  const active = elements.filter((e) => !e.isDeleted);
  const nodes = active.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const nodeSet = new Set(nodes.map((n) => n.id));
  const out = new Map<string, DirectedEdge[]>();
  const inDeg = new Map<string, number>();

  for (const id of nodeSet) {
    out.set(id, []);
    inDeg.set(id, 0);
  }

  for (const el of active) {
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    const f = el.startBinding?.elementId;
    const t = el.endBinding?.elementId;
    if (f && t && f !== t && nodeSet.has(f) && nodeSet.has(t)) {
      out.get(f)!.push({ to: t, arrowId: el.id });
      inDeg.set(t, (inDeg.get(t) ?? 0) + 1);
    }
  }

  return { nodes, out, inDeg };
}

/**
 * Finds shortest directed (or undirected fallback) path between two canvas nodes via BFS.
 */
export function findShortestNodePath(
  elements: BaseElement[],
  startNodeId: string,
  targetNodeId: string,
): GraphPathResult {
  if (startNodeId === targetNodeId) {
    return { found: true, nodeIds: [startNodeId], arrowIds: [], hopCount: 0 };
  }

  const { out } = buildAdjacency(elements);
  const visited = new Set<string>([startNodeId]);
  const prev = new Map<string, { parent: string; arrowId: string }>();
  const queue = [startNodeId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === targetNodeId) {
      const nodeIds: string[] = [targetNodeId];
      const arrowIds: string[] = [];
      let trace = targetNodeId;
      while (prev.has(trace)) {
        const step = prev.get(trace)!;
        arrowIds.unshift(step.arrowId);
        nodeIds.unshift(step.parent);
        trace = step.parent;
      }
      return {
        found: true,
        nodeIds,
        arrowIds,
        hopCount: arrowIds.length,
      };
    }

    for (const edge of out.get(cur) ?? []) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        prev.set(edge.to, { parent: cur, arrowId: edge.arrowId });
        queue.push(edge.to);
      }
    }
  }

  return { found: false, nodeIds: [], arrowIds: [], hopCount: -1 };
}

/**
 * Computes Critical Path (longest acyclic chain) and articulation bottleneck hubs in a workflow/architecture DAG.
 */
export function computeCriticalPathAndBottlenecks(
  elements: BaseElement[],
): CriticalPathAnalysis {
  const { nodes, out, inDeg } = buildAdjacency(elements);
  if (nodes.length === 0) {
    return { longestChainNodeIds: [], longestChainArrowIds: [], depth: 0, bottleneckNodeIds: [] };
  }

  // Kahn topological order (cycle-safe fallback)
  const deg = new Map(inDeg);
  const q: string[] = [];
  for (const n of nodes) {
    if ((deg.get(n.id) ?? 0) === 0) q.push(n.id);
  }
  const topo: string[] = [];
  const seen = new Set<string>();
  while (q.length > 0) {
    const cur = q.shift()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    topo.push(cur);
    for (const edge of out.get(cur) ?? []) {
      const nextDeg = (deg.get(edge.to) ?? 1) - 1;
      deg.set(edge.to, nextDeg);
      if (nextDeg <= 0 && !seen.has(edge.to)) q.push(edge.to);
    }
  }
  for (const n of nodes) {
    if (!seen.has(n.id)) topo.push(n.id);
  }

  // Longest path DP over DAG order
  const dist = new Map<string, number>();
  const back = new Map<string, { parent: string; arrowId: string }>();
  for (const id of topo) dist.set(id, 0);

  for (const u of topo) {
    const dU = dist.get(u) ?? 0;
    for (const edge of out.get(u) ?? []) {
      if (dU + 1 > (dist.get(edge.to) ?? 0) && topo.indexOf(edge.to) > topo.indexOf(u)) {
        dist.set(edge.to, dU + 1);
        back.set(edge.to, { parent: u, arrowId: edge.arrowId });
      }
    }
  }

  let endNode = topo[0];
  let maxDepth = 0;
  for (const [id, d] of dist.entries()) {
    if (d > maxDepth) {
      maxDepth = d;
      endNode = id;
    }
  }

  const chainNodes: string[] = endNode ? [endNode] : [];
  const chainArrows: string[] = [];
  let trace = endNode;
  while (trace && back.has(trace)) {
    const step = back.get(trace)!;
    chainArrows.unshift(step.arrowId);
    chainNodes.unshift(step.parent);
    trace = step.parent;
  }

  // Hub / bottleneck nodes: high total degree (>= 3)
  const bottleneckNodeIds = nodes
    .filter((n) => (inDeg.get(n.id) ?? 0) + (out.get(n.id)?.length ?? 0) >= 3)
    .map((n) => n.id);

  return {
    longestChainNodeIds: chainNodes,
    longestChainArrowIds: chainArrows,
    depth: maxDepth + 1,
    bottleneckNodeIds,
  };
}

/**
 * Computes Minimum Spanning Tree of undirected edges (Kruskal) to highlight redundant links or simplify dense topology.
 */
export function computeMinimalTopologyArrows(elements: BaseElement[]): {
  essentialArrowIds: string[];
  redundantArrowIds: string[];
} {
  const active = elements.filter((e) => !e.isDeleted);
  const arrows = active.filter(
    (e) => e.type === 'arrow' && e.startBinding?.elementId && e.endBinding?.elementId,
  );
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x);
    if (!p || p === x) {
      parent.set(x, x);
      return x;
    }
    const root = find(p);
    parent.set(x, root);
    return root;
  };

  const essentialArrowIds: string[] = [];
  const redundantArrowIds: string[] = [];

  for (const a of arrows) {
    const u = a.startBinding!.elementId;
    const v = a.endBinding!.elementId;
    const ru = find(u);
    const rv = find(v);
    if (ru !== rv) {
      parent.set(ru, rv);
      essentialArrowIds.push(a.id);
    } else {
      redundantArrowIds.push(a.id);
    }
  }

  return { essentialArrowIds, redundantArrowIds };
}
