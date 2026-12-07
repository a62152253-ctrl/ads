import type {
  RenderPrimitive,
  ShapeInstance,
  ShapeManifest,
  ShapeRendererResult,
  SmartIconName,
} from './types';
import { scalePorts } from './renderPrimitives';

export type AdvFlowRendererFn = (
  instance: ShapeInstance,
  manifest: ShapeManifest,
) => ShapeRendererResult;

function afStr(inst: ShapeInstance, m: ShapeManifest, key: string, fb = ''): string {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'string') return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'string' ? def : fb;
}

function afTitle(inst: ShapeInstance, m: ShapeManifest): string {
  const slotKey = m.textSlots?.[0]?.propKey ?? 'title';
  const raw = inst.boundText ?? inst.props[slotKey] ?? m.defaultProps?.[slotKey];
  return typeof raw === 'string' && raw.length > 0 ? raw : m.title;
}

function makeAdvResult(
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
 * Multi-Lane Dynamic Swimlane Container Card (2 to 5 lanes with color headers).
 */
export const renderSwimlaneContainerPro: AdvFlowRendererFn = (inst, m) => {
  const w = Math.max(260, inst.width);
  const h = Math.max(160, inst.height);
  const title = afTitle(inst, m);
  const lanes = afStr(inst, m, 'lanes', 'Client\nGateway\nWorker\nStorage')
    .split('\n')
    .filter(Boolean)
    .slice(0, 5);

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: 'rgba(255,255,255,0.85)' },
    { type: 'rect', x: 0, y: 0, w, h: 30, rx: 10, stroke: 'inherit', fill: '#e0e7ff' },
    { type: 'icon', x: 10, y: 7, name: 'layers', size: 15, color: '#4338ca' },
    { type: 'text', x: 30, y: 8, w: w - 42, text: title, fontSize: 12, bold: true, color: '#1e1b4b' },
  ];

  const count = Math.max(1, lanes.length);
  const laneH = (h - 36) / count;
  lanes.forEach((lbl, idx) => {
    const ly = 34 + idx * laneH;
    prims.push({
      type: 'rect',
      x: 4,
      y: ly,
      w: w - 8,
      h: Math.max(22, laneH - 4),
      rx: 6,
      stroke: '#cbd5e1',
      fill: idx % 2 === 0 ? '#f8fafc' : '#ffffff',
      strokeWidth: 1,
    });
    prims.push({
      type: 'rect',
      x: 4,
      y: ly,
      w: 84,
      h: Math.max(22, laneH - 4),
      rx: 6,
      stroke: '#cbd5e1',
      fill: '#f1f5f9',
      strokeWidth: 1,
    });
    prims.push({
      type: 'text',
      x: 10,
      y: ly + Math.max(4, laneH / 2 - 7),
      w: 72,
      text: lbl.trim(),
      fontSize: 10,
      bold: true,
      color: '#334155',
    });
  });

  return makeAdvResult(prims, inst, m);
};

/**
 * REST / gRPC Endpoint Contract Card with Method Chip & Latency Target.
 */
export const renderApiEndpointSpecPro: AdvFlowRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(92, inst.height);
  const title = afTitle(inst, m);
  const method = afStr(inst, m, 'method', 'POST').toUpperCase();
  const sla = afStr(inst, m, 'sla', 'p95 < 45ms');
  const subtitle = afStr(inst, m, 'subtitle', '/v2/atomic/commit · JSON Schema');

  const methodBg =
    method === 'GET'
      ? '#0284c7'
      : method === 'POST'
        ? '#15803d'
        : method === 'DELETE'
          ? '#be123c'
          : '#6d28d9';

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' },
    { type: 'badge', x: 10, y: 10, w: 46, h: 18, text: method.slice(0, 6), bg: methodBg, fg: '#ffffff', fontSize: 9 },
    { type: 'text', x: 62, y: 12, w: w - 74, text: title, fontSize: 12, fontFamily: 'cascadia', bold: true, color: '#0f172a' },
    { type: 'text', x: 12, y: 38, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' },
    { type: 'badge', x: 12, y: h - 25, w: 78, h: 17, text: sla, bg: '#f1f5f9', fg: '#334155', border: '#cbd5e1', fontSize: 9 },
  ];
  return makeAdvResult(prims, inst, m);
};

/**
 * Data Engineering / Stream Operator Card (Flink, Spark, Iceberg, DuckDB, dbt).
 */
export const renderDataEngineOperator: AdvFlowRendererFn = (inst, m) => {
  const w = Math.max(176, inst.width);
  const h = Math.max(92, inst.height);
  const title = afTitle(inst, m);
  const engineName = afStr(inst, m, 'engine', 'ENGINE');
  const subtitle = afStr(inst, m, 'subtitle', 'Distributed Transform Node');
  const icon = afStr(inst, m, 'icon', 'db') as SmartIconName;

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'rect', x: 0, y: 0, w, h: 28, rx: 8, stroke: 'inherit', fill: '#ecfeff' },
    { type: 'icon', x: 10, y: 6, name: icon, size: 15, color: '#0e7490' },
    { type: 'text', x: 30, y: 7, w: w - 104, text: title, fontSize: 12, bold: true, color: '#164e63' },
    { type: 'badge', x: w - 68, y: 5, w: 60, h: 18, text: engineName.slice(0, 8), bg: '#0891b2', fg: '#ffffff', fontSize: 9 },
    { type: 'text', x: 12, y: 38, w: w - 24, text: subtitle, fontSize: 10.5, color: '#334155' },
  ];
  return makeAdvResult(prims, inst, m);
};

/**
 * Business CRM / ERP Integration Tile with bi-directional sync tag.
 */
export const renderBusinessIntegrationCard: AdvFlowRendererFn = (inst, m) => {
  const w = Math.max(176, inst.width);
  const h = Math.max(90, inst.height);
  const title = afTitle(inst, m);
  const vendor = afStr(inst, m, 'vendor', 'SYNC');
  const subtitle = afStr(inst, m, 'subtitle', 'Bi-directional Webhook + API');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' },
    { type: 'icon', x: 12, y: 12, name: 'plug', size: 16, color: inst.style.strokeColor },
    { type: 'text', x: 34, y: 12, w: w - 102, text: title, fontSize: 12.5, bold: true, color: '#0f172a' },
    { type: 'badge', x: w - 64, y: 10, w: 54, h: 18, text: vendor.slice(0, 8), bg: '#ede9fe', fg: '#5b21b6', fontSize: 9 },
    { type: 'line', points: [[12, 36], [w - 12, 36]], stroke: '#e2e8f0', strokeWidth: 1 },
    { type: 'text', x: 12, y: 46, w: w - 24, text: subtitle, fontSize: 10.5, color: '#475569' },
  ];
  return makeAdvResult(prims, inst, m);
};

export const ADV_FLOW_RENDERER_REGISTRY: Record<string, AdvFlowRendererFn> = {
  renderSwimlaneContainerPro,
  renderApiEndpointSpecPro,
  renderDataEngineOperator,
  renderBusinessIntegrationCard,
};
