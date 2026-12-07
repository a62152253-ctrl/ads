import type {
  RenderPrimitive,
  ShapeInstance,
  ShapeManifest,
  ShapeRendererResult,
  SmartIconName,
} from './types';
import { scalePorts } from './renderPrimitives';

export type ExtendedRendererFn = (
  instance: ShapeInstance,
  manifest: ShapeManifest,
) => ShapeRendererResult;

function xStr(inst: ShapeInstance, m: ShapeManifest, key: string, fb = ''): string {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'string') return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'string' ? def : fb;
}

function xNum(inst: ShapeInstance, m: ShapeManifest, key: string, fb = 0): number {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'number' ? def : fb;
}

function xTitle(inst: ShapeInstance, m: ShapeManifest): string {
  const slotKey = m.textSlots?.[0]?.propKey ?? 'title';
  const raw = inst.boundText ?? inst.props[slotKey] ?? m.defaultProps?.[slotKey];
  return typeof raw === 'string' && raw.length > 0 ? raw : m.title;
}

function makeExtResult(
  primitives: RenderPrimitive[],
  inst: ShapeInstance,
  m: ShapeManifest,
): ShapeRendererResult {
  const w = Math.max(40, inst.width);
  const h = Math.max(36, inst.height);
  return {
    primitives,
    ports: scalePorts(m.ports, w, h),
    textBounds: { x: 10, y: 8, w: Math.max(24, w - 20), h: Math.max(20, h - 16) },
    hitBounds: { x: 0, y: 0, w, h },
  };
}

/**
 * Browser/App Viewport Frame with top window chrome & address pill.
 */
export const renderWireframeDeviceFrame: ExtendedRendererFn = (inst, m) => {
  const w = Math.max(200, inst.width);
  const h = Math.max(120, inst.height);
  const title = xTitle(inst, m);
  const url = xStr(inst, m, 'url', 'app.workspace.io');
  const subtitle = xStr(inst, m, 'subtitle', 'Responsive UI Canvas');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: 28, rx: 10, stroke: 'inherit', fill: '#f1f5f9' },
    { type: 'ellipse', x: 10, y: 9, w: 9, h: 9, stroke: '#ef4444', fill: '#f87171' },
    { type: 'ellipse', x: 23, y: 9, w: 9, h: 9, stroke: '#f59e0b', fill: '#fbbf24' },
    { type: 'ellipse', x: 36, y: 9, w: 9, h: 9, stroke: '#10b981', fill: '#34d399' },
    { type: 'rect', x: 54, y: 5, w: Math.max(60, w - 66), h: 18, rx: 6, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 },
    { type: 'text', x: 62, y: 8, w: w - 80, text: url, fontSize: 10, fontFamily: 'cascadia', color: '#475569' },
    { type: 'text', x: 14, y: 40, w: w - 28, text: title, fontSize: 13, bold: true, color: '#0f172a' },
    { type: 'text', x: 14, y: 60, w: w - 28, text: subtitle, fontSize: 10.5, color: '#64748b' },
  ];
  return makeExtResult(prims, inst, m);
};

/**
 * Partitioned Message Queue / Kafka Topic Node with partition slots.
 */
export const renderQueueBrokerStream: ExtendedRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(88, inst.height);
  const title = xTitle(inst, m);
  const partitions = Math.max(2, Math.min(6, xNum(inst, m, 'partitions', 4)));
  const subtitle = xStr(inst, m, 'subtitle', 'Partitioned Event Stream');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 10, y: 10, name: 'queue', size: 17, color: inst.style.strokeColor },
    { type: 'text', x: 32, y: 10, w: w - 98, text: title, fontSize: 12.5, bold: true },
    { type: 'badge', x: w - 64, y: 8, w: 54, h: 18, text: `P=${partitions}`, bg: '#0369a1', fg: '#ffffff', fontSize: 9 },
  ];

  const slotW = (w - 28 - (partitions - 1) * 5) / partitions;
  for (let i = 0; i < partitions; i++) {
    const sx = 12 + i * (slotW + 5);
    prims.push({
      type: 'rect',
      x: sx,
      y: 36,
      w: slotW,
      h: 22,
      rx: 4,
      stroke: '#0284c7',
      fill: '#ffffff',
      strokeWidth: 1,
    });
    prims.push({
      type: 'text',
      x: sx + slotW / 2,
      y: 41,
      w: slotW - 4,
      text: `p${i}`,
      align: 'center',
      fontSize: 9,
      fontFamily: 'cascadia',
      color: '#0369a1',
    });
  }

  prims.push({ type: 'text', x: 12, y: h - 20, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' });
  return makeExtResult(prims, inst, m);
};

/**
 * Microservice Mesh Node showing sidecar tag, protocol/port pill & healthy status dot.
 */
export const renderMicroserviceMeshNode: ExtendedRendererFn = (inst, m) => {
  const w = Math.max(176, inst.width);
  const h = Math.max(92, inst.height);
  const title = xTitle(inst, m);
  const protocol = xStr(inst, m, 'protocol', 'gRPC');
  const subtitle = xStr(inst, m, 'subtitle', 'Stateless Mesh Workload');
  const icon = xStr(inst, m, 'icon', 'server') as SmartIconName;

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 12, y: 11, name: icon, size: 17, color: inst.style.strokeColor },
    { type: 'text', x: 34, y: 11, w: w - 98, text: title, fontSize: 13, bold: true },
    { type: 'ellipse', x: w - 20, y: 13, w: 9, h: 9, stroke: '#15803d', fill: '#22c55e' },
    { type: 'text', x: 12, y: 36, w: w - 24, text: subtitle, fontSize: 10.5, color: '#475569' },
    { type: 'badge', x: 12, y: h - 26, w: 54, h: 18, text: protocol.slice(0, 8), bg: '#e0e7ff', fg: '#3730a3', border: '#6366f1', fontSize: 9 },
    { type: 'badge', x: 72, y: h - 26, w: 56, h: 18, text: 'ENVOY', bg: '#f1f5f9', fg: '#334155', border: '#94a3b8', fontSize: 9 },
  ];
  return makeExtResult(prims, inst, m);
};

/**
 * Checklist Matrix Card showing crisp `[x]` and `[ ]` action rows inside the canvas shape.
 */
export const renderChecklistMatrixCard: ExtendedRendererFn = (inst, m) => {
  const w = Math.max(190, inst.width);
  const h = Math.max(108, inst.height);
  const title = xTitle(inst, m);
  const items = xStr(inst, m, 'itemsText', '[x]Schema ready\n[x]Unit tests\n[ ]Canary deploy')
    .split('\n')
    .filter(Boolean)
    .slice(0, 4);

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: 28, rx: 8, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 10, y: 6, name: 'check', size: 15, color: inst.style.strokeColor },
    { type: 'text', x: 30, y: 7, w: w - 42, text: title, fontSize: 12, bold: true },
  ];

  items.forEach((raw, idx) => {
    const done = raw.trim().startsWith('[x]') || raw.trim().startsWith('✓');
    const clean = raw.replace(/^\[[ x✓]\]\s*/, '').trim();
    const ry = 36 + idx * 18;
    if (ry + 14 < h) {
      prims.push({
        type: 'rect',
        x: 12,
        y: ry + 1,
        w: 11,
        h: 11,
        rx: 3,
        stroke: done ? '#16a34a' : '#94a3b8',
        fill: done ? '#dcfce7' : '#ffffff',
        strokeWidth: 1.2,
      });
      prims.push({
        type: 'text',
        x: 29,
        y: ry,
        w: w - 40,
        text: clean,
        fontSize: 10.5,
        color: done ? '#166534' : '#334155',
      });
    }
  });
  return makeExtResult(prims, inst, m);
};

/**
 * Roadmaps & Timeline Milestone Card with stage pill & SLA marker.
 */
export const renderTimelineMilestoneBar: ExtendedRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(88, inst.height);
  const title = xTitle(inst, m);
  const eta = xStr(inst, m, 'eta', 'Q1 2027');
  const subtitle = xStr(inst, m, 'subtitle', 'Milestone deliverable & launch check');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 11, y: 11, name: 'clock', size: 16, color: inst.style.strokeColor },
    { type: 'text', x: 32, y: 11, w: w - 104, text: title, fontSize: 12.5, bold: true },
    { type: 'badge', x: w - 68, y: 9, w: 58, h: 18, text: eta, bg: '#312e81', fg: '#ffffff', fontSize: 9 },
    { type: 'text', x: 12, y: 38, w: w - 24, text: subtitle, fontSize: 10.5, color: '#334155' },
  ];
  return makeExtResult(prims, inst, m);
};

export const EXTENDED_PACK_RENDERER_REGISTRY: Record<string, ExtendedRendererFn> = {
  renderWireframeDeviceFrame,
  renderQueueBrokerStream,
  renderMicroserviceMeshNode,
  renderChecklistMatrixCard,
  renderTimelineMilestoneBar,
};
