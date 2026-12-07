import type { ExecutionPlan, ExecutionPlanNode, IntentAnalysisResult } from './types';

function snap(v: number, unit = 8): number {
  return Math.round(v / unit) * unit;
}

export interface NodeBoxPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Specialized spatial geometry composers for Stage 07 when standard LR/TD grid doesn't match the diagram type:
 * - radial: central hub + evenly spaced ring satellites
 * - mindmap: center root + bilateral left/right balanced wings
 * - swimlane: grouped horizontal tier bands with non-overlapping columns
 * - comparison: 2-column side-by-side comparison pillars + hub
 */
export function tryComputeSpecializedNodePositions(options: {
  creatableNodes: ExecutionPlanNode[];
  plan: ExecutionPlan;
  intent: IntentAnalysisResult;
  sized: Map<string, { w: number; h: number }>;
  origin: { x: number; y: number };
  gapX: number;
  gapY: number;
}): Record<string, NodeBoxPlacement> | null {
  const { creatableNodes, plan, intent, sized, origin, gapX, gapY } = options;
  if (creatableNodes.length < 2) return null;

  const dir = plan.layoutDirection;

  // 1. Radial Hub-and-Spoke Orbital Placement
  if (dir === 'radial') {
    const degree = new Map<string, number>();
    for (const e of plan.edges) {
      degree.set(e.fromRef, (degree.get(e.fromRef) ?? 0) + 1);
      degree.set(e.toRef, (degree.get(e.toRef) ?? 0) + 1);
    }
    const sorted = [...creatableNodes].sort(
      (a, b) => (degree.get(b.ref) ?? 0) - (degree.get(a.ref) ?? 0),
    );
    const hub = sorted[0];
    const satellites = sorted.slice(1);
    const hubSz = sized.get(hub.ref) ?? { w: 220, h: 100 };

    const maxSatW = Math.max(200, ...satellites.map((s) => sized.get(s.ref)?.w ?? 200));
    const maxSatH = Math.max(96, ...satellites.map((s) => sized.get(s.ref)?.h ?? 96));
    const circumferenceNeeded = satellites.length * (Math.hypot(maxSatW, maxSatH) + 52);
    const radius = Math.max(260, Math.min(540, Math.ceil(circumferenceNeeded / (Math.PI * 2))));

    const centerX = origin.x + radius + maxSatW / 2;
    const centerY = origin.y + radius + maxSatH / 2;
    const placements: Record<string, NodeBoxPlacement> = {
      [hub.ref]: {
        x: snap(centerX - hubSz.w / 2),
        y: snap(centerY - hubSz.h / 2),
        width: hubSz.w,
        height: hubSz.h,
      },
    };

    satellites.forEach((sat, idx) => {
      const angle = (idx / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
      const sz = sized.get(sat.ref) ?? { w: 204, h: 96 };
      placements[sat.ref] = {
        x: snap(centerX + Math.cos(angle) * radius - sz.w / 2),
        y: snap(centerY + Math.sin(angle) * radius - sz.h / 2),
        width: sz.w,
        height: sz.h,
      };
    });

    return placements;
  }

  // 2. Bilateral Mindmap Wing Layout
  if (dir === 'mindmap') {
    const root = creatableNodes[0];
    const branches = creatableNodes.slice(1);
    const rightSide = branches.filter((_, i) => i % 2 === 0);
    const leftSide = branches.filter((_, i) => i % 2 === 1);
    const rootSz = sized.get(root.ref) ?? { w: 224, h: 96 };

    const maxWingH = Math.max(
      rightSide.reduce((s, n) => s + (sized.get(n.ref)?.h ?? 90) + gapY * 0.7, 0),
      leftSide.reduce((s, n) => s + (sized.get(n.ref)?.h ?? 90) + gapY * 0.7, 0),
      rootSz.h,
    );

    const centerX = origin.x + (leftSide.length > 0 ? 320 : 40);
    const centerY = origin.y + maxWingH / 2;
    const placements: Record<string, NodeBoxPlacement> = {
      [root.ref]: {
        x: snap(centerX),
        y: snap(centerY - rootSz.h / 2),
        width: rootSz.w,
        height: rootSz.h,
      },
    };

    const placeWing = (items: ExecutionPlanNode[], directionX: -1 | 1) => {
      const totalH = items.reduce((s, n, idx) => s + (sized.get(n.ref)?.h ?? 90) + (idx > 0 ? gapY * 0.75 : 0), 0);
      let cursorY = centerY - totalH / 2;
      for (const n of items) {
        const sz = sized.get(n.ref) ?? { w: 204, h: 92 };
        const x = directionX === 1
          ? snap(centerX + rootSz.w + gapX * 1.15)
          : snap(centerX - gapX * 1.15 - sz.w);
        placements[n.ref] = { x, y: snap(cursorY), width: sz.w, height: sz.h };
        cursorY += sz.h + gapY * 0.75;
      }
    };

    placeWing(rightSide, 1);
    placeWing(leftSide, -1);
    return placements;
  }

  // 3. Swimlane Horizontal Role Bands
  if (dir === 'swimlane') {
    const laneNames = Array.from(new Set(creatableNodes.map((n) => n.role || 'service')));
    const lanes = new Map<string, ExecutionPlanNode[]>();
    for (const ln of laneNames) lanes.set(ln, []);
    for (const n of creatableNodes) {
      lanes.get(n.role || 'service')!.push(n);
    }

    const placements: Record<string, NodeBoxPlacement> = {};
    let cursorY = origin.y;
    for (const ln of laneNames) {
      const items = (lanes.get(ln) ?? []).sort((a, b) => a.layerIndex - b.layerIndex);
      if (items.length === 0) continue;
      let laneH = 0;
      let cursorX = origin.x;
      for (const n of items) {
        const sz = sized.get(n.ref) ?? { w: 210, h: 96 };
        const x = snap(origin.x + Math.max(items.indexOf(n) * (sz.w + gapX), n.layerIndex * (240 + gapX)));
        const adjustedX = Math.max(cursorX, x);
        placements[n.ref] = { x: snap(adjustedX), y: snap(cursorY), width: sz.w, height: sz.h };
        cursorX = adjustedX + sz.w + gapX;
        laneH = Math.max(laneH, sz.h);
      }
      cursorY += laneH + gapY * 1.2;
    }
    return placements;
  }

  // 4. Side-by-Side Comparison Matrix Layout
  if (intent.diagramType === 'comparison' && creatableNodes.length >= 3) {
    const hub = creatableNodes[0];
    const hubSz = sized.get(hub.ref) ?? { w: 280, h: 96 };
    const others = creatableNodes.slice(1);
    const colA = others.filter((_, idx) => idx % 2 === 0);
    const colB = others.filter((_, idx) => idx % 2 === 1);
    const colW = Math.max(240, ...others.map((o) => sized.get(o.ref)?.w ?? 240));
    const colGap = 110;
    const totalW = colW * 2 + colGap;

    const placements: Record<string, NodeBoxPlacement> = {
      [hub.ref]: {
        x: snap(origin.x + totalW / 2 - hubSz.w / 2),
        y: snap(origin.y),
        width: hubSz.w,
        height: hubSz.h,
      },
    };

    const startY = origin.y + hubSz.h + gapY;
    [colA, colB].forEach((col, colIdx) => {
      let cy = startY;
      const cx = origin.x + colIdx * (colW + colGap);
      for (const n of col) {
        const sz = sized.get(n.ref) ?? { w: colW, h: 100 };
        placements[n.ref] = {
          x: snap(cx),
          y: snap(cy),
          width: colW,
          height: sz.h,
        };
        cy += sz.h + gapY * 0.85;
      }
    });
    return placements;
  }

  return null;
}
