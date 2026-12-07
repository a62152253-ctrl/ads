import type {
  RenderPrimitive,
  ShapeInstance,
  ShapeManifest,
  ShapeRendererResult,
  SmartIconName,
} from './types';
import { scalePorts } from './renderPrimitives';

export type ProRendererFn = (
  instance: ShapeInstance,
  manifest: ShapeManifest,
) => ShapeRendererResult;

function pStr(inst: ShapeInstance, m: ShapeManifest, key: string, fb = ''): string {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'string') return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'string' ? def : fb;
}

function pNum(inst: ShapeInstance, m: ShapeManifest, key: string, fb = 0): number {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'number' ? def : fb;
}

function pBool(inst: ShapeInstance, m: ShapeManifest, key: string, fb = false): boolean {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'boolean') return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'boolean' ? def : fb;
}

function pTitle(inst: ShapeInstance, m: ShapeManifest): string {
  const slotKey = m.textSlots?.[0]?.propKey ?? 'title';
  const raw = inst.boundText ?? inst.props[slotKey] ?? m.defaultProps?.[slotKey];
  return typeof raw === 'string' && raw.length > 0 ? raw : m.title;
}

function makeProResult(
  primitives: RenderPrimitive[],
  instance: ShapeInstance,
  manifest: ShapeManifest,
): ShapeRendererResult {
  const w = Math.max(40, instance.width);
  const h = Math.max(36, instance.height);
  return {
    primitives,
    ports: scalePorts(manifest.ports, w, h),
    textBounds: { x: 10, y: 8, w: Math.max(24, w - 20), h: Math.max(20, h - 16) },
    hitBounds: { x: 0, y: 0, w, h },
  };
}

export const renderAgentPipeline: ProRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(90, inst.height);
  const title = pTitle(inst, m);
  const subtitle = pStr(inst, m, 'subtitle', 'Think · Act · Verify');
  const model = pStr(inst, m, 'model', 'LLM + Tools');
  const guardrails = pBool(inst, m, 'guardrails', true);
  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: 'inherit' },
    { type: 'rect', x: 0, y: 0, w, h: 28, rx: 10, stroke: 'inherit', fill: '#e0e7ff' },
    { type: 'icon', x: 10, y: 6, name: 'cpu', size: 16, color: '#4338ca' },
    { type: 'text', x: 32, y: 7, w: w - 110, text: title, fontSize: 12, bold: true, color: '#1e1b4b' },
    { type: 'badge', x: w - 76, y: 5, w: 68, h: 18, text: model, bg: '#4338ca', fg: '#ffffff', fontSize: 9 },
  ];

  const steps = ['Plan', 'Tools', 'Verify'];
  const sw = Math.max(42, (w - 44) / 3);
  const sy = 38;
  const sh = Math.max(26, h - 66);
  steps.forEach((step, idx) => {
    const sx = 12 + idx * (sw + 10);
    prims.push({ type: 'rect', x: sx, y: sy, w: sw, h: sh, rx: 6, stroke: '#6366f1', fill: '#ffffff', strokeWidth: 1.25 });
    prims.push({ type: 'text', x: sx + sw / 2, y: sy + sh / 2 - 6, w: sw - 8, text: step, align: 'center', fontSize: 10, bold: true, color: '#312e81' });
    if (idx < steps.length - 1) {
      prims.push({ type: 'line', points: [[sx + sw, sy + sh / 2], [sx + sw + 10, sy + sh / 2]], stroke: '#4f46e5', arrowEnd: true });
    }
  });

  prims.push({ type: 'text', x: 12, y: h - 20, w: w - 96, text: subtitle, fontSize: 10, color: '#475569' });
  if (guardrails) {
    prims.push({ type: 'badge', x: w - 82, y: h - 22, w: 72, h: 16, text: 'Guardrails ✓', bg: '#d3f9d8', fg: '#1b6b3a', fontSize: 8 });
  }
  return makeProResult(prims, inst, m);
};

export const renderDataWarehouse: ProRendererFn = (inst, m) => {
  const w = Math.max(160, inst.width);
  const h = Math.max(96, inst.height);
  const title = pTitle(inst, m);
  const tier = pStr(inst, m, 'tier', 'GOLD');
  const subtitle = pStr(inst, m, 'subtitle', 'Partitioned · Clustered');
  const tierBg = tier.toUpperCase() === 'BRONZE' ? '#fed7aa' : tier.toUpperCase() === 'SILVER' ? '#e2e8f0' : '#fef08a';
  const tierFg = tier.toUpperCase() === 'BRONZE' ? '#9a3412' : tier.toUpperCase() === 'SILVER' ? '#334155' : '#854d0e';

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: 28, rx: 8, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 10, y: 6, name: 'db', size: 16, color: inst.style.strokeColor },
    { type: 'text', x: 32, y: 7, w: w - 96, text: title, fontSize: 12, bold: true },
    { type: 'badge', x: w - 62, y: 5, w: 54, h: 18, text: tier, bg: tierBg, fg: tierFg, fontSize: 9 },
  ];

  const colW = (w - 32) / 3;
  for (let i = 0; i < 3; i += 1) {
    prims.push({ type: 'rect', x: 10 + i * (colW + 6), y: 36, w: colW, h: Math.max(24, h - 64), rx: 4, stroke: '#cbd5e1', fill: '#f8fafc', strokeWidth: 1 });
    prims.push({ type: 'line', points: [[14 + i * (colW + 6), 48], [10 + i * (colW + 6) + colW - 4, 48]], stroke: '#94a3b8', strokeWidth: 1 });
  }
  prims.push({ type: 'text', x: 12, y: h - 20, w: w - 24, text: subtitle, fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
  return makeProResult(prims, inst, m);
};

export const renderStateMachine: ProRendererFn = (inst, m) => {
  const w = Math.max(160, inst.width);
  const h = Math.max(82, inst.height);
  const title = pTitle(inst, m);
  const statesRaw = pStr(inst, m, 'states', 'Pending -> Active -> Done');
  const states = statesRaw.split(/\s*(?:->|,)\s*/).filter(Boolean).slice(0, 3);
  const list = states.length >= 2 ? states : ['Init', 'Active', 'Closed'];

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: 'inherit' },
    { type: 'text', x: 12, y: 8, w: w - 24, text: title, fontSize: 12, bold: true },
  ];

  const sw = Math.max(46, (w - 42) / list.length);
  const sy = 34;
  const sh = Math.max(28, h - 46);
  list.forEach((st, idx) => {
    const sx = 12 + idx * (sw + 10);
    prims.push({ type: 'rect', x: sx, y: sy, w: sw, h: sh, rx: sh / 2, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: sx + sw / 2, y: sy + sh / 2 - 6, w: sw - 8, text: st, align: 'center', fontSize: 10, bold: true });
    if (idx < list.length - 1) {
      prims.push({ type: 'line', points: [[sx + sw, sy + sh / 2], [sx + sw + 10, sy + sh / 2]], stroke: 'inherit', arrowEnd: true });
    }
  });
  return makeProResult(prims, inst, m);
};

export const renderGaugeMetric: ProRendererFn = (inst, m) => {
  const w = Math.max(150, inst.width);
  const h = Math.max(96, inst.height);
  const title = pTitle(inst, m);
  const pct = Math.max(0, Math.min(100, pNum(inst, m, 'percent', 94)));
  const unit = pStr(inst, m, 'unit', '%');
  const subtitle = pStr(inst, m, 'subtitle', 'Target >= 99.0%');
  const ok = pct >= 80;
  const barColor = ok ? '#2f9e44' : pct >= 50 ? '#f08c00' : '#e03131';

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' },
    { type: 'text', x: 14, y: 10, w: w - 28, text: title, fontSize: 12, bold: true, color: '#475569' },
    { type: 'text', x: 14, y: 30, w: w - 28, text: `${pct}${unit}`, fontSize: 22, bold: true, color: '#0f172a' },
    { type: 'rect', x: 14, y: h - 36, w: w - 28, h: 10, rx: 5, stroke: '#e2e8f0', fill: '#f1f5f9', strokeWidth: 1 },
    { type: 'rect', x: 14, y: h - 36, w: Math.max(8, ((w - 28) * pct) / 100), h: 10, rx: 5, stroke: barColor, fill: barColor },
    { type: 'text', x: 14, y: h - 19, w: w - 28, text: subtitle, fontSize: 10, color: '#64748b' },
  ];
  return makeProResult(prims, inst, m);
};

export const renderJsonSchemaCard: ProRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(100, inst.height);
  const title = pTitle(inst, m);
  const method = pStr(inst, m, 'method', 'JSON');
  const fields = pStr(inst, m, 'fieldsText', 'id: string\nstatus: "ok"\nts: number').split('\n').slice(0, 4);

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#0f172a' },
    { type: 'badge', x: 10, y: 9, w: 46, h: 18, text: method, bg: '#22c55e', fg: '#052e16', fontSize: 9 },
    { type: 'text', x: 62, y: 11, w: w - 74, text: title, fontSize: 12, fontFamily: 'cascadia', bold: true, color: '#f8fafc' },
    { type: 'line', points: [[10, 34], [w - 10, 34]], stroke: '#334155', strokeWidth: 1 },
  ];

  fields.forEach((f, idx) => {
    const fy = 42 + idx * 17;
    if (fy + 14 < h) {
      prims.push({ type: 'text', x: 12, y: fy, w: w - 24, text: f.trim(), fontSize: 10, fontFamily: 'cascadia', color: '#93c5fd' });
    }
  });
  return makeProResult(prims, inst, m);
};

export const renderArchitectureZone: ProRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(120, inst.height);
  const title = pTitle(inst, m);
  const zoneTag = pStr(inst, m, 'zoneTag', 'ZONE');
  const subtitle = pStr(inst, m, 'subtitle', '');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 10, w, h: h - 10, rx: 10, stroke: 'inherit', fill: 'inherit', strokeStyle: 'dashed', opacity: 0.9 },
    { type: 'badge', x: 12, y: 0, w: Math.min(w - 24, Math.max(96, title.length * 7 + 58)), h: 22, text: `${zoneTag} · ${title}`, bg: inst.style.strokeColor || '#1971c2', fg: '#ffffff', fontSize: 10 },
  ];
  if (subtitle) {
    prims.push({ type: 'text', x: 14, y: 30, w: w - 28, text: subtitle, fontSize: 11, color: '#475569' });
  }
  return makeProResult(prims, inst, m);
};

export const renderComparisonMatrix: ProRendererFn = (inst, m) => {
  const w = Math.max(200, inst.width);
  const h = Math.max(110, inst.height);
  const title = pTitle(inst, m);
  const rows = pStr(inst, m, 'rowsText', 'Latency | Fast | Medium\nCost | Low | High\nScale | Auto | Manual').split('\n').slice(0, 4);

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: 30, rx: 8, stroke: 'inherit', fill: 'inherit' },
    { type: 'text', x: 12, y: 8, w: w - 24, text: title, fontSize: 12, bold: true },
  ];

  rows.forEach((row, idx) => {
    const ry = 36 + idx * 22;
    if (ry + 18 < h) {
      prims.push({ type: 'rect', x: 8, y: ry, w: w - 16, h: 19, rx: 4, stroke: '#e2e8f0', fill: idx % 2 === 0 ? '#f8fafc' : '#ffffff', strokeWidth: 1 });
      prims.push({ type: 'text', x: 14, y: ry + 3, w: w - 28, text: row.trim(), fontSize: 10, fontFamily: 'cascadia', color: '#334155' });
    }
  });
  return makeProResult(prims, inst, m);
};

export const renderPromptTemplateCard: ProRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(96, inst.height);
  const title = pTitle(inst, m);
  const role = pStr(inst, m, 'role', 'SYSTEM');
  const subtitle = pStr(inst, m, 'subtitle', 'Context + Tools + JSON Schema');
  const icon = pStr(inst, m, 'icon', 'code') as SmartIconName;

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 12, y: 11, name: icon, size: 17, color: inst.style.strokeColor },
    { type: 'text', x: 34, y: 11, w: w - 98, text: title, fontSize: 13, bold: true },
    { type: 'badge', x: w - 64, y: 9, w: 54, h: 18, text: role, bg: '#ede9fe', fg: '#5b21b6', border: '#8b5cf6', fontSize: 9 },
    { type: 'rect', x: 10, y: 36, w: w - 20, h: Math.max(30, h - 46), rx: 6, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 },
    { type: 'text', x: 18, y: 44, w: w - 36, text: subtitle, fontSize: 10, fontFamily: 'cascadia', color: '#334155' },
  ];
  return makeProResult(prims, inst, m);
};

export const PRO_RENDERER_REGISTRY: Record<string, ProRendererFn> = {
  renderAgentPipeline,
  renderDataWarehouse,
  renderStateMachine,
  renderGaugeMetric,
  renderJsonSchemaCard,
  renderArchitectureZone,
  renderComparisonMatrix,
  renderPromptTemplateCard,
};
