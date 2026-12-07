import type {
  RenderPrimitive,
  ShapeInstance,
  ShapeManifest,
  ShapeRendererResult,
  SmartIconName,
} from './types';
import { nx, ny, scalePorts } from './renderPrimitives';
import { ADV_FLOW_RENDERER_REGISTRY } from './renderersAdvancedFlow';
import { DOMAIN_RENDERER_REGISTRY } from './renderersDomain';
import { EXTENDED_PACK_RENDERER_REGISTRY } from './renderersExtendedPack';
import { PRO_RENDERER_REGISTRY } from './renderersPro';

export type SmartRendererFn = (
  instance: ShapeInstance,
  manifest: ShapeManifest,
) => ShapeRendererResult;

function pStr(instance: ShapeInstance, manifest: ShapeManifest, key: string, fallback = ''): string {
  const v = instance.props[key] ?? manifest.defaultProps?.[key];
  if (typeof v === 'string') return v;
  const schemaDef = manifest.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof schemaDef === 'string' ? schemaDef : fallback;
}

function pNum(instance: ShapeInstance, manifest: ShapeManifest, key: string, fallback = 0): number {
  const v = instance.props[key] ?? manifest.defaultProps?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const schemaDef = manifest.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof schemaDef === 'number' ? schemaDef : fallback;
}

function pBool(instance: ShapeInstance, manifest: ShapeManifest, key: string, fallback = false): boolean {
  const v = instance.props[key] ?? manifest.defaultProps?.[key];
  if (typeof v === 'boolean') return v;
  const schemaDef = manifest.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof schemaDef === 'boolean' ? schemaDef : fallback;
}

function pTitle(instance: ShapeInstance, manifest: ShapeManifest): string {
  const slotKey = manifest.textSlots?.[0]?.propKey ?? 'title';
  const raw = instance.boundText ?? instance.props[slotKey] ?? manifest.defaultProps?.[slotKey];
  if (typeof raw === 'string' && raw.length > 0) return raw;
  return manifest.title;
}

function statusColors(status: string): { bg: string; fg: string; dot: string } {
  if (status === 'degraded' || status === 'warn' || status === 'half') {
    return { bg: '#fff3bf', fg: '#9c4221', dot: '#f59f00' };
  }
  if (status === 'down' || status === 'error' || status === 'open') {
    return { bg: '#ffe3e3', fg: '#a61e4d', dot: '#e03131' };
  }
  if (status === 'syncing' || status === 'beta' || status === 'draft') {
    return { bg: '#e5dbff', fg: '#4338ca', dot: '#7950f2' };
  }
  return { bg: '#d3f9d8', fg: '#1b6b3a', dot: '#2f9e44' };
}

function makeStandardResult(
  primitives: RenderPrimitive[],
  instance: ShapeInstance,
  manifest: ShapeManifest,
  textBounds?: { x: number; y: number; w: number; h: number },
): ShapeRendererResult {
  const w = Math.max(20, instance.width);
  const h = Math.max(20, instance.height);
  return {
    primitives,
    ports: scalePorts(manifest.ports, w, h),
    textBounds: textBounds ?? { x: 8, y: 8, w: Math.max(20, w - 16), h: Math.max(20, h - 16) },
    hitBounds: { x: 0, y: 0, w, h },
  };
}

// 1. FLOWCHART & PROCESS RENDERERS
export const renderFlowNode: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(40, instance.width);
  const h = Math.max(32, instance.height);
  const shape = pStr(instance, manifest, 'flowShape', 'step');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const variant = pStr(instance, manifest, 'variant', 'standard');
  const stroke = instance.style.strokeColor;
  const fill = instance.style.backgroundColor;
  const prims: RenderPrimitive[] = [];

  if (shape === 'capsule') {
    const isEnd = manifest.id === 'flow.end';
    const rx = h / 2;
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx, stroke: 'inherit', fill: 'inherit' });
    if (isEnd) {
      prims.push({ type: 'rect', x: 4, y: 4, w: w - 8, h: h - 8, rx: Math.max(8, rx - 4), stroke: 'inherit', fill: 'transparent', strokeWidth: 1 });
      prims.push({ type: 'rect', x: 16, y: h / 2 - 5, w: 10, h: 10, rx: 2, stroke: stroke, fill: stroke });
    } else {
      prims.push({
        type: 'polygon',
        points: [[18, h / 2 - 6], [28, h / 2], [18, h / 2 + 6]],
        stroke: stroke,
        fill: stroke,
      });
    }
    prims.push({
      type: 'text',
      x: w / 2 + 4,
      y: h / 2 - (subtitle && variant !== 'compact' ? 14 : 8),
      w: w - 42,
      text: title,
      align: 'center',
      fontSize: instance.style.fontSize,
      bold: true,
    });
    if (subtitle && variant !== 'compact') {
      prims.push({ type: 'text', x: w / 2 + 4, y: h / 2 + 3, w: w - 42, text: subtitle, align: 'center', fontSize: 10, color: '#475569' });
    }
  } else if (shape === 'diamond') {
    prims.push({ type: 'diamond', x: 0, y: 0, w, h, stroke: 'inherit', fill: 'inherit' });
    prims.push({
      type: 'text',
      x: w / 2,
      y: h / 2 - 9,
      w: w * 0.6,
      text: title,
      align: 'center',
      fontSize: Math.min(14, instance.style.fontSize),
      bold: true,
    });
    const yesLbl = pStr(instance, manifest, 'yesLabel', 'Tak');
    const noLbl = pStr(instance, manifest, 'noLabel', 'Nie');
    if (variant !== 'compact') {
      prims.push({ type: 'badge', x: w - 42, y: ny(50, h) - 10, w: 36, h: 20, text: yesLbl, bg: '#d3f9d8', fg: '#1b6b3a', border: '#2f9e44', fontSize: 10 });
      prims.push({ type: 'badge', x: nx(50, w) - 18, y: h - 22, w: 36, h: 20, text: noLbl, bg: '#ffe3e3', fg: '#a61e4d', border: '#e03131', fontSize: 10 });
    }
  } else if (shape === 'subprocess') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 6, stroke: 'inherit', fill: 'inherit' });
    const inset = Math.min(16, w * 0.1);
    prims.push({ type: 'line', points: [[inset, 0], [inset, h]], stroke: 'inherit' });
    prims.push({ type: 'line', points: [[w - inset, 0], [w - inset, h]], stroke: 'inherit' });
    prims.push({ type: 'icon', x: inset + 6, y: 8, name: 'layers', size: 15, color: stroke });
    prims.push({ type: 'text', x: w / 2 + 4, y: h / 2 - (subtitle ? 12 : 8), w: w - inset * 2 - 20, text: title, align: 'center', fontSize: instance.style.fontSize, bold: true });
    if (subtitle && variant !== 'compact') {
      prims.push({ type: 'text', x: w / 2, y: h - 22, w: w - inset * 2 - 12, text: subtitle, align: 'center', fontSize: 10, color: '#475569' });
    }
  } else if (shape === 'io') {
    const skew = Math.min(22, w * 0.14);
    prims.push({ type: 'polygon', points: [[skew, 0], [w, 0], [w - skew, h], [0, h]], stroke: 'inherit', fill: 'inherit' });
    const dir = pStr(instance, manifest, 'direction', 'IN/OUT');
    prims.push({ type: 'badge', x: skew + 6, y: 8, w: 46, h: 18, text: dir, bg: '#e7f5ff', fg: '#1864ab', border: '#1971c2', fontSize: 9 });
    const fmt = pStr(instance, manifest, 'format', 'JSON');
    if (variant !== 'compact') {
      prims.push({ type: 'badge', x: w - skew - 46, y: h - 24, w: 40, h: 16, text: fmt, bg: '#ffffff', fg: '#0c8599', border: '#0ca678', fontSize: 9 });
    }
    prims.push({ type: 'text', x: w / 2, y: h / 2 - 4, w: w - skew * 2 - 10, text: title, align: 'center', fontSize: instance.style.fontSize, bold: true });
  } else if (shape === 'db') {
    const capH = Math.min(24, h * 0.25);
    prims.push({ type: 'rect', x: 0, y: capH / 2, w, h: h - capH, rx: 0, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'ellipse', x: 0, y: 0, w, h: capH, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'ellipse', x: 0, y: h - capH, w, h: capH, stroke: 'inherit', fill: 'inherit' });
    const op = pStr(instance, manifest, 'operation', 'UPSERT');
    prims.push({ type: 'badge', x: w / 2 - 28, y: capH + 4, w: 56, h: 16, text: op, bg: '#ffffff', fg: '#0ca678', border: '#0ca678', fontSize: 9 });
    prims.push({ type: 'text', x: w / 2, y: capH + (h - capH * 2) * 0.45, w: w - 16, text: title, align: 'center', fontSize: 13, bold: true });
  } else if (shape === 'loop') {
    const boxH = h * 0.7;
    prims.push({ type: 'rect', x: 4, y: 4, w: w - 4, h: boxH - 4, rx: 10, stroke: stroke, fill: '#f3f0ff', opacity: 0.65 });
    prims.push({ type: 'rect', x: 0, y: 0, w: w - 4, h: boxH - 4, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: w / 2, y: boxH * 0.24, w: w - 22, text: title, align: 'center', fontSize: instance.style.fontSize, bold: true });
    prims.push({ type: 'text', x: w / 2, y: boxH * 0.56, w: w - 22, text: pStr(instance, manifest, 'condition', 'for (item of items)'), align: 'center', fontSize: 11, fontFamily: 'cascadia', color: '#475569' });
    prims.push({ type: 'line', points: [[w * 0.78, boxH - 4], [w * 0.78, h - 5], [w * 0.22, h - 5], [w * 0.22, boxH - 4]], stroke: 'inherit', arrowEnd: true });
  } else if (shape === 'split' || shape === 'merge') {
    const isSplit = shape === 'split';
    const branches = Math.max(2, Math.min(4, pNum(instance, manifest, 'branches', 2)));
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    const barX = isSplit ? w * 0.32 : w * 0.68;
    prims.push({ type: 'rect', x: barX - 4, y: 10, w: 8, h: h - 24, rx: 4, stroke: stroke, fill: stroke });
    if (isSplit) {
      prims.push({ type: 'line', points: [[8, h * 0.45], [barX - 4, h * 0.45]], arrowEnd: true });
      for (let i = 0; i < branches; i++) {
        const py = 16 + ((h - 38) / Math.max(1, branches - 1)) * i;
        prims.push({ type: 'line', points: [[barX + 4, py], [w - 10, py]], arrowEnd: true });
      }
    } else {
      for (let i = 0; i < branches; i++) {
        const py = 16 + ((h - 38) / Math.max(1, branches - 1)) * i;
        prims.push({ type: 'line', points: [[10, py], [barX - 4, py]], arrowEnd: true });
      }
      prims.push({ type: 'line', points: [[barX + 4, h * 0.45], [w - 8, h * 0.45]], arrowEnd: true });
    }
    prims.push({ type: 'text', x: w / 2, y: h - 18, w: w - 16, text: title, align: 'center', fontSize: 10, bold: true });
  } else if (shape === 'error') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: '#e03131', fill: fill === 'transparent' ? '#fff5f5' : 'inherit', strokeStyle: 'dashed' });
    prims.push({ type: 'icon', x: 10, y: 11, name: 'warn', size: 18, color: '#e03131' });
    prims.push({ type: 'badge', x: w - 62, y: 9, w: 52, h: 18, text: pStr(instance, manifest, 'errorCode', 'ERR 500'), bg: '#ffe3e3', fg: '#a61e4d', border: '#e03131', fontSize: 9 });
    prims.push({ type: 'text', x: 34, y: 12, w: w - 100, text: title, fontSize: 13, bold: true, color: '#a61e4d' });
    if (subtitle) {
      prims.push({ type: 'text', x: 12, y: 40, w: w - 24, text: subtitle, fontSize: 11, color: '#475569' });
    }
  } else if (shape === 'note') {
    const fold = Math.min(18, w * 0.14);
    prims.push({ type: 'polygon', points: [[0, 0], [w - fold, 0], [w, fold], [w, h], [0, h]], stroke: stroke, fill: fill === 'transparent' ? '#fff9db' : 'inherit' });
    prims.push({ type: 'rect', x: 0, y: 0, w: 6, h, rx: 0, stroke: stroke, fill: stroke });
    prims.push({ type: 'line', points: [[w - fold, 0], [w - fold, fold], [w, fold]], stroke: stroke, strokeWidth: 1 });
    prims.push({ type: 'text', x: 14, y: 12, w: w - 32, text: title, fontSize: 13, bold: true });
    if (subtitle) {
      prims.push({ type: 'text', x: 14, y: 34, w: w - 28, text: subtitle, fontSize: 11, color: '#475569' });
    }
  } else {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    const stepNum = pStr(instance, manifest, 'stepNumber', '01');
    const stepTag = pStr(instance, manifest, 'tag', 'ACTION');
    prims.push({ type: 'badge', x: 10, y: 8, w: 30, h: 18, text: stepNum, bg: '#1971c2', fg: '#ffffff', fontSize: 9 });
    if (stepTag && variant !== 'compact') {
      prims.push({ type: 'badge', x: w - 66, y: 8, w: 56, h: 18, text: stepTag, bg: '#fff4e6', fg: '#d9480f', border: '#f08c00', fontSize: 9 });
    }
    prims.push({ type: 'text', x: w / 2, y: h * 0.43, w: w - 20, text: title, align: 'center', fontSize: instance.style.fontSize, bold: true });
    if (subtitle && variant !== 'compact') {
      prims.push({ type: 'text', x: w / 2, y: h - 22, w: w - 20, text: subtitle, align: 'center', fontSize: 11, color: '#475569' });
    }
  }

  return makeStandardResult(prims, instance, manifest);
};

export const renderSwimlane: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(160, instance.width);
  const h = Math.max(100, instance.height);
  const title = pTitle(instance, manifest);
  const rawLanes = pStr(instance, manifest, 'lanes', 'Klient\nAPI\nBaza');
  const lanes = rawLanes.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  const safeLanes = lanes.length > 0 ? lanes : ['Tor 1', 'Tor 2'];
  const headerH = 30;
  const isVertical = pStr(instance, manifest, 'orientation', 'horizontal') === 'vertical';
  const laneBgPalette = ['#f8fafc', '#eef2ff', '#e6fcf5', '#fff4e6'];

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 6, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: headerH, rx: 6, stroke: 'inherit', fill: '#e2e8f0' },
    { type: 'text', x: 12, y: 7, w: w - 24, text: title, fontSize: 13, bold: true },
  ];

  if (isVertical) {
    const colW = w / safeLanes.length;
    safeLanes.forEach((lane, idx) => {
      const lx = idx * colW;
      prims.push({ type: 'rect', x: lx, y: headerH, w: colW, h: 26, rx: 0, stroke: 'inherit', fill: laneBgPalette[idx % laneBgPalette.length] });
      prims.push({ type: 'text', x: lx + colW / 2, y: headerH + 6, w: colW - 10, text: lane, align: 'center', fontSize: 11, bold: true });
      if (idx > 0) {
        prims.push({ type: 'line', points: [[lx, headerH + 26], [lx, h]], strokeWidth: 1, strokeStyle: 'dashed' });
      }
    });
  } else {
    const railW = Math.min(92, w * 0.25);
    const laneH = (h - headerH) / safeLanes.length;
    safeLanes.forEach((lane, idx) => {
      const ly = headerH + idx * laneH;
      prims.push({ type: 'rect', x: 0, y: ly, w: railW, h: laneH, rx: 0, stroke: 'inherit', fill: laneBgPalette[idx % laneBgPalette.length] });
      prims.push({ type: 'text', x: 8, y: ly + laneH / 2 - 7, w: railW - 14, text: lane, fontSize: 11, bold: true });
      if (idx > 0) {
        prims.push({ type: 'line', points: [[railW, ly], [w, ly]], strokeWidth: 1, strokeStyle: 'dashed' });
      }
    });
  }

  return makeStandardResult(prims, instance, manifest, { x: 10, y: 4, w: w - 20, h: 24 });
};

export const renderPipelineBlock: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(120, instance.width);
  const h = Math.max(54, instance.height);
  const mode = pStr(instance, manifest, 'pipelineMode', 'cicd');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const prims: RenderPrimitive[] = [];

  if (mode === 'fifo') {
    const cap = Math.max(3, Math.min(8, pNum(instance, manifest, 'slots', 5)));
    const filled = Math.max(0, Math.min(cap, pNum(instance, manifest, 'filled', 3)));
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 8, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 12, y: 7, w: w - 24, text: title, fontSize: 12, bold: true });
    prims.push({ type: 'line', points: [[6, h * 0.62], [22, h * 0.62]], arrowEnd: true });
    prims.push({ type: 'line', points: [[w - 22, h * 0.62], [w - 6, h * 0.62]], arrowEnd: true });
    const pipeX = 26;
    const pipeW = w - 52;
    const cellW = pipeW / cap;
    prims.push({ type: 'line', points: [[pipeX, 29], [pipeX + pipeW, 29]], strokeWidth: 1.5 });
    prims.push({ type: 'line', points: [[pipeX, h - 10], [pipeX + pipeW, h - 10]], strokeWidth: 1.5 });
    for (let i = 0; i < cap; i++) {
      prims.push({
        type: 'rect',
        x: pipeX + i * cellW + 2,
        y: 33,
        w: Math.max(6, cellW - 4),
        h: Math.max(14, h - 46),
        rx: 3,
        stroke: 'inherit',
        fill: i < filled ? '#ffd8a8' : '#ffffff',
      });
    }
  } else if (mode === 'cicd' || mode === 'saga') {
    const stages = pStr(instance, manifest, 'stages', mode === 'saga' ? 'Rezerwuj,Płatność,Wysyłka' : 'Build,Test,Stage,Prod')
      .split(/[,|\n]+/).map((s) => s.trim()).filter(Boolean);
    const list = stages.length > 0 ? stages : ['Step 1', 'Step 2', 'Step 3'];
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#f8fafc' });
    prims.push({ type: 'text', x: 12, y: 8, w: w - 80, text: title, fontSize: 12, bold: true });
    if (mode === 'cicd') {
      const ok = pBool(instance, manifest, 'passed', true);
      prims.push({ type: 'badge', x: w - 74, y: 6, w: 62, h: 18, text: ok ? 'PASS ✓' : 'FAIL ✕', bg: ok ? '#d3f9d8' : '#ffe3e3', fg: ok ? '#1b6b3a' : '#a61e4d', fontSize: 9 });
    }
    const gap = 14;
    const stepW = Math.max(38, (w - 24 - gap * (list.length - 1)) / list.length);
    const sy = 34;
    const sh = Math.max(28, h - (mode === 'saga' ? 68 : 46));
    list.forEach((st, i) => {
      const sx = 12 + i * (stepW + gap);
      prims.push({ type: 'rect', x: sx, y: sy, w: stepW, h: sh, rx: 6, stroke: 'inherit', fill: i === list.length - 1 ? '#d3f9d8' : '#ffffff' });
      prims.push({ type: 'text', x: sx + stepW / 2, y: sy + sh / 2 - 7, w: stepW - 8, text: st, align: 'center', fontSize: 11, bold: true });
      if (i < list.length - 1) {
        prims.push({ type: 'line', points: [[sx + stepW, sy + sh / 2], [sx + stepW + gap, sy + sh / 2]], arrowEnd: true });
      }
    });
    if (mode === 'saga') {
      prims.push({ type: 'line', points: [[w - 18, h - 18], [18, h - 18]], stroke: '#e03131', strokeStyle: 'dashed', arrowEnd: true });
      prims.push({ type: 'text', x: w / 2, y: h - 32, w: w - 40, text: pStr(instance, manifest, 'compensation', 'Kompensacja / Rollback'), align: 'center', fontSize: 10, color: '#e03131' });
    }
  } else if (mode === 'circuit') {
    const state = pStr(instance, manifest, 'state', 'CLOSED');
    const st = statusColors(state.toLowerCase());
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 96, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: w - 76, y: 8, w: 66, h: 20, text: state, bg: st.bg, fg: st.fg, border: st.dot, fontSize: 10 });
    // Physical switch diagram: connected when CLOSED, raised angled blade when HALF/OPEN
    const yWire = h * 0.66;
    prims.push({ type: 'line', points: [[16, yWire], [w * 0.36, yWire]], stroke: st.dot, strokeWidth: 2.5 });
    prims.push({ type: 'ellipse', x: w * 0.36 - 4, y: yWire - 4, w: 8, h: 8, stroke: st.dot, fill: st.dot });
    prims.push({ type: 'ellipse', x: w * 0.64 - 4, y: yWire - 4, w: 8, h: 8, stroke: st.dot, fill: '#ffffff' });
    prims.push({ type: 'line', points: [[w * 0.64, yWire], [w - 16, yWire]], stroke: st.dot, strokeWidth: 2.5 });
    const bridgeTipY = state === 'CLOSED' ? yWire : state === 'HALF' ? yWire - 11 : yWire - 20;
    prims.push({ type: 'line', points: [[w * 0.36, yWire], [w * 0.64, bridgeTipY]], stroke: st.dot, strokeWidth: 2.5 });
  } else if (mode === 'retry') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 12, y: 9, w: w - 68, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: w - 52, y: 8, w: 42, h: 18, text: `${pNum(instance, manifest, 'maxAttempts', 4)}x`, bg: '#f3f0ff', fg: '#5f3dc4', border: '#7950f2', fontSize: 10 });
    // Exponential delay staircase
    const bars = [12, 22, 34, 48];
    const bw = (w - 42) / bars.length;
    bars.forEach((bh, i) => {
      const ch = Math.min(h - 38, bh * 0.65);
      prims.push({ type: 'rect', x: 14 + i * (bw + 4), y: h - 10 - ch, w: bw, h: ch, rx: 3, stroke: '#7950f2', fill: '#e5dbff' });
    });
  } else if (mode === 'limiter') {
    const pct = Math.max(10, Math.min(100, pNum(instance, manifest, 'fillPct', 72)));
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    // Bucket meter on left
    prims.push({ type: 'rect', x: 12, y: 14, w: 22, h: h - 28, rx: 4, stroke: '#d9480f', fill: '#ffffff' });
    const fillH = ((h - 32) * pct) / 100;
    prims.push({ type: 'rect', x: 14, y: h - 16 - fillH, w: 18, h: fillH, rx: 2, stroke: '#d9480f', fill: pct > 85 ? '#ffa8a8' : '#ffd8a8' });
    prims.push({ type: 'text', x: 44, y: 12, w: w - 54, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: 44, y: 34, w: 84, h: 18, text: `${pNum(instance, manifest, 'limitRpm', 120)} req/m`, bg: '#fff4e6', fg: '#d9480f', border: '#f08c00', fontSize: 10 });
    if (subtitle) {
      prims.push({ type: 'text', x: 44, y: h - 20, w: w - 54, text: subtitle, fontSize: 10, color: '#475569' });
    }
  } else if (mode === 'cron') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 26, rx: 8, stroke: 'inherit', fill: '#e7f5ff' });
    prims.push({ type: 'icon', x: 10, y: 5, name: 'clock', size: 15, color: '#1971c2' });
    prims.push({ type: 'text', x: 30, y: 6, w: w - 42, text: pStr(instance, manifest, 'schedule', '0 2 * * *'), fontSize: 11, fontFamily: 'cascadia', bold: true });
    prims.push({ type: 'text', x: 12, y: 33, w: w - 24, text: title, fontSize: 13, bold: true });
    if (subtitle) {
      prims.push({ type: 'text', x: 12, y: 52, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' });
    }
  } else {
    // Timer circular dial + duration
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    const dialS = Math.min(40, h - 20);
    prims.push({ type: 'ellipse', x: 12, y: h / 2 - dialS / 2, w: dialS, h: dialS, stroke: '#f08c00', fill: '#fff3bf' });
    prims.push({ type: 'line', points: [[12 + dialS / 2, h / 2], [12 + dialS / 2, h / 2 - dialS * 0.28]], stroke: '#d9480f', strokeWidth: 2 });
    prims.push({ type: 'line', points: [[12 + dialS / 2, h / 2], [12 + dialS * 0.72, h / 2 + 4]], stroke: '#d9480f', strokeWidth: 2 });
    prims.push({ type: 'text', x: 20 + dialS, y: 14, w: w - dialS - 30, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: 20 + dialS, y: 38, w: 68, h: 18, text: pStr(instance, manifest, 'schedule', 'PT15M'), bg: '#fff4e6', fg: '#d9480f', border: '#f08c00', fontSize: 10 });
  }

  return makeStandardResult(prims, instance, manifest);
};

// 2. ARCHITECTURE & CLOUD RENDERERS — EACH WITH ITS OWN DISTINCT SILHOUETTE!
export const renderArchNode: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(96, instance.width);
  const h = Math.max(56, instance.height);
  const archKind = pStr(instance, manifest, 'archKind', 'card');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const status = pStr(instance, manifest, 'status', 'healthy');
  const st = statusColors(status);
  const icon = pStr(instance, manifest, 'icon', 'server') as SmartIconName;
  const prims: RenderPrimitive[] = [];

  if (archKind === 'lb') {
    // Funnel / Fan-out Load Balancer
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'ellipse', x: 10, y: h / 2 - 14, w: 28, h: 28, stroke: '#1971c2', fill: '#e7f5ff' });
    prims.push({ type: 'line', points: [[38, h / 2], [58, h * 0.24]], stroke: '#1971c2', arrowEnd: true });
    prims.push({ type: 'line', points: [[38, h / 2], [58, h * 0.5]], stroke: '#1971c2', arrowEnd: true });
    prims.push({ type: 'line', points: [[38, h / 2], [58, h * 0.76]], stroke: '#1971c2', arrowEnd: true });
    prims.push({ type: 'text', x: 64, y: 12, w: w - 88, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'ellipse', x: w - 18, y: 12, w: 8, h: 8, stroke: st.dot, fill: st.dot });
    prims.push({ type: 'badge', x: 64, y: 36, w: 82, h: 18, text: pStr(instance, manifest, 'algorithm', 'Round Robin'), bg: '#e7f5ff', fg: '#1864ab', fontSize: 9 });
    if (subtitle && h >= 88) {
      prims.push({
        type: 'text',
        x: 64,
        y: 58,
        w: w - 74,
        text: subtitle,
        fontSize: 10,
        color: '#475569',
        maxHeight: Math.max(14, h - 66),
      });
    }
  } else if (archKind === 'gateway') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w: 10, h, rx: 4, stroke: '#1971c2', fill: '#1971c2' });
    prims.push({ type: 'icon', x: 18, y: 10, name: 'shield', size: 17, color: '#1971c2' });
    prims.push({ type: 'text', x: 40, y: 10, w: w - 68, text: title, fontSize: 14, bold: true, maxLines: 1 });
    prims.push({ type: 'ellipse', x: w - 20, y: 14, w: 9, h: 9, stroke: st.dot, fill: st.dot });
    prims.push({ type: 'line', points: [[10, 36], [w, 36]], strokeWidth: 1 });
    const badges: string[] = [];
    if (pBool(instance, manifest, 'auth', true)) badges.push('Auth');
    if (pBool(instance, manifest, 'routing', true)) badges.push('Routing');
    if (pBool(instance, manifest, 'rateLimit', false)) badges.push('RateLimit');
    if (pBool(instance, manifest, 'tls', false)) badges.push('TLS 1.3');
    badges.slice(0, 3).forEach((b, i) => {
      prims.push({ type: 'badge', x: 18 + i * 62, y: 44, w: 56, h: 19, text: b, bg: '#e7f5ff', fg: '#1864ab', border: '#74c0fc', fontSize: 9 });
    });
    if (subtitle && h >= 92) {
      prims.push({
        type: 'text',
        x: 18,
        y: 69,
        w: w - 28,
        text: subtitle,
        fontSize: 10.5,
        fontFamily: 'cascadia',
        color: '#475569',
        maxHeight: Math.max(16, h - 77),
      });
    }
  } else if (archKind === 'microservice') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 24, rx: 8, stroke: 'inherit', fill: '#edf2ff' });
    const runtime = pStr(instance, manifest, 'runtime', 'Node / Go');
    prims.push({ type: 'text', x: 10, y: 6, w: w - 40, text: runtime, fontSize: 10, fontFamily: 'cascadia', bold: true, color: '#364fc7', maxLines: 1 });
    prims.push({ type: 'ellipse', x: w - 18, y: 8, w: 8, h: 8, stroke: st.dot, fill: st.dot });
    const approxTitleLines = title.length > Math.max(14, (w - 24) / 8) ? 2 : 1;
    prims.push({ type: 'text', x: 12, y: 30, w: w - 24, text: title, fontSize: 13.5, bold: true, maxLines: 2 });
    const badgeReserve = 28;
    const subY = approxTitleLines > 1 ? 64 : 51;
    const subMaxH = Math.max(14, h - badgeReserve - subY - 4);
    if (subtitle && subMaxH >= 13) {
      prims.push({
        type: 'text',
        x: 12,
        y: subY,
        w: w - 24,
        text: subtitle,
        fontSize: 10,
        color: '#475569',
        maxHeight: subMaxH,
      });
    }
    prims.push({ type: 'badge', x: 12, y: h - 24, w: 72, h: 16, text: `${pStr(instance, manifest, 'protocol', 'gRPC')}:${pNum(instance, manifest, 'port', 8080)}`, bg: st.bg, fg: st.fg, fontSize: 9 });
  } else if (archKind === 'cylinder') {
    const capH = Math.min(22, h * 0.22);
    const isReplica = pBool(instance, manifest, 'readOnly', false);
    const multiAz = pBool(instance, manifest, 'multiAz', false);
    if (multiAz) {
      prims.push({ type: 'rect', x: 8, y: 4, w: w - 8, h: h - 8, rx: 12, stroke: '#94a3b8', fill: '#f1f5f9', strokeStyle: 'dashed', opacity: 0.7 });
    }
    prims.push({ type: 'rect', x: 0, y: capH / 2, w: multiAz ? w - 8 : w, h: h - capH - (multiAz ? 4 : 0), rx: 0, stroke: 'inherit', fill: 'inherit', strokeStyle: isReplica ? 'dashed' : undefined });
    prims.push({ type: 'ellipse', x: 0, y: 0, w: multiAz ? w - 8 : w, h: capH, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'ellipse', x: 0, y: h - capH - (multiAz ? 4 : 0), w: multiAz ? w - 8 : w, h: capH, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: w / 2 - 4, y: capH + 10, w: w - 24, text: title, align: 'center', fontSize: 13, bold: true });
    if (subtitle) prims.push({ type: 'text', x: w / 2 - 4, y: capH + 30, w: w - 24, text: subtitle, align: 'center', fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
  } else if (archKind === 'bucket') {
    // 3D Bucket handle + trapezoid silhouette
    const capH = 20;
    prims.push({ type: 'line', points: [[16, 12], [w / 2, -2], [w - 16, 12]], stroke: '#d9480f', strokeWidth: 2 });
    prims.push({ type: 'polygon', points: [[6, capH / 2], [w - 6, capH / 2], [w - 18, h - 8], [18, h - 8]], stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'ellipse', x: 6, y: 4, w: w - 12, h: capH, stroke: 'inherit', fill: '#fff9db' });
    prims.push({ type: 'text', x: w / 2, y: 34, w: w - 40, text: title, align: 'center', fontSize: 13, bold: true });
    if (subtitle) prims.push({ type: 'text', x: w / 2, y: 54, w: w - 44, text: subtitle, align: 'center', fontSize: 10, color: '#475569' });
  } else if (archKind === 'cache') {
    // Fast RAM Key-Value Grid + Hit Ratio Bar
    const hitPct = Math.max(20, Math.min(100, pNum(instance, manifest, 'hitRate', 96)));
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 10, y: 10, name: 'bolt', size: 17, color: '#e03131' });
    prims.push({ type: 'text', x: 32, y: 10, w: w - 92, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: w - 62, y: 8, w: 52, h: 18, text: `HIT ${hitPct}%`, bg: '#ffe3e3', fg: '#c92a2a', fontSize: 9 });
    // Key chips
    ['key:1', 'key:2', 'sess'].forEach((k, i) => {
      prims.push({ type: 'rect', x: 10 + i * 60, y: 36, w: 54, h: 18, rx: 4, stroke: '#ffa8a8', fill: '#fff5f5', strokeWidth: 1 });
      prims.push({ type: 'text', x: 37 + i * 60, y: 39, w: 48, text: k, align: 'center', fontSize: 9, fontFamily: 'cascadia', color: '#c92a2a' });
    });
    prims.push({ type: 'rect', x: 10, y: h - 18, w: w - 20, h: 8, rx: 4, stroke: '#ffc9c9', fill: '#fff5f5', strokeWidth: 1 });
    prims.push({ type: 'rect', x: 10, y: h - 18, w: ((w - 20) * hitPct) / 100, h: 8, rx: 4, stroke: '#e03131', fill: '#e03131' });
  } else if (archKind === 'cdn') {
    // Globe with 3 Edge PoP Satellites
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#f8fafc', strokeStyle: 'dashed' });
    const gx = 16, gy = h / 2 - 22, gs = 44;
    prims.push({ type: 'ellipse', x: gx, y: gy, w: gs, h: gs, stroke: '#0c8599', fill: '#e3fafc' });
    prims.push({ type: 'ellipse', x: gx + 12, y: gy, w: gs - 24, h: gs, stroke: '#0c8599', fill: 'transparent', strokeWidth: 1 });
    prims.push({ type: 'line', points: [[gx, gy + gs / 2], [gx + gs, gy + gs / 2]], stroke: '#0c8599', strokeWidth: 1 });
    prims.push({ type: 'text', x: 70, y: 12, w: w - 82, text: title, fontSize: 13, bold: true });
    if (subtitle) prims.push({ type: 'text', x: 70, y: 32, w: w - 82, text: subtitle, fontSize: 10, color: '#475569' });
    ['EU', 'US', 'AP'].forEach((r, i) => {
      prims.push({ type: 'badge', x: 70 + i * 38, y: h - 26, w: 32, h: 17, text: r, bg: '#c5f6fa', fg: '#0b7285', fontSize: 9 });
    });
  } else if (archKind === 'broker') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 12, y: 10, name: 'queue', size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 36, y: 11, w: w - 48, text: title, fontSize: 13, bold: true });
    const parts = Math.max(2, Math.min(4, pNum(instance, manifest, 'partitions', 3)));
    const rowH = Math.max(11, (h - 46) / parts - 4);
    for (let i = 0; i < parts; i++) {
      const py = 36 + i * (rowH + 4);
      prims.push({ type: 'rect', x: 12, y: py, w: w - 24, h: rowH, rx: 4, stroke: 'inherit', fill: '#f8f0fc', strokeWidth: 1 });
      prims.push({ type: 'text', x: 18, y: py + 1, w: w - 36, text: `p${i}: [msg] → [offset]`, fontSize: 9, fontFamily: 'cascadia', color: '#862e9c' });
    }
  } else if (archKind === 'k8s') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit', strokeStyle: 'dashed' });
    prims.push({ type: 'icon', x: 10, y: 9, name: 'container', size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 34, y: 10, w: w - 98, text: title, fontSize: 13, bold: true });
    const replicas = pNum(instance, manifest, 'replicas', 3);
    prims.push({ type: 'badge', x: w - 60, y: 8, w: 50, h: 20, text: `${replicas} pods`, bg: '#dbe4ff', fg: '#364fc7', border: '#748ffc', fontSize: 10 });
    const innerY = 36;
    const innerH = Math.max(28, h - 46);
    const hasSidecar = pBool(instance, manifest, 'sidecar', true);
    const mainW = hasSidecar ? (w - 28) * 0.65 : w - 20;
    prims.push({ type: 'rect', x: 10, y: innerY, w: mainW, h: innerH, rx: 6, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 16, y: innerY + innerH / 2 - 7, w: mainW - 12, text: subtitle || 'app container', fontSize: 11, fontFamily: 'cascadia' });
    if (hasSidecar) {
      const sx = 10 + mainW + 8;
      const sw = (w - 28) * 0.35;
      prims.push({ type: 'rect', x: sx, y: innerY, w: sw, h: innerH, rx: 6, stroke: 'inherit', fill: '#f8fafc', strokeStyle: 'dashed' });
      prims.push({ type: 'text', x: sx + sw / 2, y: innerY + innerH / 2 - 7, w: sw - 8, text: 'envoy', align: 'center', fontSize: 10, fontFamily: 'cascadia' });
    }
  } else if (archKind === 'worker') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 10, y: 12, w: 32, h: h - 24, rx: 6, stroke: '#5f3dc4', fill: '#f3f0ff' });
    prims.push({ type: 'icon', x: 17, y: h / 2 - 9, name: 'cpu', size: 18, color: '#5f3dc4' });
    prims.push({ type: 'text', x: 52, y: 12, w: w - 64, text: title, fontSize: 13, bold: true, maxLines: 2 });
    if (subtitle) {
      prims.push({
        type: 'text',
        x: 52,
        y: 34,
        w: w - 64,
        text: subtitle,
        fontSize: 10,
        color: '#475569',
        maxHeight: Math.max(14, h - 66),
      });
    }
    prims.push({ type: 'badge', x: 52, y: h - 26, w: 84, h: 18, text: `${pNum(instance, manifest, 'concurrency', 4)} wątki`, bg: '#f3f0ff', fg: '#5f3dc4', fontSize: 9 });
  } else if (archKind === 'ws') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 42, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'ellipse', x: w - 20, y: 12, w: 9, h: 9, stroke: st.dot, fill: st.dot });
    prims.push({ type: 'line', points: [[16, h * 0.52], [w - 16, h * 0.52]], stroke: '#0ca678', strokeWidth: 2, arrowStart: true, arrowEnd: true });
    prims.push({ type: 'text', x: w / 2, y: h - 22, w: w - 24, text: subtitle || 'WSS Full-Duplex Sync', align: 'center', fontSize: 10, fontFamily: 'cascadia', color: '#0ca678' });
  } else if (archKind === 'monitoring') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 10, y: 9, name: 'activity', size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 34, y: 10, w: w - 48, text: title, fontSize: 13, bold: true });
    const pillars = ['Metrics', 'Logs', 'Traces'];
    const pw = (w - 36) / 3;
    pillars.forEach((pl, i) => {
      prims.push({ type: 'rect', x: 10 + i * (pw + 8), y: 36, w: pw, h: Math.max(28, h - 46), rx: 6, stroke: 'inherit', fill: '#fff4e6' });
      prims.push({ type: 'text', x: 10 + i * (pw + 8) + pw / 2, y: 36 + Math.max(28, h - 46) / 2 - 6, w: pw - 6, text: pl, align: 'center', fontSize: 10, bold: true });
    });
  } else if (archKind === 'multi_region') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#f8fafc', strokeStyle: 'dashed' });
    const bw = (w - 50) / 2;
    const isDr = manifest.id === 'arch.region_dr';
    prims.push({ type: 'rect', x: 10, y: 32, w: bw, h: h - 42, rx: 8, stroke: '#1971c2', fill: '#e7f5ff' });
    prims.push({ type: 'text', x: 10 + bw / 2, y: h / 2 + 4, w: bw - 8, text: pStr(instance, manifest, 'primaryRegion', 'EU-Central'), align: 'center', fontSize: 10, bold: true });
    prims.push({ type: 'rect', x: w - 10 - bw, y: 32, w: bw, h: h - 42, rx: 8, stroke: isDr ? '#e03131' : '#0ca678', fill: isDr ? '#fff5f5' : '#d3f9d8', strokeStyle: isDr ? 'dashed' : 'solid' });
    prims.push({ type: 'text', x: w - 10 - bw / 2, y: h / 2 + 4, w: bw - 8, text: pStr(instance, manifest, 'secondaryRegion', isDr ? 'Standby DR' : 'US-East'), align: 'center', fontSize: 10, bold: true });
    prims.push({ type: 'line', points: [[10 + bw, h * 0.56], [w - 10 - bw, h * 0.56]], stroke: '#334155', arrowStart: !isDr, arrowEnd: true, strokeStyle: isDr ? 'dashed' : 'solid' });
    prims.push({ type: 'text', x: w / 2, y: 8, w: w - 24, text: title, align: 'center', fontSize: 12, bold: true });
  } else if (archKind === 'notif' || archKind === 'payment' || archKind === 'registry' || archKind === 'terraform' || archKind === 'kms' || archKind === 'secrets' || archKind === 'idp' || archKind === 'proxy') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 12, y: 11, name: icon, size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 36, y: 11, w: w - 48, text: title, fontSize: 13, bold: true });
    if (archKind === 'notif') {
      ['Email', 'Push', 'SMS'].forEach((ch, i) => {
        prims.push({ type: 'badge', x: 12 + i * 60, y: h - 30, w: 54, h: 19, text: ch, bg: '#fff4e6', fg: '#d9480f', border: '#f08c00', fontSize: 9 });
      });
    } else if (archKind === 'payment') {
      prims.push({ type: 'rect', x: 12, y: 38, w: 28, h: 18, rx: 3, stroke: '#f08c00', fill: '#ffec99', strokeWidth: 1 });
      prims.push({ type: 'badge', x: 46, y: 38, w: 92, h: 18, text: pStr(instance, manifest, 'provider', 'Stripe / BLIK'), bg: '#d3f9d8', fg: '#1b6b3a', fontSize: 9 });
    } else if (archKind === 'registry') {
      ['app:v2', 'web:latest', '0 CVE ✓'].forEach((tag, i) => {
        prims.push({ type: 'rect', x: 12 + i * 62, y: 40, w: 56, h: 32, rx: 4, stroke: '#1971c2', fill: '#e7f5ff', strokeWidth: 1 });
        prims.push({ type: 'text', x: 40 + i * 62, y: 50, w: 50, text: tag, align: 'center', fontSize: 9, fontFamily: 'cascadia', bold: true });
      });
    } else if (archKind === 'terraform') {
      prims.push({ type: 'badge', x: 12, y: 40, w: 92, h: 20, text: pStr(instance, manifest, 'planDiff', '+4 ~1 -0'), bg: '#f3f0ff', fg: '#5f3dc4', border: '#7950f2', fontSize: 10 });
      prims.push({ type: 'text', x: 110, y: 44, w: w - 118, text: 'HCL State', fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
    } else if (archKind === 'kms') {
      prims.push({ type: 'badge', x: 12, y: 40, w: 98, h: 20, text: pStr(instance, manifest, 'algorithm', 'AES-256-GCM'), bg: '#ffe3e3', fg: '#a61e4d', border: '#e03131', fontSize: 9 });
      prims.push({ type: 'badge', x: 116, y: 40, w: 56, h: 20, text: 'HSM', bg: '#fff3bf', fg: '#b45309', fontSize: 9 });
    } else if (archKind === 'secrets') {
      prims.push({ type: 'rect', x: 12, y: 38, w: w - 24, h: 24, rx: 5, stroke: '#cbd5e1', fill: '#0f172a', strokeWidth: 1 });
      prims.push({ type: 'text', x: 20, y: 44, w: w - 40, text: 'API_KEY=••••••••••••', fontSize: 10, fontFamily: 'cascadia', color: '#8ce99a' });
    } else if (archKind === 'idp') {
      ['OIDC', 'SAML', 'MFA'].forEach((t, i) => {
        prims.push({ type: 'badge', x: 12 + i * 56, y: 40, w: 50, h: 20, text: t, bg: '#dbe4ff', fg: '#364fc7', fontSize: 9 });
      });
    } else {
      prims.push({ type: 'badge', x: 12, y: 40, w: 68, h: 20, text: pStr(instance, manifest, 'engine', 'Nginx'), bg: '#d3f9d8', fg: '#1b6b3a', fontSize: 10 });
      prims.push({ type: 'text', x: 86, y: 43, w: w - 96, text: subtitle || 'TLS Term + Gzip', fontSize: 10, color: '#475569' });
    }
    if (subtitle && archKind !== 'proxy' && h >= 82) {
      prims.push({ type: 'text', x: 12, y: h - 18, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' });
    }
  } else {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 12, y: 12, name: icon, size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'ellipse', x: w - 20, y: 14, w: 9, h: 9, stroke: st.dot, fill: st.dot });
    prims.push({ type: 'text', x: 36, y: 12, w: w - 62, text: title, fontSize: 13, bold: true, maxLines: 2 });
    if (subtitle) {
      prims.push({
        type: 'text',
        x: 12,
        y: 38,
        w: w - 24,
        text: subtitle,
        fontSize: 11,
        color: '#475569',
        maxHeight: Math.max(16, h - 46),
      });
    }
  }

  return makeStandardResult(prims, instance, manifest);
};

// 3. DATABASE & ERD RENDERERS
export const renderErdTable: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(150, instance.width);
  const h = Math.max(88, instance.height);
  const tableName = pTitle(instance, manifest);
  const schemaName = pStr(instance, manifest, 'schema', 'public');
  const rawCols = pStr(instance, manifest, 'columnsText', 'id: uuid PK\nname: varchar\ncreated_at: timestamp');
  const showTypes = pBool(instance, manifest, 'showTypes', true);
  const softDelete = pBool(instance, manifest, 'softDelete', false);
  const headerH = 34;

  const lines = rawCols.split('\n').map((l) => l.trim()).filter(Boolean);
  if (softDelete && !lines.some((l) => l.includes('deleted_at'))) {
    lines.push('deleted_at: timestamp?');
  }

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 8, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: headerH, rx: 8, stroke: 'inherit', fill: 'inherit' },
    { type: 'icon', x: 10, y: 8, name: 'table', size: 16, color: instance.style.strokeColor },
    { type: 'text', x: 32, y: 9, w: w - 92, text: tableName, fontSize: 13, fontFamily: 'cascadia', bold: true },
    { type: 'badge', x: w - 58, y: 8, w: 50, h: 17, text: schemaName, bg: '#ffffff', fg: '#475569', fontSize: 9 },
  ];

  const availableH = h - headerH - 10;
  const rowStep = 19;
  const maxRows = Math.max(1, Math.floor(availableH / rowStep));
  lines.slice(0, maxRows).forEach((row, idx) => {
    const ry = headerH + 8 + idx * rowStep;
    const isPk = /\bPK\b/i.test(row);
    const isFk = /\bFK\b/i.test(row);
    const formatted = showTypes ? row : row.split(':')[0].trim();

    if (isPk || isFk) {
      prims.push({
        type: 'badge',
        x: 8,
        y: ry,
        w: 24,
        h: 15,
        text: isPk ? 'PK' : 'FK',
        bg: isPk ? '#fff3bf' : '#dbe4ff',
        fg: isPk ? '#b45309' : '#364fc7',
        border: isPk ? '#f59f00' : '#748ffc',
        fontSize: 8,
      });
    }
    prims.push({
      type: 'text',
      x: isPk || isFk ? 38 : 12,
      y: ry + 1,
      w: w - 48,
      text: formatted.replace(/\b(PK|FK)\b/gi, '').trim(),
      fontSize: 11,
      fontFamily: 'cascadia',
      color: '#1e293b',
    });
  });

  return makeStandardResult(prims, instance, manifest, { x: 28, y: 4, w: w - 92, h: 26 });
};

export const renderErdRelation: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(140, instance.width);
  const h = Math.max(54, instance.height);
  const cardinality = pStr(instance, manifest, 'cardinality', '1 : N');
  const title = pTitle(instance, manifest);
  const onDelete = pStr(instance, manifest, 'onDelete', 'CASCADE');
  const midY = h / 2;

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'line', points: [[12, midY], [w - 12, midY]], stroke: 'inherit', strokeWidth: 2 },
    // Left "1" bar
    { type: 'line', points: [[18, midY - 7], [18, midY + 7]], stroke: 'inherit', strokeWidth: 2 },
  ];

  // Right crow's foot or "1" bar based on cardinality
  if (cardinality.includes('N')) {
    prims.push({ type: 'line', points: [[w - 24, midY], [w - 12, midY - 8]], stroke: 'inherit', strokeWidth: 1.75 });
    prims.push({ type: 'line', points: [[w - 24, midY], [w - 12, midY + 8]], stroke: 'inherit', strokeWidth: 1.75 });
  } else {
    prims.push({ type: 'line', points: [[w - 18, midY - 7], [w - 18, midY + 7]], stroke: 'inherit', strokeWidth: 2 });
  }
  if (cardinality.startsWith('M')) {
    prims.push({ type: 'line', points: [[24, midY], [12, midY - 8]], stroke: 'inherit', strokeWidth: 1.75 });
    prims.push({ type: 'line', points: [[24, midY], [12, midY + 8]], stroke: 'inherit', strokeWidth: 1.75 });
  }

  prims.push(
    { type: 'badge', x: w / 2 - 28, y: midY - 10, w: 56, h: 20, text: cardinality, bg: '#d3f9d8', fg: '#0b7285', border: '#0ca678', fontSize: 10 },
    { type: 'text', x: w / 2, y: 5, w: w - 20, text: title, align: 'center', fontSize: 11, bold: true },
    { type: 'text', x: w / 2, y: h - 16, w: w - 20, text: onDelete, align: 'center', fontSize: 9, fontFamily: 'cascadia', color: '#475569' },
  );

  return makeStandardResult(prims, instance, manifest);
};

// 4. UI WEB & SAAS MOCKUP RENDERER — ALL 18 DISTINCT!
export const renderUiMock: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(120, instance.width);
  const h = Math.max(46, instance.height);
  const uiKind = pStr(instance, manifest, 'uiKind', 'browser');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const prims: RenderPrimitive[] = [];

  if (uiKind === 'browser') {
    const url = pStr(instance, manifest, 'url', 'https://app.example.com');
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 32, rx: 10, stroke: 'inherit', fill: '#f1f5f9' });
    prims.push({ type: 'ellipse', x: 10, y: 11, w: 9, h: 9, stroke: '#e03131', fill: '#ffa8a8', strokeWidth: 1 });
    prims.push({ type: 'ellipse', x: 24, y: 11, w: 9, h: 9, stroke: '#f08c00', fill: '#ffe066', strokeWidth: 1 });
    prims.push({ type: 'ellipse', x: 38, y: 11, w: 9, h: 9, stroke: '#2f9e44', fill: '#8ce99a', strokeWidth: 1 });
    prims.push({ type: 'rect', x: 56, y: 7, w: Math.max(40, w - 68), h: 18, rx: 5, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 });
    prims.push({ type: 'text', x: 64, y: 10, w: w - 84, text: url, fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
    prims.push({ type: 'text', x: 16, y: 46, w: w - 32, text: title, fontSize: 14, bold: true });
    if (subtitle) prims.push({ type: 'text', x: 16, y: 68, w: w - 32, text: subtitle, fontSize: 11, color: '#64748b' });
  } else if (uiKind === 'navbar') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 8, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'rect', x: 12, y: h / 2 - 10, w: 20, h: 20, rx: 5, stroke: '#6965db', fill: '#6965db' });
    prims.push({ type: 'text', x: 38, y: h / 2 - 8, w: 100, text: title, fontSize: 13, bold: true });
    pStr(instance, manifest, 'links', 'Produkt,Cennik,Docs').split(',').slice(0, 4).forEach((l, i) => {
      prims.push({ type: 'text', x: Math.min(w - 125, 138 + i * 60), y: h / 2 - 6, w: 56, text: l.trim(), fontSize: 11, color: '#475569' });
    });
    if (pBool(instance, manifest, 'showCta', true)) {
      prims.push({ type: 'badge', x: w - 82, y: h / 2 - 12, w: 70, h: 24, text: pStr(instance, manifest, 'cta', 'Start'), bg: '#6965db', fg: '#ffffff' });
    }
  } else if (uiKind === 'sidebar') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 14, y: 12, w: w - 28, text: title, fontSize: 13, bold: true });
    pStr(instance, manifest, 'items', 'Dashboard\nProjekty\nZespół\nUstawienia').split(/[\n,]+/).slice(0, 6).forEach((it, idx) => {
      const iy = 42 + idx * 30;
      if (iy + 24 < h) {
        prims.push({ type: 'rect', x: 10, y: iy, w: w - 20, h: 24, rx: 6, stroke: idx === 0 ? '#6965db' : 'transparent', fill: idx === 0 ? '#e5dbff' : '#ffffff', strokeWidth: 1 });
        prims.push({ type: 'ellipse', x: 18, y: iy + 8, w: 8, h: 8, stroke: idx === 0 ? '#6965db' : '#94a3b8', fill: idx === 0 ? '#6965db' : '#cbd5e1', strokeWidth: 1 });
        prims.push({ type: 'text', x: 32, y: iy + 5, w: w - 48, text: it.trim(), fontSize: 11, bold: idx === 0 });
      }
    });
  } else if (uiKind === 'hero') {
    const centered = pStr(instance, manifest, 'layout', 'split') === 'centered';
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' });
    const leftW = centered ? w - 36 : w * 0.56;
    prims.push({ type: 'text', x: centered ? w / 2 : 18, y: 20, w: leftW - 18, text: title, align: centered ? 'center' : 'left', fontSize: 16, bold: true });
    prims.push({ type: 'text', x: centered ? w / 2 : 18, y: 50, w: leftW - 18, text: subtitle || 'Krótki opis wartości produktu.', align: centered ? 'center' : 'left', fontSize: 11, color: '#475569' });
    prims.push({ type: 'badge', x: centered ? w / 2 - 52 : 18, y: h - 42, w: 104, h: 26, text: pStr(instance, manifest, 'cta', 'Wypróbuj →'), bg: '#6965db', fg: '#ffffff', fontSize: 11 });
    if (!centered && pBool(instance, manifest, 'showMedia', true)) {
      prims.push({ type: 'rect', x: w * 0.6, y: 18, w: w * 0.35, h: h - 36, rx: 8, stroke: '#6965db', fill: '#eef2ff' });
      prims.push({ type: 'text', x: w * 0.775, y: h / 2 - 7, w: w * 0.3, text: 'Preview', align: 'center', fontSize: 11, color: '#6965db' });
    }
  } else if (uiKind === 'table') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 34, rx: 8, stroke: 'inherit', fill: '#f1f5f9' });
    prims.push({ type: 'text', x: 12, y: 9, w: w - 24, text: pStr(instance, manifest, 'columnsText', 'Nazwa  |  Status  |  Właściciel  |  Data'), fontSize: 11, fontFamily: 'cascadia', bold: true });
    const rows = Math.max(2, Math.min(5, pNum(instance, manifest, 'rows', 3)));
    for (let i = 0; i < rows; i++) {
      const ry = 40 + i * 28;
      if (ry + 24 < h) {
        prims.push({ type: 'rect', x: 8, y: ry, w: w - 16, h: 24, rx: 4, stroke: '#e2e8f0', fill: i % 2 === 0 ? '#ffffff' : '#f8fafc', strokeWidth: 1 });
        prims.push({ type: 'text', x: 14, y: ry + 5, w: w - 92, text: `Rekord #0${i + 1} · Team`, fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
        prims.push({ type: 'badge', x: w - 68, y: ry + 4, w: 52, h: 16, text: i % 2 === 0 ? 'Aktywny' : 'Szkic', bg: i % 2 === 0 ? '#d3f9d8' : '#e2e8f0', fg: i % 2 === 0 ? '#1b6b3a' : '#475569', fontSize: 8 });
      }
    }
  } else if (uiKind === 'form') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: w / 2, y: 16, w: w - 28, text: title, align: 'center', fontSize: 15, bold: true });
    prims.push({ type: 'rect', x: 18, y: 48, w: w - 36, h: 28, rx: 6, stroke: '#cbd5e1', fill: '#f8fafc', strokeWidth: 1 });
    prims.push({ type: 'text', x: 26, y: 56, w: w - 52, text: 'email@firma.pl', fontSize: 11, color: '#64748b' });
    prims.push({ type: 'rect', x: 18, y: 84, w: w - 36, h: 28, rx: 6, stroke: '#cbd5e1', fill: '#f8fafc', strokeWidth: 1 });
    prims.push({ type: 'text', x: 26, y: 92, w: w - 52, text: '••••••••••', fontSize: 11, color: '#64748b' });
    prims.push({ type: 'badge', x: 18, y: 124, w: w - 36, h: 30, text: pStr(instance, manifest, 'cta', 'Zaloguj się'), bg: '#6965db', fg: '#ffffff', fontSize: 12 });
    if (pBool(instance, manifest, 'showOAuth', true) && h >= 190) {
      prims.push({ type: 'badge', x: 18, y: 164, w: w - 36, h: 24, text: 'Kontynuuj z Google / GitHub', bg: '#f1f5f9', fg: '#1e293b', border: '#cbd5e1', fontSize: 10 });
    }
  } else if (uiKind === 'kpi') {
    const pos = pBool(instance, manifest, 'positive', true);
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 14, y: 12, w: w - 28, text: title, fontSize: 12, color: '#64748b', bold: true });
    prims.push({ type: 'text', x: 14, y: 34, w: w - 28, text: pStr(instance, manifest, 'value', '42 890 zł'), fontSize: 22, bold: true });
    prims.push({ type: 'badge', x: 14, y: h - 32, w: 86, h: 20, text: pStr(instance, manifest, 'delta', '+18.4% MoM'), bg: pos ? '#d3f9d8' : '#ffe3e3', fg: pos ? '#1b6b3a' : '#a61e4d', fontSize: 10 });
    if (pBool(instance, manifest, 'showSparkline', true)) {
      prims.push({ type: 'line', points: [[w - 72, h - 14], [w - 54, h - 22], [w - 36, h - 18], [w - 16, h - 32]], stroke: pos ? '#2f9e44' : '#e03131', strokeWidth: 2 });
    }
  } else if (uiKind === 'chart') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 14, y: 10, w: w - 28, text: title, fontSize: 12, bold: true });
    if (pBool(instance, manifest, 'showGrid', true)) {
      [0.36, 0.54, 0.72].forEach((r) => prims.push({ type: 'line', points: [[16, h * r], [w - 16, h * r]], stroke: '#e2e8f0', strokeWidth: 1, strokeStyle: 'dashed' }));
    }
    prims.push({ type: 'line', points: [[16, h - 18], [w - 16, h - 18]], stroke: '#cbd5e1', strokeWidth: 1 });
    const pts: [number, number][] = [[20, ny(76, h)], [nx(32, w), ny(60, h)], [nx(52, w), ny(66, h)], [nx(74, w), ny(38, h)], [w - 20, ny(44, h)]];
    prims.push({ type: 'line', points: pts, stroke: '#6965db', strokeWidth: 2.5 });
    if (pBool(instance, manifest, 'showPoints', true)) {
      pts.forEach(([px, py]) => prims.push({ type: 'ellipse', x: px - 3, y: py - 3, w: 6, h: 6, stroke: '#6965db', fill: '#ffffff' }));
    }
  } else if (uiKind === 'kanban') {
    const cols = pStr(instance, manifest, 'columnsText', 'To Do,Doing,Done').split(',').slice(0, 4);
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#f8fafc' });
    prims.push({ type: 'text', x: 12, y: 8, w: w - 24, text: title, fontSize: 13, bold: true });
    const cw = (w - 20 - (cols.length - 1) * 8) / cols.length;
    const colAccents = ['#94a3b8', '#f08c00', '#2f9e44', '#6965db'];
    cols.forEach((c, i) => {
      const cx = 10 + i * (cw + 8);
      prims.push({ type: 'rect', x: cx, y: 34, w: cw, h: h - 44, rx: 6, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 });
      prims.push({ type: 'rect', x: cx, y: 34, w: cw, h: 4, rx: 2, stroke: colAccents[i % 4], fill: colAccents[i % 4] });
      prims.push({ type: 'text', x: cx + 8, y: 42, w: cw - 16, text: c.trim(), fontSize: 11, bold: true });
      prims.push({ type: 'rect', x: cx + 6, y: 62, w: cw - 12, h: 28, rx: 4, stroke: '#e2e8f0', fill: '#f1f5f9', strokeWidth: 1 });
    });
  } else if (uiKind === 'saas_layout') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#f8fafc' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 32, rx: 8, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 9, w: w - 24, text: title, fontSize: 12, bold: true });
    const railW = Math.min(92, w * 0.24);
    prims.push({ type: 'rect', x: 8, y: 40, w: railW, h: h - 48, rx: 6, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 });
    const mainX = railW + 16;
    const mainW = w - mainX - 8;
    prims.push({ type: 'rect', x: mainX, y: 40, w: mainW / 2 - 4, h: 46, rx: 6, stroke: '#cbd5e1', fill: '#eef2ff', strokeWidth: 1 });
    prims.push({ type: 'rect', x: mainX + mainW / 2 + 4, y: 40, w: mainW / 2 - 4, h: 46, rx: 6, stroke: '#cbd5e1', fill: '#d3f9d8', strokeWidth: 1 });
    prims.push({ type: 'rect', x: mainX, y: 94, w: mainW, h: h - 102, rx: 6, stroke: '#cbd5e1', fill: '#ffffff', strokeWidth: 1 });
  } else if (uiKind === 'pricing') {
    const tiers = pStr(instance, manifest, 'tiers', 'Free $0,Pro $19,Team $49').split(',').slice(0, 3);
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#f8fafc' });
    const tw = (w - 28) / tiers.length;
    tiers.forEach((t, i) => {
      const tx = 8 + i * (tw + 6);
      const isPro = i === 1 && pBool(instance, manifest, 'highlightPro', true);
      prims.push({ type: 'rect', x: tx, y: 12, w: tw, h: h - 22, rx: 8, stroke: isPro ? '#6965db' : '#cbd5e1', fill: isPro ? '#eef2ff' : '#ffffff' });
      if (isPro) prims.push({ type: 'badge', x: tx + tw / 2 - 24, y: 4, w: 48, h: 15, text: 'TOP', bg: '#6965db', fg: '#ffffff', fontSize: 8 });
      prims.push({ type: 'text', x: tx + tw / 2, y: 26, w: tw - 12, text: t.trim(), align: 'center', fontSize: 12, bold: true });
      prims.push({ type: 'text', x: tx + 10, y: 52, w: tw - 20, text: '✓ Funkcja A\n✓ Funkcja B', fontSize: 9, color: '#475569' });
      prims.push({ type: 'badge', x: tx + 8, y: h - 38, w: tw - 16, h: 20, text: 'Wybierz', bg: isPro ? '#6965db' : '#e2e8f0', fg: isPro ? '#ffffff' : '#1e293b', fontSize: 10 });
    });
  } else if (uiKind === 'settings') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 14, y: 10, w: w - 28, text: title, fontSize: 13, bold: true });
    const rows = pStr(instance, manifest, 'toggles', '2FA Auth\nAlerty Email\nPublic API').split('\n').slice(0, 3);
    rows.forEach((row, i) => {
      const ry = 36 + i * 28;
      const on = i !== 2;
      prims.push({ type: 'rect', x: 12, y: ry, w: w - 24, h: 24, rx: 5, stroke: '#e2e8f0', fill: '#f8fafc', strokeWidth: 1 });
      prims.push({ type: 'text', x: 20, y: ry + 5, w: w - 76, text: row.trim(), fontSize: 10, bold: true });
      prims.push({ type: 'rect', x: w - 44, y: ry + 5, w: 26, h: 14, rx: 7, stroke: on ? '#6965db' : '#94a3b8', fill: on ? '#6965db' : '#cbd5e1', strokeWidth: 1 });
      prims.push({ type: 'ellipse', x: on ? w - 31 : w - 42, y: ry + 7, w: 10, h: 10, stroke: '#ffffff', fill: '#ffffff' });
    });
  } else if (uiKind === 'notifications') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 12, y: 10, name: 'bell', size: 17, color: '#f08c00' });
    prims.push({ type: 'text', x: 34, y: 10, w: w - 82, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'badge', x: w - 44, y: 9, w: 32, h: 18, text: `${pNum(instance, manifest, 'unreadCount', 3)}`, bg: '#fff4e6', fg: '#d9480f', fontSize: 9 });
    ['Nowy komentarz · 2m', 'Deploy v2.4 OK · 14m'].forEach((msg, i) => {
      const ry = 38 + i * 38;
      prims.push({ type: 'rect', x: 12, y: ry, w: w - 24, h: 32, rx: 6, stroke: '#e2e8f0', fill: i === 0 ? '#fff9db' : '#f8fafc', strokeWidth: 1 });
      prims.push({ type: 'ellipse', x: 18, y: ry + 11, w: 8, h: 8, stroke: i === 0 ? '#f08c00' : '#94a3b8', fill: i === 0 ? '#f08c00' : '#cbd5e1', strokeWidth: 1 });
      prims.push({ type: 'text', x: 32, y: ry + 9, w: w - 52, text: msg, fontSize: 10 });
    });
  } else if (uiKind === 'markdown') {
    const split = pBool(instance, manifest, 'splitView', true);
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: 28, rx: 8, stroke: 'inherit', fill: '#f1f5f9' });
    prims.push({ type: 'text', x: 12, y: 7, w: w - 92, text: title, fontSize: 11, bold: true });
    prims.push({ type: 'badge', x: w - 76, y: 5, w: 66, h: 18, text: 'B  I  </>', bg: '#e2e8f0', fg: '#334155', fontSize: 9 });
    prims.push({ type: 'rect', x: 10, y: 36, w: split ? w * 0.46 : w - 20, h: h - 46, rx: 5, stroke: '#334155', fill: '#0f172a' });
    prims.push({ type: 'text', x: 16, y: 44, w: 100, text: '# Nagłówek\n**bold** `code`', fontSize: 10, fontFamily: 'cascadia', color: '#e2e8f0' });
    if (split) {
      prims.push({ type: 'rect', x: w * 0.5 + 4, y: 36, w: w * 0.46 - 4, h: h - 46, rx: 5, stroke: '#cbd5e1', fill: '#f8fafc', strokeWidth: 1 });
      prims.push({ type: 'text', x: w * 0.5 + 10, y: 44, w: w * 0.4, text: 'Podgląd\n• Tekst...', fontSize: 10, bold: true });
    }
  } else if (uiKind === 'product') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 10, y: 10, w: w - 20, h: h * 0.4, rx: 6, stroke: '#b2f2bb', fill: '#e6fcf5', strokeWidth: 1 });
    prims.push({ type: 'badge', x: 16, y: 16, w: 44, h: 16, text: pStr(instance, manifest, 'tag', '-20%'), bg: '#0ca678', fg: '#ffffff', fontSize: 9 });
    prims.push({ type: 'text', x: 12, y: h * 0.55, w: w - 24, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'text', x: 12, y: h - 26, w: 96, text: pStr(instance, manifest, 'price', '199 zł/m'), fontSize: 12, bold: true, color: '#0ca678' });
    prims.push({ type: 'badge', x: w - 72, y: h - 28, w: 60, h: 20, text: '+ Koszyk', bg: '#0ca678', fg: '#ffffff', fontSize: 9 });
  } else if (uiKind === 'upload') {
    const pct = Math.max(0, Math.min(100, pNum(instance, manifest, 'progress', 65)));
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 12, y: 12, w: w - 24, h: h - 42, rx: 8, stroke: '#6965db', fill: '#eef2ff', strokeStyle: 'dashed' });
    prims.push({ type: 'icon', x: w / 2 - 10, y: 20, name: 'upload', size: 20, color: '#6965db' });
    prims.push({ type: 'text', x: w / 2, y: 46, w: w - 36, text: title, align: 'center', fontSize: 12, bold: true, color: '#4338ca' });
    prims.push({ type: 'rect', x: 12, y: h - 20, w: w - 24, h: 8, rx: 4, stroke: '#cbd5e1', fill: '#e2e8f0', strokeWidth: 1 });
    prims.push({ type: 'rect', x: 12, y: h - 20, w: ((w - 24) * pct) / 100, h: 8, rx: 4, stroke: '#6965db', fill: '#6965db' });
  } else if (uiKind === 'chat') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 82, text: title, fontSize: 12, bold: true });
    prims.push({ type: 'badge', x: w - 76, y: 8, w: 64, h: 17, text: pStr(instance, manifest, 'model', 'AI Agent'), bg: '#e5dbff', fg: '#4338ca', fontSize: 9 });
    prims.push({ type: 'rect', x: 12, y: 34, w: w * 0.66, h: 28, rx: 8, stroke: '#cbd5e1', fill: '#f1f5f9', strokeWidth: 1 });
    prims.push({ type: 'text', x: 18, y: 41, w: w * 0.6, text: 'Prompt użytkownika...', fontSize: 10, color: '#475569' });
    prims.push({ type: 'rect', x: w * 0.28, y: 70, w: w * 0.68 - 10, h: 36, rx: 8, stroke: '#6965db', fill: '#eef2ff', strokeWidth: 1 });
    prims.push({ type: 'text', x: w * 0.28 + 8, y: 78, w: w * 0.62, text: subtitle || 'Odpowiedź modelu AI...', fontSize: 10, color: '#312e81' });
    prims.push({ type: 'rect', x: 12, y: h - 34, w: w - 24, h: 24, rx: 6, stroke: '#cbd5e1', fill: '#f8fafc', strokeWidth: 1 });
  } else {
    // integration card with physical ON/OFF switch
    const enabled = pBool(instance, manifest, 'enabled', true);
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'icon', x: 12, y: 12, name: pStr(instance, manifest, 'icon', 'git') as SmartIconName, size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 36, y: 12, w: w - 76, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'rect', x: w - 38, y: 13, w: 26, h: 14, rx: 7, stroke: enabled ? '#2f9e44' : '#94a3b8', fill: enabled ? '#2f9e44' : '#cbd5e1', strokeWidth: 1 });
    prims.push({ type: 'ellipse', x: enabled ? w - 25 : w - 36, y: 15, w: 10, h: 10, stroke: '#ffffff', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 44, w: w - 24, text: subtitle || 'Webhook + Sync API', fontSize: 11, color: '#475569' });
    prims.push({ type: 'badge', x: 12, y: h - 28, w: 84, h: 18, text: enabled ? 'Połączono' : 'Wyłączona', bg: enabled ? '#d3f9d8' : '#e2e8f0', fg: enabled ? '#1b6b3a' : '#475569', fontSize: 9 });
  }

  return makeStandardResult(prims, instance, manifest);
};

// 5. UML / C4 / DDD RENDERER
export const renderUmlC4Ddd: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(100, instance.width);
  const h = Math.max(76, instance.height);
  const mode = pStr(instance, manifest, 'umlKind', 'c4_system');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const prims: RenderPrimitive[] = [];

  if (mode === 'c4_person') {
    const headD = Math.min(34, h * 0.28);
    prims.push({ type: 'ellipse', x: w / 2 - headD / 2, y: 2, w: headD, h: headD, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'rect', x: 0, y: headD + 4, w, h: h - headD - 4, rx: 14, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: w / 2, y: headD + 12, w: w - 20, text: '[Person]', align: 'center', fontSize: 10, color: '#475569' });
    prims.push({ type: 'text', x: w / 2, y: headD + 26, w: w - 20, text: title, align: 'center', fontSize: 14, bold: true });
    if (subtitle) prims.push({ type: 'text', x: w / 2, y: headD + 46, w: w - 20, text: subtitle, align: 'center', fontSize: 11, color: '#475569' });
  } else if (mode === 'c4_system' || mode === 'c4_container') {
    const external = pBool(instance, manifest, 'external', false);
    const tech = pStr(instance, manifest, 'tech', mode === 'c4_container' ? 'TypeScript / REST' : 'Software System');
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: external ? '#e2e8f0' : 'inherit', strokeStyle: external ? 'dashed' : 'solid' });
    if (manifest.id === 'c4.web_app') {
      prims.push({ type: 'rect', x: 0, y: 0, w, h: 16, rx: 6, stroke: 'inherit', fill: '#dbe4ff' });
      prims.push({ type: 'ellipse', x: 8, y: 5, w: 6, h: 6, stroke: '#364fc7', fill: '#364fc7', strokeWidth: 1 });
      prims.push({ type: 'ellipse', x: 18, y: 5, w: 6, h: 6, stroke: '#364fc7', fill: '#364fc7', strokeWidth: 1 });
    }
    const topOff = manifest.id === 'c4.web_app' ? 22 : 10;
    prims.push({ type: 'badge', x: 10, y: topOff, w: Math.min(w - 20, Math.max(76, tech.length * 6.8 + 14)), h: 18, text: `[${tech}]`, bg: '#dbe4ff', fg: '#364fc7', fontSize: 9 });
    prims.push({ type: 'text', x: 12, y: topOff + 24, w: w - 24, text: title, fontSize: 14, bold: true });
    if (subtitle) prims.push({ type: 'text', x: 12, y: topOff + 46, w: w - 24, text: subtitle, fontSize: 11, color: '#475569' });
  } else if (mode === 'uml_seq') {
    prims.push({ type: 'rect', x: 8, y: 0, w: w - 16, h: 36, rx: 4, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: w / 2, y: 11, w: w - 28, text: title, align: 'center', fontSize: 12, fontFamily: 'cascadia', bold: true });
    prims.push({ type: 'line', points: [[w / 2, 36], [w / 2, h - 8]], stroke: 'inherit', strokeStyle: 'dashed', strokeWidth: 1.5 });
    if (pBool(instance, manifest, 'showActivation', true)) {
      prims.push({ type: 'rect', x: w / 2 - 7, y: 54, w: 14, h: Math.max(24, h - 78), rx: 2, stroke: 'inherit', fill: '#dbe4ff' });
    }
    if (pBool(instance, manifest, 'showDestroy', false)) {
      prims.push({ type: 'line', points: [[w / 2 - 7, h - 14], [w / 2 + 7, h - 2]], stroke: '#e03131', strokeWidth: 2 });
      prims.push({ type: 'line', points: [[w / 2 + 7, h - 14], [w / 2 - 7, h - 2]], stroke: '#e03131', strokeWidth: 2 });
    }
  } else {
    const stereo = pStr(instance, manifest, 'stereotype', mode === 'uml_interface' ? '<<interface>>' : '');
    const fields = pStr(instance, manifest, 'fieldsText', '+ id: UUID\n- status: Status').split('\n').filter(Boolean);
    const methods = pStr(instance, manifest, 'methodsText', '+ execute(): void').split('\n').filter(Boolean);
    const headerH = stereo ? 42 : 30;
    const fH = Math.max(28, fields.length * 16 + 10);

    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 2, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'rect', x: 0, y: 0, w, h: headerH, rx: 2, stroke: 'inherit', fill: 'inherit' });
    if (mode === 'uml_interface') {
      prims.push({ type: 'ellipse', x: w - 22, y: 12, w: 12, h: 12, stroke: '#5f3dc4', fill: '#ffffff' });
    }
    if (stereo) {
      prims.push({ type: 'text', x: w / 2, y: 5, w: w - 16, text: stereo, align: 'center', fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
      prims.push({ type: 'text', x: w / 2, y: 20, w: w - 16, text: title, align: 'center', fontSize: 13, fontFamily: 'cascadia', bold: true });
    } else {
      prims.push({ type: 'text', x: w / 2, y: 8, w: w - 16, text: title, align: 'center', fontSize: 13, fontFamily: 'cascadia', bold: true });
    }
    fields.slice(0, 4).forEach((f, i) => {
      prims.push({ type: 'text', x: 10, y: headerH + 6 + i * 16, w: w - 20, text: f, fontSize: 11, fontFamily: 'cascadia' });
    });
    const divY = Math.min(h - 24, headerH + fH);
    prims.push({ type: 'line', points: [[0, divY], [w, divY]], stroke: 'inherit', strokeWidth: 1.25 });
    methods.slice(0, 4).forEach((m, i) => {
      const my = divY + 6 + i * 16;
      if (my + 14 < h) prims.push({ type: 'text', x: 10, y: my, w: w - 20, text: m, fontSize: 11, fontFamily: 'cascadia' });
    });
  }

  return makeStandardResult(prims, instance, manifest);
};

// 6. SECURITY & DEVOPS RENDERER — ALL 5 VISUALLY DISTINCT!
export const renderSecurityBlock: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(120, instance.width);
  const h = Math.max(64, instance.height);
  const secKind = pStr(instance, manifest, 'secKind', 'firewall');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const prims: RenderPrimitive[] = [];

  if (secKind === 'jwt') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 24, text: title, fontSize: 13, bold: true });
    const parts = [
      { label: 'Header', bg: '#ffe3e3', fg: '#c92a2a' },
      { label: 'Payload', bg: '#e5dbff', fg: '#5f3dc4' },
      { label: 'Signature', bg: '#d0ebff', fg: '#1864ab' },
    ];
    const pw = (w - 36) / 3;
    parts.forEach((p, i) => {
      prims.push({ type: 'badge', x: 10 + i * (pw + 8), y: 36, w: pw, h: Math.max(24, h - 48), text: p.label, bg: p.bg, fg: p.fg, border: p.fg, fontSize: 11 });
    });
  } else if (secKind === 'oauth') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'icon', x: 12, y: 10, name: 'key', size: 18, color: instance.style.strokeColor });
    prims.push({ type: 'text', x: 36, y: 11, w: w - 48, text: title, fontSize: 13, bold: true });
    ['Authorize + PKCE', 'Code', 'Access + Refresh JWT'].forEach((s, i) => {
      const sw = (w - 40) / 3;
      const sx = 10 + i * (sw + 10);
      prims.push({ type: 'rect', x: sx, y: 38, w: sw, h: h - 48, rx: 6, stroke: 'inherit', fill: '#ffffff' });
      prims.push({ type: 'text', x: sx + sw / 2, y: 38 + (h - 48) / 2 - 7, w: sw - 8, text: s, align: 'center', fontSize: 10, bold: true });
    });
  } else if (secKind === 'firewall') {
    // Brick wall pattern on left + policy badge
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    for (let r = 0; r < 3; r++) {
      prims.push({ type: 'rect', x: 10 + (r % 2) * 5, y: 12 + r * 20, w: 28, h: 16, rx: 2, stroke: '#c92a2a', fill: '#ffc9c9', strokeWidth: 1 });
    }
    prims.push({ type: 'text', x: 50, y: 12, w: w - 62, text: title, fontSize: 13, bold: true, color: '#a61e4d' });
    prims.push({ type: 'badge', x: 50, y: 36, w: 78, h: 18, text: pStr(instance, manifest, 'policy', 'Deny All'), bg: '#ffe3e3', fg: '#a61e4d', border: '#e03131', fontSize: 9 });
    if (subtitle) prims.push({ type: 'text', x: 50, y: h - 20, w: w - 60, text: subtitle, fontSize: 10, color: '#475569' });
  } else if (secKind === 'vpn') {
    // Encrypted tunnel pipe with central padlock
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 24, text: title, fontSize: 13, bold: true });
    prims.push({ type: 'rect', x: 16, y: 36, w: w - 32, h: 24, rx: 12, stroke: '#1971c2', fill: '#d0ebff' });
    prims.push({ type: 'icon', x: w / 2 - 8, y: 40, name: 'lock', size: 15, color: '#1864ab' });
    if (subtitle) prims.push({ type: 'text', x: w / 2, y: h - 20, w: w - 24, text: subtitle, align: 'center', fontSize: 10, fontFamily: 'cascadia', color: '#475569' });
  } else {
    // TLS Cert ribbon seal
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' });
    prims.push({ type: 'ellipse', x: 12, y: 14, w: 30, h: 30, stroke: '#2f9e44', fill: '#d3f9d8' });
    prims.push({ type: 'icon', x: 19, y: 21, name: 'key', size: 16, color: '#2b8a3e' });
    prims.push({ type: 'text', x: 50, y: 12, w: w - 62, text: title, fontSize: 12, fontFamily: 'cascadia', bold: true });
    prims.push({ type: 'badge', x: 50, y: 36, w: 68, h: 18, text: pStr(instance, manifest, 'policy', 'TLS 1.3'), bg: '#d3f9d8', fg: '#1b6b3a', border: '#2f9e44', fontSize: 9 });
    if (subtitle) prims.push({ type: 'text', x: 50, y: h - 20, w: w - 60, text: subtitle, fontSize: 10, color: '#475569' });
  }

  return makeStandardResult(prims, instance, manifest);
};

// 7. ANNOTATIONS & LAYOUT RENDERER
export const renderAnnotationBlock: SmartRendererFn = (instance, manifest) => {
  const w = Math.max(100, instance.width);
  const h = Math.max(44, instance.height);
  const annKind = pStr(instance, manifest, 'annKind', 'sticky');
  const title = pTitle(instance, manifest);
  const subtitle = pStr(instance, manifest, 'subtitle');
  const prims: RenderPrimitive[] = [];

  if (annKind === 'sticky') {
    const fold = Math.min(20, w * 0.14);
    prims.push({ type: 'polygon', points: [[0, 0], [w - fold, 0], [w, fold], [w, h], [0, h]], stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'line', points: [[w - fold, 0], [w - fold, fold], [w, fold]], stroke: 'inherit', strokeWidth: 1 });
    if (pBool(instance, manifest, 'showPin', true)) {
      prims.push({ type: 'ellipse', x: w / 2 - 5, y: 5, w: 10, h: 10, stroke: '#b45309', fill: '#f59f00', strokeWidth: 1 });
    }
    prims.push({ type: 'text', x: 12, y: 18, w: w - 30, text: title, fontSize: 15, fontFamily: 'virgil', bold: true });
    if (subtitle) prims.push({ type: 'text', x: 12, y: 44, w: w - 24, text: subtitle, fontSize: 12, fontFamily: 'virgil', color: '#475569' });
  } else if (annKind === 'callout') {
    const bodyH = h - 18;
    prims.push({ type: 'polygon', points: [[0, 0], [w, 0], [w, bodyH], [w * 0.34, bodyH], [w * 0.2, h], [w * 0.16, bodyH], [0, bodyH]], stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 12, y: 10, w: w - 62, text: title, fontSize: 13, bold: true });
    if (pBool(instance, manifest, 'resolved', false)) {
      prims.push({ type: 'badge', x: w - 54, y: 8, w: 44, h: 16, text: 'OK ✓', bg: '#d3f9d8', fg: '#1b6b3a', fontSize: 8 });
    }
    if (subtitle) prims.push({ type: 'text', x: 12, y: 32, w: w - 24, text: subtitle, fontSize: 11, color: '#475569' });
  } else if (annKind === 'titlebar') {
    prims.push({ type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' });
    prims.push({ type: 'text', x: 14, y: 10, w: w - 140, text: title, fontSize: 16, bold: true });
    const meta = `${pStr(instance, manifest, 'author', 'Architekt')} · v${pStr(instance, manifest, 'docVersion', '1.0')}`;
    prims.push({ type: 'text', x: 14, y: 34, w: w - 140, text: meta, fontSize: 11, color: '#475569' });
    const status = pStr(instance, manifest, 'docStatus', 'APPROVED');
    const st = statusColors(status.toLowerCase());
    prims.push({ type: 'badge', x: w - 108, y: h / 2 - 12, w: 94, h: 24, text: status, bg: st.bg, fg: st.fg, border: st.dot, fontSize: 10 });
  } else {
    prims.push({ type: 'rect', x: 0, y: 22, w, h: h - 22, rx: 10, stroke: 'inherit', fill: 'inherit', strokeStyle: 'dashed', opacity: 0.9 });
    if (pBool(instance, manifest, 'showGuides', false)) {
      prims.push({ type: 'line', points: [[w / 2, 24], [w / 2, h - 2]], stroke: '#cbd5e1', strokeStyle: 'dashed', strokeWidth: 1 });
      prims.push({ type: 'line', points: [[2, 22 + (h - 22) / 2], [w - 2, 22 + (h - 22) / 2]], stroke: '#cbd5e1', strokeStyle: 'dashed', strokeWidth: 1 });
    }
    prims.push({ type: 'badge', x: 0, y: 0, w: Math.min(w - 16, Math.max(110, title.length * 8 + 20)), h: 22, text: title, bg: '#495057', fg: '#ffffff', fontSize: 11 });
  }

  return makeStandardResult(prims, instance, manifest);
};

const withDefaultProp = (
  base: SmartRendererFn,
  key: string,
  val: string,
): SmartRendererFn => (instance, manifest) =>
  base(
    {
      ...instance,
      props: { [key]: val, ...instance.props },
    },
    manifest,
  );

export const RENDERER_REGISTRY: Record<string, SmartRendererFn> = {
  renderFlowNode,
  renderSwimlane,
  renderPipelineBlock,
  renderArchNode,
  renderErdTable,
  renderErdRelation,
  renderUiMock,
  renderUmlC4Ddd,
  renderSecurityBlock,
  renderAnnotationBlock,
  // Specialized aliases used by PRO manifests & expansion blocks
  renderArchCard: withDefaultProp(renderArchNode, 'archKind', 'card'),
  renderDatabase: withDefaultProp(renderArchNode, 'archKind', 'cylinder'),
  renderApiGateway: withDefaultProp(renderArchNode, 'archKind', 'gateway'),
  renderBrokerNode: withDefaultProp(renderArchNode, 'archKind', 'broker'),
  renderStorageBucket: withDefaultProp(renderArchNode, 'archKind', 'bucket'),
  renderK8sPod: withDefaultProp(renderArchNode, 'archKind', 'k8s'),
  renderMonitoring: withDefaultProp(renderArchNode, 'archKind', 'monitoring'),
  renderLoopNode: withDefaultProp(renderFlowNode, 'flowShape', 'loop'),
  renderPipeline: withDefaultProp(renderPipelineBlock, 'pipelineMode', 'cicd'),
  renderLineChart: withDefaultProp(renderUiMock, 'uiKind', 'chart'),
  renderBrowserFrame: withDefaultProp(renderUiMock, 'uiKind', 'browser'),
  renderMarkdownEditor: withDefaultProp(renderUiMock, 'uiKind', 'markdown'),
  renderSettingsPanel: withDefaultProp(renderUiMock, 'uiKind', 'settings'),
  ...PRO_RENDERER_REGISTRY,
  ...DOMAIN_RENDERER_REGISTRY,
  ...EXTENDED_PACK_RENDERER_REGISTRY,
  ...ADV_FLOW_RENDERER_REGISTRY,
};
