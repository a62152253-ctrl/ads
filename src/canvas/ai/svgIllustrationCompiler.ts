import type { BaseElement, BezierNode, FillStyle, Point, StrokeStyle, VectorEffectsSpec } from '../core/types';
import { generateElementId } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { createBezierElement } from '../elements/LinearElement';

type Matrix2D = [number, number, number, number, number, number];

interface SvgGradientStop {
  offset: number;
  color: string;
  opacity?: number;
}

interface SvgGradientSpec {
  kind: 'linear' | 'radial';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  stops: SvgGradientStop[];
}

interface SvgShadowSpec {
  color: string;
  blur: number;
  offsetX?: number;
  offsetY?: number;
}

interface SvgInheritStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  fillOpacity: number;
  strokeOpacity: number;
  dashed: boolean;
  dotted: boolean;
  filterId?: string;
  inlineShadow?: SvgShadowSpec;
  inlineBlurPx?: number;
  transform: Matrix2D;
}

interface CubicSeg {
  x1: number;
  y1: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  x2: number;
  y2: number;
}

const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];

function mulMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix2D, x: number, y: number): Point {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function parseTransformAttr(raw?: string): Matrix2D {
  if (!raw || !raw.trim()) return IDENTITY_MATRIX;
  let mat: Matrix2D = IDENTITY_MATRIX;
  const cmdRe = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null = null;
  while ((match = cmdRe.exec(raw)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = (match[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    let next: Matrix2D = IDENTITY_MATRIX;
    if (fn === 'translate' && nums.length >= 1) {
      next = [1, 0, 0, 1, nums[0], nums[1] ?? 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      const sx = nums[0];
      const sy = nums[1] ?? sx;
      next = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = nums[1] ?? 0;
      const cy = nums[2] ?? 0;
      next = mulMatrix(
        mulMatrix([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]),
        [1, 0, 0, 1, -cx, -cy],
      );
    } else if (fn === 'skewx' && nums.length >= 1) {
      next = [1, 0, Math.tan((nums[0] * Math.PI) / 180), 1, 0, 0];
    } else if (fn === 'skewy' && nums.length >= 1) {
      next = [1, Math.tan((nums[0] * Math.PI) / 180), 0, 1, 0, 0];
    } else if (fn === 'matrix' && nums.length >= 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    }
    mat = mulMatrix(mat, next);
  }
  return mat;
}

function parseCssClassRules(svg: string): Map<string, Record<string, string>> {
  const map = new Map<string, Record<string, string>>();
  const styleBlockRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sb: RegExpExecArray | null = null;
  while ((sb = styleBlockRe.exec(svg)) !== null) {
    const css = sb[1] ?? '';
    const ruleRe = /\.([a-zA-Z0-9_-]+)\s*\{([^}]*)\}/g;
    let rm: RegExpExecArray | null = null;
    while ((rm = ruleRe.exec(css)) !== null) {
      const cls = rm[1].trim();
      const props: Record<string, string> = {};
      for (const decl of (rm[2] ?? '').split(';')) {
        const idx = decl.indexOf(':');
        if (idx === -1) continue;
        const k = decl.slice(0, idx).trim().toLowerCase();
        const v = decl.slice(idx + 1).trim();
        if (k && v) props[k] = v;
      }
      if (Object.keys(props).length > 0) {
        map.set(cls, { ...(map.get(cls) ?? {}), ...props });
      }
    }
  }
  return map;
}

function parseAttributes(
  rawAttrStr: string,
  cssClasses?: Map<string, Record<string, string>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null = null;
  while ((m = attrRe.exec(rawAttrStr)) !== null) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? '';
  }
  if (cssClasses && out.class) {
    for (const token of out.class.split(/\s+/)) {
      const clsRule = cssClasses.get(token.trim());
      if (clsRule) {
        for (const [k, v] of Object.entries(clsRule)) {
          if (out[k] === undefined) out[k] = v;
        }
      }
    }
  }
  if (out.style) {
    for (const part of out.style.split(';')) {
      const colonIdx = part.indexOf(':');
      if (colonIdx === -1) continue;
      const key = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      if (key && val) out[key] = val;
    }
  }
  return out;
}

function parseSvgCoordFrac(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const v = parseFloat(trimmed);
    return Number.isFinite(v) ? Math.max(-1, Math.min(2, v / 100)) : fallback;
  }
  const v = parseFloat(trimmed);
  return Number.isFinite(v) ? v : fallback;
}

function parseSvgGradients(svg: string): Map<string, SvgGradientSpec> {
  const grads = new Map<string, SvgGradientSpec>();
  const gradRe = /<(linearGradient|radialGradient)\b([^>]*)>([\s\S]*?)<\/(?:linearGradient|radialGradient)>/gi;
  let gm: RegExpExecArray | null = null;
  while ((gm = gradRe.exec(svg)) !== null) {
    const kind = gm[1].toLowerCase() === 'radialgradient' ? 'radial' : 'linear';
    const attrs = parseAttributes(gm[2]);
    if (!attrs.id) continue;
    const stops: SvgGradientStop[] = [];
    const stopRe = /<stop\b([^>]*)/gi;
    let sm: RegExpExecArray | null = null;
    while ((sm = stopRe.exec(gm[3])) !== null) {
      const sAttrs = parseAttributes(sm[1]);
      const color = sAttrs['stop-color'];
      if (!color) continue;
      let offset = parseSvgCoordFrac(sAttrs.offset, stops.length === 0 ? 0 : 1);
      if (offset > 1) offset = Math.min(1, offset / 100);
      offset = Math.max(0, Math.min(1, offset));
      const sOpRaw = sAttrs['stop-opacity'] !== undefined ? parseFloat(sAttrs['stop-opacity']) : undefined;
      stops.push({
        offset,
        color,
        ...(sOpRaw !== undefined && Number.isFinite(sOpRaw) ? { opacity: Math.max(0, Math.min(1, sOpRaw)) } : {}),
      });
    }
    if (stops.length === 0) continue;
    stops.sort((a, b) => a.offset - b.offset);
    grads.set(attrs.id, {
      kind,
      ...(kind === 'linear'
        ? {
            x1: parseSvgCoordFrac(attrs.x1, 0),
            y1: parseSvgCoordFrac(attrs.y1, 0),
            x2: parseSvgCoordFrac(attrs.x2, 0),
            y2: parseSvgCoordFrac(attrs.y2, 1),
          }
        : {
            cx: parseSvgCoordFrac(attrs.cx, 0.5),
            cy: parseSvgCoordFrac(attrs.cy, 0.5),
            r: Math.max(0.05, parseSvgCoordFrac(attrs.r, 0.5)),
          }),
      stops,
    });
  }
  return grads;
}

function parseSvgFilters(svg: string): Map<string, { shadow?: SvgShadowSpec; blurPx?: number }> {
  const filters = new Map<string, { shadow?: SvgShadowSpec; blurPx?: number }>();
  const filterRe = /<filter\b([^>]*)>([\s\S]*?)<\/filter>/gi;
  let fm: RegExpExecArray | null = null;
  while ((fm = filterRe.exec(svg)) !== null) {
    const attrs = parseAttributes(fm[1]);
    if (!attrs.id) continue;
    const dropMatch = fm[2].match(/<feDropShadow\b([^>]*)/i);
    if (dropMatch) {
      const d = parseAttributes(dropMatch[1]);
      const dx = parseFloat(d.dx ?? '0') || 0;
      const dy = parseFloat(d.dy ?? '4') || 4;
      const std = parseFloat(d.stddeviation ?? '6') || 6;
      const col = d['flood-color'] ?? '#0f172a';
      const op = d['flood-opacity'] !== undefined ? parseFloat(d['flood-opacity']) : 0.28;
      filters.set(attrs.id, {
        shadow: {
          color: col.startsWith('#') && Number.isFinite(op) ? hexWithAlpha(col, op) : col,
          blur: Math.max(1, std * 2),
          offsetX: dx,
          offsetY: dy,
        },
      });
      continue;
    }
    const blurMatch = fm[2].match(/<feGaussianBlur\b([^>]*)/i);
    if (blurMatch) {
      const b = parseAttributes(blurMatch[1]);
      const std = parseFloat((b.stddeviation ?? '4').split(/[\s,]+/)[0]) || 4;
      filters.set(attrs.id, { blurPx: Math.max(1, std) });
    }
  }
  return filters;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const a = Math.max(0, Math.min(1, alpha));
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${Number(a.toFixed(2))})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${Number(a.toFixed(2))})`;
  }
  return hex;
}

function resolveColorAndGradient(
  raw: string | undefined,
  gradients: Map<string, SvgGradientSpec>,
): { color?: string; gradient?: SvgGradientSpec } {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const urlMatch = trimmed.match(/^url\(\s*#([^)\s]+)\s*\)$/i);
  if (urlMatch) {
    const g = gradients.get(urlMatch[1]);
    if (g && g.stops.length > 0) {
      return { color: g.stops[0].color, gradient: g };
    }
    return { color: '#f97316' };
  }
  return { color: trimmed };
}

function arcToCubicSegments(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xAxisRotDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number,
): CubicSeg[] {
  if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6) {
    return [{ x1, y1, c1x: x1, c1y: y1, c2x: x2, c2y: y2, x2, y2 }];
  }

  const phi = (xAxisRotDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;

  const lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const denom = rx2 * y1pSq + ry2 * x1pSq;
  let factor = denom > 1e-9 ? Math.sqrt(Math.max(0, (rx2 * ry2 - denom) / denom)) : 0;
  if (largeArcFlag === sweepFlag) factor = -factor;

  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const ratio = len > 1e-9 ? Math.max(-1, Math.min(1, dot / len)) : 1;
    let ang = Math.acos(ratio);
    if (ux * vy - uy * vx < 0) ang = -ang;
    return ang;
  };

  const vx1 = (x1p - cxp) / rx;
  const vy1 = (y1p - cyp) / ry;
  const vx2 = (-x1p - cxp) / rx;
  const vy2 = (-y1p - cyp) / ry;

  const theta1 = vecAngle(1, 0, vx1, vy1);
  let dTheta = vecAngle(vx1, vy1, vx2, vy2);
  if (!sweepFlag && dTheta > 0) dTheta -= Math.PI * 2;
  if (sweepFlag && dTheta < 0) dTheta += Math.PI * 2;

  const segCount = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segCount;
  const alpha = (4 / 3) * Math.tan(delta / 4);
  const segs: CubicSeg[] = [];

  for (let i = 0; i < segCount; i += 1) {
    const t1 = theta1 + i * delta;
    const t2 = t1 + delta;
    const cos1 = Math.cos(t1);
    const sin1 = Math.sin(t1);
    const cos2 = Math.cos(t2);
    const sin2 = Math.sin(t2);

    const p1x = cos1;
    const p1y = sin1;
    const q1x = p1x - alpha * sin1;
    const q1y = p1y + alpha * cos1;
    const p2x = cos2;
    const p2y = sin2;
    const q2x = p2x + alpha * sin2;
    const q2y = p2y - alpha * cos2;

    const mapEllip = (ex: number, ey: number): Point => {
      const sx = ex * rx;
      const sy = ey * ry;
      return {
        x: cosPhi * sx - sinPhi * sy + cx,
        y: sinPhi * sx + cosPhi * sy + cy,
      };
    };

    const mStart = mapEllip(p1x, p1y);
    const mC1 = mapEllip(q1x, q1y);
    const mC2 = mapEllip(q2x, q2y);
    const mEnd = mapEllip(p2x, p2y);
    segs.push({
      x1: mStart.x,
      y1: mStart.y,
      c1x: mC1.x,
      c1y: mC1.y,
      c2x: mC2.x,
      c2y: mC2.y,
      x2: mEnd.x,
      y2: mEnd.y,
    });
  }
  return segs;
}

interface SubpathSpec {
  segments: CubicSeg[];
  closed: boolean;
}

function parseSvgPathSubpaths(d: string): SubpathSpec[] {
  const tokens: Array<{ cmd: string } | { num: number }> = [];
  let idx = 0;
  const len = d.length;
  let activeCmd = '';

  const skipSep = () => {
    while (idx < len && (d[idx] === ',' || /\s/.test(d[idx]))) idx += 1;
  };
  const readNum = (): number | null => {
    skipSep();
    const m = d.slice(idx).match(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/);
    if (!m) return null;
    idx += m[0].length;
    return Number(m[0]);
  };
  const readFlag = (): number | null => {
    skipSep();
    if (idx < len && (d[idx] === '0' || d[idx] === '1')) {
      const v = d[idx] === '1' ? 1 : 0;
      idx += 1;
      return v;
    }
    return null;
  };

  while (idx < len) {
    skipSep();
    if (idx >= len) break;
    const ch = d[idx];
    if (/[a-zA-Z]/.test(ch)) {
      activeCmd = ch;
      tokens.push({ cmd: ch });
      idx += 1;
      if (activeCmd === 'a' || activeCmd === 'A') {
        while (true) {
          const rx = readNum();
          if (rx === null) break;
          const ry = readNum() ?? 0;
          const rot = readNum() ?? 0;
          const la = readFlag() ?? 0;
          const sw = readFlag() ?? 0;
          const x = readNum() ?? 0;
          const y = readNum() ?? 0;
          tokens.push({ num: rx }, { num: ry }, { num: rot }, { num: la }, { num: sw }, { num: x }, { num: y });
        }
      }
      continue;
    }
    const n = readNum();
    if (n === null) {
      idx += 1;
    } else {
      tokens.push({ num: n });
    }
  }

  const subpaths: SubpathSpec[] = [];
  let cur: SubpathSpec | null = null;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCmd = '';
  let lastC2x = 0;
  let lastC2y = 0;

  let i = 0;
  const hasNum = () => i < tokens.length && 'num' in tokens[i];
  const nextNum = () => {
    const t = tokens[i++];
    return 'num' in t ? t.num : 0;
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (!('cmd' in tok)) {
      i += 1;
      continue;
    }
    const cmd = tok.cmd;
    i += 1;
    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'Z') {
      if (cur) {
        if (Math.hypot(sx - cx, sy - cy) > 0.25) {
          cur.segments.push({ x1: cx, y1: cy, c1x: cx, c1y: cy, c2x: sx, c2y: sy, x2: sx, y2: sy });
        }
        cur.closed = true;
        cx = sx;
        cy = sy;
      }
      lastCmd = upper;
      continue;
    }

    if (upper === 'M') {
      let firstPair = true;
      while (hasNum()) {
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        if (firstPair) {
          cur = { segments: [], closed: false };
          subpaths.push(cur);
          sx = nx;
          sy = ny;
          firstPair = false;
        } else if (cur) {
          cur.segments.push({ x1: cx, y1: cy, c1x: cx, c1y: cy, c2x: nx, c2y: ny, x2: nx, y2: ny });
        }
        cx = nx;
        cy = ny;
      }
      lastCmd = upper;
      continue;
    }

    if (!cur) {
      cur = { segments: [], closed: false };
      subpaths.push(cur);
      sx = cx;
      sy = cy;
    }

    if (upper === 'L') {
      while (hasNum()) {
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        cur.segments.push({ x1: cx, y1: cy, c1x: cx, c1y: cy, c2x: nx, c2y: ny, x2: nx, y2: ny });
        cx = nx;
        cy = ny;
      }
    } else if (upper === 'H') {
      while (hasNum()) {
        const nx = (isRel ? cx : 0) + nextNum();
        cur.segments.push({ x1: cx, y1: cy, c1x: cx, c1y: cy, c2x: nx, c2y: cy, x2: nx, y2: cy });
        cx = nx;
      }
    } else if (upper === 'V') {
      while (hasNum()) {
        const ny = (isRel ? cy : 0) + nextNum();
        cur.segments.push({ x1: cx, y1: cy, c1x: cx, c1y: cy, c2x: cx, c2y: ny, x2: cx, y2: ny });
        cy = ny;
      }
    } else if (upper === 'C') {
      while (hasNum()) {
        const c1x = (isRel ? cx : 0) + nextNum();
        const c1y = (isRel ? cy : 0) + nextNum();
        const c2x = (isRel ? cx : 0) + nextNum();
        const c2y = (isRel ? cy : 0) + nextNum();
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        cur.segments.push({ x1: cx, y1: cy, c1x, c1y, c2x, c2y, x2: nx, y2: ny });
        lastC2x = c2x;
        lastC2y = c2y;
        cx = nx;
        cy = ny;
        lastCmd = 'C';
      }
    } else if (upper === 'S') {
      while (hasNum()) {
        const c1x = lastCmd === 'C' || lastCmd === 'S' ? 2 * cx - lastC2x : cx;
        const c1y = lastCmd === 'C' || lastCmd === 'S' ? 2 * cy - lastC2y : cy;
        const c2x = (isRel ? cx : 0) + nextNum();
        const c2y = (isRel ? cy : 0) + nextNum();
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        cur.segments.push({ x1: cx, y1: cy, c1x, c1y, c2x, c2y, x2: nx, y2: ny });
        lastC2x = c2x;
        lastC2y = c2y;
        cx = nx;
        cy = ny;
        lastCmd = 'S';
      }
    } else if (upper === 'Q') {
      while (hasNum()) {
        const qx = (isRel ? cx : 0) + nextNum();
        const qy = (isRel ? cy : 0) + nextNum();
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        const c1x = cx + (2 / 3) * (qx - cx);
        const c1y = cy + (2 / 3) * (qy - cy);
        const c2x = nx + (2 / 3) * (qx - nx);
        const c2y = ny + (2 / 3) * (qy - ny);
        cur.segments.push({ x1: cx, y1: cy, c1x, c1y, c2x, c2y, x2: nx, y2: ny });
        lastC2x = qx;
        lastC2y = qy;
        cx = nx;
        cy = ny;
        lastCmd = 'Q';
      }
    } else if (upper === 'T') {
      while (hasNum()) {
        const qx = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cx - lastC2x : cx;
        const qy = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cy - lastC2y : cy;
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        const c1x = cx + (2 / 3) * (qx - cx);
        const c1y = cy + (2 / 3) * (qy - cy);
        const c2x = nx + (2 / 3) * (qx - nx);
        const c2y = ny + (2 / 3) * (qy - ny);
        cur.segments.push({ x1: cx, y1: cy, c1x, c1y, c2x, c2y, x2: nx, y2: ny });
        lastC2x = qx;
        lastC2y = qy;
        cx = nx;
        cy = ny;
        lastCmd = 'T';
      }
    } else if (upper === 'A') {
      while (hasNum()) {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const la = nextNum();
        const sw = nextNum();
        const nx = (isRel ? cx : 0) + nextNum();
        const ny = (isRel ? cy : 0) + nextNum();
        const arcSegs = arcToCubicSegments(cx, cy, rx, ry, rot, la, sw, nx, ny);
        cur.segments.push(...arcSegs);
        cx = nx;
        cy = ny;
      }
    }
    lastCmd = upper;
  }

  return subpaths.filter((sp) => sp.segments.length > 0);
}

function cubicSubpathToBezierNodes(
  subpath: SubpathSpec,
  matrix: Matrix2D,
): { minX: number; minY: number; maxX: number; maxY: number; nodes: BezierNode[] } {
  const transformed = subpath.segments.map((s) => {
    const p1 = applyMatrix(matrix, s.x1, s.y1);
    const c1 = applyMatrix(matrix, s.c1x, s.c1y);
    const c2 = applyMatrix(matrix, s.c2x, s.c2y);
    const p2 = applyMatrix(matrix, s.x2, s.y2);
    return { x1: p1.x, y1: p1.y, c1x: c1.x, c1y: c1.y, c2x: c2.x, c2y: c2.y, x2: p2.x, y2: p2.y };
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const seg of transformed) {
    for (let t = 0; t <= 1.0001; t += 0.25) {
      const omt = 1 - t;
      const bx =
        omt * omt * omt * seg.x1 +
        3 * omt * omt * t * seg.c1x +
        3 * omt * t * t * seg.c2x +
        t * t * t * seg.x2;
      const by =
        omt * omt * omt * seg.y1 +
        3 * omt * omt * t * seg.c1y +
        3 * omt * t * t * seg.c2y +
        t * t * t * seg.y2;
      expand(bx, by);
    }
  }

  const nodes: BezierNode[] = [];
  const first = transformed[0];
  nodes.push({
    x: first.x1 - minX,
    y: first.y1 - minY,
    inX: 0,
    inY: 0,
    outX: first.c1x - first.x1,
    outY: first.c1y - first.y1,
  });

  for (let i = 0; i < transformed.length; i += 1) {
    const seg = transformed[i];
    const nextSeg = i + 1 < transformed.length ? transformed[i + 1] : null;
    const isFinalClosePoint =
      subpath.closed &&
      !nextSeg &&
      Math.hypot(seg.x2 - first.x1, seg.y2 - first.y1) < 0.75;

    if (isFinalClosePoint) {
      nodes[0].inX = seg.c2x - first.x1;
      nodes[0].inY = seg.c2y - first.y1;
    } else {
      nodes.push({
        x: seg.x2 - minX,
        y: seg.y2 - minY,
        inX: seg.c2x - seg.x2,
        inY: seg.c2y - seg.y2,
        outX: nextSeg ? nextSeg.c1x - seg.x2 : 0,
        outY: nextSeg ? nextSeg.c1y - seg.y2 : 0,
      });
    }
  }

  return { minX, minY, maxX, maxY, nodes };
}

function ellipseToBezierSegments(cx: number, cy: number, rx: number, ry: number): SubpathSpec {
  const k = 0.5522847498;
  const kx = rx * k;
  const ky = ry * k;
  return {
    closed: true,
    segments: [
      { x1: cx, y1: cy - ry, c1x: cx + kx, c1y: cy - ry, c2x: cx + rx, c2y: cy - ky, x2: cx + rx, y2: cy },
      { x1: cx + rx, y1: cy, c1x: cx + rx, c1y: cy + ky, c2x: cx + kx, c2y: cy + ry, x2: cx, y2: cy + ry },
      { x1: cx, y1: cy + ry, c1x: cx - kx, c1y: cy + ry, c2x: cx - rx, c2y: cy + ky, x2: cx - rx, y2: cy },
      { x1: cx - rx, y1: cy, c1x: cx - rx, c1y: cy - ky, c2x: cx - kx, c2y: cy - ry, x2: cx, y2: cy - ry },
    ],
  };
}

function parseNumberPairs(raw: string): Point[] {
  const nums = (raw.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
  const pts: Point[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: nums[i], y: nums[i + 1] });
  }
  return pts;
}

export interface CompiledSvgIllustration {
  elements: BaseElement[];
  groupId: string;
  bounds: { x: number; y: number; width: number; height: number };
}

export function compileSvgToCanvasElements(options: {
  svg: string;
  originX: number;
  originY: number;
  targetWidth?: number;
  targetHeight?: number;
  defaultStroke?: string;
  roughness?: number;
  frameId?: string | null;
  renderBehind?: boolean;
}): CompiledSvgIllustration {
  const cleanedSvg = options.svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(?:title|desc|defs)[\s\S]*?<\/(?:title|desc|defs)>/gi, (block) =>
      block.toLowerCase().startsWith('<defs') ? block : '',
    );

  const gradients = parseSvgGradients(cleanedSvg);
  const filters = parseSvgFilters(cleanedSvg);
  const cssClasses = parseCssClassRules(cleanedSvg);

  let vbMinX = 0;
  let vbMinY = 0;
  let vbW = 240;
  let vbH = 240;
  let hasExplicitViewBox = false;

  const svgOpenMatch = cleanedSvg.match(/<svg\b([^>]*)>/i);
  if (svgOpenMatch) {
    const rootAttrs = parseAttributes(svgOpenMatch[1]);
    if (rootAttrs.viewbox) {
      const nums = (rootAttrs.viewbox.match(/[-+]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
      if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
        [vbMinX, vbMinY, vbW, vbH] = nums;
        hasExplicitViewBox = true;
      }
    } else if (rootAttrs.width && rootAttrs.height) {
      const rw = parseFloat(rootAttrs.width);
      const rh = parseFloat(rootAttrs.height);
      if (Number.isFinite(rw) && rw > 0 && Number.isFinite(rh) && rh > 0) {
        vbW = rw;
        vbH = rh;
        hasExplicitViewBox = true;
      }
    }
  }

  const desiredW = Math.max(80, options.targetWidth ?? 260);
  const desiredH = Math.max(80, options.targetHeight ?? 260);
  const rootScale = Math.min(desiredW / vbW, desiredH / vbH);
  const rootMatrix: Matrix2D = mulMatrix(
    [1, 0, 0, 1, options.originX, options.originY],
    mulMatrix([rootScale, 0, 0, rootScale, 0, 0], [1, 0, 0, 1, -vbMinX, -vbMinY]),
  );

  const groupId = `grp_illust_${generateElementId().slice(0, 8)}`;
  const roughness = options.roughness ?? 0;

  interface CollectedShape {
    el: BaseElement;
  }
  const built: CollectedShape[] = [];

  const stack: SvgInheritStyle[] = [
    {
      fill: options.defaultStroke ?? '#0f172a',
      stroke: 'none',
      strokeWidth: 2,
      opacity: 1,
      fillOpacity: 1,
      strokeOpacity: 1,
      dashed: false,
      dotted: false,
      transform: rootMatrix,
    },
  ];

  const tagRe = /<\/?([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let tagMatch: RegExpExecArray | null = null;
  let insideIgnoredDepth = 0;

  while ((tagMatch = tagRe.exec(cleanedSvg)) !== null) {
    const fullTag = tagMatch[0];
    const tagName = tagMatch[1].toLowerCase();
    const attrStr = tagMatch[2] ?? '';
    const isClosing = fullTag.startsWith('</');
    const selfClosing = tagMatch[3] === '/';

    if (tagName === 'defs' || tagName === 'lineargradient' || tagName === 'radialgradient' || tagName === 'filter' || tagName === 'style') {
      if (!isClosing && !selfClosing) insideIgnoredDepth += 1;
      else if (isClosing && insideIgnoredDepth > 0) insideIgnoredDepth -= 1;
      continue;
    }
    if (insideIgnoredDepth > 0) continue;

    if (isClosing) {
      if ((tagName === 'g' || tagName === 'svg') && stack.length > 1) {
        stack.pop();
      }
      continue;
    }

    const parent = stack[stack.length - 1];
    const attrs = parseAttributes(attrStr, cssClasses);
    if (attrs.display === 'none' || attrs.visibility === 'hidden') continue;
    const rawFill = attrs.fill === 'currentColor' ? options.defaultStroke ?? '#0f172a' : attrs.fill;
    const rawStroke = attrs.stroke === 'currentColor' ? options.defaultStroke ?? '#0f172a' : attrs.stroke;
    const resolvedFill = resolveColorAndGradient(rawFill, gradients);
    const resolvedStroke = resolveColorAndGradient(rawStroke, gradients);
    const fillVal = resolvedFill.color ?? parent.fill;
    const strokeVal = resolvedStroke.color ?? parent.stroke;
    const fillGradient = resolvedFill.gradient ?? (rawFill === undefined ? resolveColorAndGradient(parent.fill, gradients).gradient : undefined);
    const swVal = attrs['stroke-width'] !== undefined ? parseFloat(attrs['stroke-width']) : parent.strokeWidth;
    const opVal = attrs.opacity !== undefined ? parseFloat(attrs.opacity) : parent.opacity;
    const fOpVal = attrs['fill-opacity'] !== undefined ? parseFloat(attrs['fill-opacity']) : parent.fillOpacity;
    const sOpVal = attrs['stroke-opacity'] !== undefined ? parseFloat(attrs['stroke-opacity']) : parent.strokeOpacity;
    let inlineShadow: SvgShadowSpec | undefined = parent.inlineShadow;
    let inlineBlurPx: number | undefined = parent.inlineBlurPx;
    let nextFilterId = parent.filterId;
    if (attrs.filter) {
      const fUrl = attrs.filter.match(/^url\(\s*#([^)\s]+)\s*\)$/i);
      if (fUrl) {
        nextFilterId = fUrl[1];
        const fSpec = filters.get(fUrl[1]);
        if (fSpec?.shadow) inlineShadow = fSpec.shadow;
        if (fSpec?.blurPx) inlineBlurPx = fSpec.blurPx;
      } else {
        const ds = attrs.filter.match(/drop-shadow\(([^)]+)\)/i);
        if (ds) {
          const parts = ds[1].trim().split(/\s+/);
          const ox = parseFloat(parts[0] ?? '0') || 0;
          const oy = parseFloat(parts[1] ?? '4') || 4;
          const bl = parseFloat(parts[2] ?? '6') || 6;
          const col = parts.slice(3).join(' ').trim() || 'rgba(15,23,42,0.28)';
          inlineShadow = { color: col, blur: Math.max(1, bl), offsetX: ox, offsetY: oy };
        }
        const blM = attrs.filter.match(/\bblur\(\s*([\d.]+)/i);
        if (blM) {
          inlineBlurPx = Math.max(1, parseFloat(blM[1]) || 3);
        }
      }
    }
    const localMat = parseTransformAttr(attrs.transform);
    const merged: SvgInheritStyle = {
      fill: fillVal,
      stroke: strokeVal,
      strokeWidth: Number.isFinite(swVal) ? Math.max(0.4, swVal) : parent.strokeWidth,
      opacity: Number.isFinite(opVal) ? opVal : parent.opacity,
      fillOpacity: Number.isFinite(fOpVal) ? fOpVal : parent.fillOpacity,
      strokeOpacity: Number.isFinite(sOpVal) ? sOpVal : parent.strokeOpacity,
      dashed: Boolean(attrs['stroke-dasharray'] && attrs['stroke-dasharray'] !== 'none') || parent.dashed,
      dotted: Boolean(attrs['stroke-dasharray'] && /^\s*1\b|dotted/.test(attrs['stroke-dasharray'])) || parent.dotted,
      filterId: nextFilterId,
      inlineShadow,
      inlineBlurPx,
      transform: mulMatrix(parent.transform, localMat),
    };

    if (tagName === 'g' || tagName === 'svg') {
      if (!selfClosing) stack.push(merged);
      continue;
    }

    const hasFill = merged.fill !== 'none' && merged.fill !== 'transparent';
    const hasStroke = merged.stroke !== 'none' && merged.stroke !== 'transparent';
    if (!hasFill && !hasStroke && tagName !== 'text') continue;

    const fillStyle: FillStyle = hasFill ? 'solid' : 'none';
    const backgroundColor = hasFill ? merged.fill : 'transparent';
    const strokeColor = hasStroke ? merged.stroke : 'transparent';
    const strokeStyle: StrokeStyle = merged.dotted ? 'dotted' : merged.dashed ? 'dashed' : 'solid';
    const scaleFactor = Math.hypot(merged.transform[0], merged.transform[1]) || rootScale;
    const strokeWidth = Math.max(1, Number((merged.strokeWidth * scaleFactor).toFixed(2)));
    const opacity = Math.max(
      5,
      Math.min(100, Math.round(merged.opacity * (hasFill ? merged.fillOpacity : merged.strokeOpacity) * 100)),
    );
    const vectorShading =
      (hasFill && fillGradient) || merged.inlineShadow || merged.inlineBlurPx
        ? {
            ...(hasFill && fillGradient ? { gradient: fillGradient } : {}),
            ...(merged.inlineShadow ? { shadow: merged.inlineShadow } : {}),
            ...(merged.inlineBlurPx ? { softBlurPx: Math.round(merged.inlineBlurPx * scaleFactor * 10) / 10 } : {}),
          }
        : undefined;
    let elementEffects: VectorEffectsSpec | undefined;
    if (vectorShading) {
      elementEffects = {};
      if (vectorShading.gradient && vectorShading.gradient.stops.length > 0) {
        const g = vectorShading.gradient;
        elementEffects.gradientType = g.kind;
        if (g.kind === 'linear') {
          const dxG = (g.x2 ?? 0) - (g.x1 ?? 0);
          const dyG = (g.y2 ?? 1) - (g.y1 ?? 0);
          elementEffects.gradientAngleDeg = Math.round(((Math.atan2(dxG, dyG) * 180) / Math.PI + 360) % 360);
        }
        elementEffects.gradientStartColor = g.stops[0].color;
        elementEffects.gradientEndColor = g.stops[g.stops.length - 1].color;
        elementEffects.gradientStops = g.stops.map((s) => ({ offset: s.offset, color: s.color }));
      }
      if (vectorShading.shadow) {
        elementEffects.shadowColor = vectorShading.shadow.color;
        elementEffects.shadowBlur = vectorShading.shadow.blur;
        elementEffects.shadowOffsetX = vectorShading.shadow.offsetX;
        elementEffects.shadowOffsetY = vectorShading.shadow.offsetY;
      }
      if (vectorShading.softBlurPx) {
        elementEffects.softBlurPx = vectorShading.softBlurPx;
      }
    }
    const commonCustom: Record<string, unknown> = {
      illustrationPart: true,
      illustrationGroupId: groupId,
      ...(options.renderBehind ? { renderBehind: true } : {}),
      ...(vectorShading ? { vectorShading } : {}),
    };

    const pushBezierSubpath = (sp: SubpathSpec) => {
      const { minX, minY, maxX, maxY, nodes } = cubicSubpathToBezierNodes(sp, merged.transform);
      if (nodes.length < 2) return;
      const bez = createBezierElement({
        type: 'bezier',
        x: minX,
        y: minY,
        width: Math.max(2, maxX - minX),
        height: Math.max(2, maxY - minY),
        bezierNodes: nodes,
        closed: sp.closed,
        fillStyle,
        backgroundColor,
        strokeColor,
        strokeWidth,
        strokeStyle,
        roughness,
        opacity,
        effects: elementEffects,
        groupIds: [groupId],
        frameId: options.frameId ?? null,
        customData: commonCustom,
      });
      built.push({ el: bez });
    };

    const isAxisAligned =
      Math.abs(merged.transform[1]) < 1e-4 && Math.abs(merged.transform[2]) < 1e-4;

    if (tagName === 'rect') {
      const x = parseFloat(attrs.x ?? '0') || 0;
      const y = parseFloat(attrs.y ?? '0') || 0;
      const w = parseFloat(attrs.width ?? '0') || 0;
      const h = parseFloat(attrs.height ?? '0') || 0;
      const rx = parseFloat(attrs.rx ?? attrs.ry ?? '0') || 0;
      if (w <= 0 || h <= 0) continue;

      if (isAxisAligned) {
        const tl = applyMatrix(merged.transform, x, y);
        const br = applyMatrix(merged.transform, x + w, y + h);
        const cornerR = rx > 0 ? Math.max(0, Math.round(rx * scaleFactor * 10) / 10) : 0;
        built.push({
          el: createElement({
            type: 'rectangle',
            x: Math.min(tl.x, br.x),
            y: Math.min(tl.y, br.y),
            width: Math.max(2, Math.abs(br.x - tl.x)),
            height: Math.max(2, Math.abs(br.y - tl.y)),
            roundness: cornerR > 0,
            cornerRadius: cornerR > 0 ? cornerR : undefined,
            fillStyle,
            backgroundColor,
            strokeColor,
            strokeWidth,
            strokeStyle,
            roughness,
            opacity,
            effects: elementEffects,
            groupIds: [groupId],
            frameId: options.frameId ?? null,
            customData: commonCustom,
          }),
        });
      } else {
        const cr = Math.min(rx, w / 2, h / 2);
        if (cr > 0.5) {
          const k = 0.55228475 * cr;
          pushBezierSubpath({
            closed: true,
            segments: [
              { x1: x + cr, y1: y, c1x: x + cr, c1y: y, c2x: x + w - cr, c2y: y, x2: x + w - cr, y2: y },
              { x1: x + w - cr, y1: y, c1x: x + w - cr + k, c1y: y, c2x: x + w, c2y: y + cr - k, x2: x + w, y2: y + cr },
              { x1: x + w, y1: y + cr, c1x: x + w, c1y: y + cr, c2x: x + w, c2y: y + h - cr, x2: x + w, y2: y + h - cr },
              { x1: x + w, y1: y + h - cr, c1x: x + w, c1y: y + h - cr + k, c2x: x + w - cr + k, c2y: y + h, x2: x + w - cr, y2: y + h },
              { x1: x + w - cr, y1: y + h, c1x: x + w - cr, c1y: y + h, c2x: x + cr, c2y: y + h, x2: x + cr, y2: y + h },
              { x1: x + cr, y1: y + h, c1x: x + cr - k, c1y: y + h, c2x: x, c2y: y + h - cr + k, x2: x, y2: y + h - cr },
              { x1: x, y1: y + h - cr, c1x: x, c1y: y + h - cr, c2x: x, c2y: y + cr, x2: x, y2: y + cr },
              { x1: x, y1: y + cr, c1x: x, c1y: y + cr - k, c2x: x + cr - k, c2y: y, x2: x + cr, y2: y },
            ],
          });
        } else {
          pushBezierSubpath({
            closed: true,
            segments: [
              { x1: x, y1: y, c1x: x, c1y: y, c2x: x + w, c2y: y, x2: x + w, y2: y },
              { x1: x + w, y1: y, c1x: x + w, c1y: y, c2x: x + w, c2y: y + h, x2: x + w, y2: y + h },
              { x1: x + w, y1: y + h, c1x: x + w, c1y: y + h, c2x: x, c2y: y + h, x2: x, y2: y + h },
              { x1: x, y1: y + h, c1x: x, c1y: y + h, c2x: x, c2y: y, x2: x, y2: y },
            ],
          });
        }
      }
    } else if (tagName === 'circle' || tagName === 'ellipse') {
      const cx = parseFloat(attrs.cx ?? '0') || 0;
      const cy = parseFloat(attrs.cy ?? '0') || 0;
      const rx = tagName === 'circle' ? parseFloat(attrs.r ?? '0') || 0 : parseFloat(attrs.rx ?? attrs.r ?? '0') || 0;
      const ry = tagName === 'circle' ? rx : parseFloat(attrs.ry ?? attrs.r ?? '0') || 0;
      if (rx <= 0 || ry <= 0) continue;

      if (isAxisAligned) {
        const tl = applyMatrix(merged.transform, cx - rx, cy - ry);
        const br = applyMatrix(merged.transform, cx + rx, cy + ry);
        built.push({
          el: createElement({
            type: 'ellipse',
            x: Math.min(tl.x, br.x),
            y: Math.min(tl.y, br.y),
            width: Math.max(2, Math.abs(br.x - tl.x)),
            height: Math.max(2, Math.abs(br.y - tl.y)),
            fillStyle,
            backgroundColor,
            strokeColor,
            strokeWidth,
            strokeStyle,
            roughness,
            opacity,
            effects: elementEffects,
            groupIds: [groupId],
            frameId: options.frameId ?? null,
            customData: commonCustom,
          }),
        });
      } else {
        pushBezierSubpath(ellipseToBezierSegments(cx, cy, rx, ry));
      }
    } else if (tagName === 'line') {
      const p1 = applyMatrix(merged.transform, parseFloat(attrs.x1 ?? '0') || 0, parseFloat(attrs.y1 ?? '0') || 0);
      const p2 = applyMatrix(merged.transform, parseFloat(attrs.x2 ?? '0') || 0, parseFloat(attrs.y2 ?? '0') || 0);
      const minX = Math.min(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      built.push({
        el: createElement({
          type: 'line',
          x: minX,
          y: minY,
          width: Math.max(1, Math.abs(p2.x - p1.x)),
          height: Math.max(1, Math.abs(p2.y - p1.y)),
          points: [
            { x: p1.x - minX, y: p1.y - minY },
            { x: p2.x - minX, y: p2.y - minY },
          ],
          strokeColor: hasStroke ? strokeColor : backgroundColor,
          strokeWidth,
          strokeStyle,
          roughness,
          opacity,
          groupIds: [groupId],
          frameId: options.frameId ?? null,
          customData: commonCustom,
        }),
      });
    } else if (tagName === 'polygon' || tagName === 'polyline') {
      const pts = parseNumberPairs(attrs.points ?? '');
      if (pts.length < 2) continue;
      const segs: CubicSeg[] = [];
      for (let i = 0; i < pts.length - 1; i += 1) {
        segs.push({
          x1: pts[i].x,
          y1: pts[i].y,
          c1x: pts[i].x,
          c1y: pts[i].y,
          c2x: pts[i + 1].x,
          c2y: pts[i + 1].y,
          x2: pts[i + 1].x,
          y2: pts[i + 1].y,
        });
      }
      if (tagName === 'polygon' && pts.length >= 3) {
        const last = pts[pts.length - 1];
        const first = pts[0];
        if (Math.hypot(first.x - last.x, first.y - last.y) > 0.25) {
          segs.push({
            x1: last.x,
            y1: last.y,
            c1x: last.x,
            c1y: last.y,
            c2x: first.x,
            c2y: first.y,
            x2: first.x,
            y2: first.y,
          });
        }
      }
      pushBezierSubpath({ segments: segs, closed: tagName === 'polygon' });
    } else if (tagName === 'path' && attrs.d) {
      const subpaths = parseSvgPathSubpaths(attrs.d);
      for (const sp of subpaths) {
        pushBezierSubpath(sp);
      }
    } else if (tagName === 'text' && !selfClosing) {
      const closeIdx = cleanedSvg.indexOf('</text>', tagRe.lastIndex);
      if (closeIdx !== -1) {
        const innerRaw = cleanedSvg.slice(tagRe.lastIndex, closeIdx).replace(/<[^>]+>/g, '').trim();
        const textContent = innerRaw
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"');
        if (textContent) {
          const fsRaw = parseFloat(attrs['font-size'] ?? '16') || 16;
          const fs = Math.max(10, Math.min(72, Math.round(fsRaw * scaleFactor)));
          const tx = parseFloat(attrs.x ?? '0') || 0;
          const ty = (parseFloat(attrs.y ?? '0') || 0) - fsRaw * 0.85;
          const posPt = applyMatrix(merged.transform, tx, ty);
          const anchor = attrs['text-anchor'] === 'middle' ? 'center' : attrs['text-anchor'] === 'end' ? 'right' : 'left';
          const estW = Math.max(24, Math.round(textContent.length * fs * 0.6));
          const xAligned = anchor === 'center' ? posPt.x - estW / 2 : anchor === 'right' ? posPt.x - estW : posPt.x;
          built.push({
            el: createElement({
              type: 'text',
              x: xAligned,
              y: posPt.y,
              width: estW,
              height: Math.round(fs * 1.35),
              text: textContent,
              fontSize: fs,
              textAlign: anchor,
              strokeColor: hasFill ? backgroundColor : strokeColor !== 'transparent' ? strokeColor : '#1e1e1e',
              opacity,
              groupIds: [groupId],
              frameId: options.frameId ?? null,
              customData: { ...commonCustom, svgText: true },
            }),
          });
        }
        tagRe.lastIndex = closeIdx + 7;
      }
    }
  }

  const elements = built.map((b) => b.el);
  if (elements.length === 0) {
    return {
      elements: [],
      groupId,
      bounds: { x: options.originX, y: options.originY, width: 0, height: 0 },
    };
  }

  let gMinX = Infinity;
  let gMinY = Infinity;
  let gMaxX = -Infinity;
  let gMaxY = -Infinity;
  for (const el of elements) {
    gMinX = Math.min(gMinX, el.x);
    gMinY = Math.min(gMinY, el.y);
    gMaxX = Math.max(gMaxX, el.x + el.width);
    gMaxY = Math.max(gMaxY, el.y + el.height);
  }

  // If explicit viewBox was missing and parsed SVG extended outside assumed 240x240, re-normalize neatly to target box
  if (!hasExplicitViewBox) {
    const rawW = Math.max(1, gMaxX - gMinX);
    const rawH = Math.max(1, gMaxY - gMinY);
    const normScale = Math.min(desiredW / rawW, desiredH / rawH);
    const offsetX = options.originX - gMinX * normScale;
    const offsetY = options.originY - gMinY * normScale;
    for (const el of elements) {
      el.x = el.x * normScale + offsetX;
      el.y = el.y * normScale + offsetY;
      el.width = Math.max(1, el.width * normScale);
      el.height = Math.max(1, el.height * normScale);
      el.strokeWidth = Math.max(1, Math.min(6, Number((el.strokeWidth * normScale).toFixed(2))));
      if (typeof el.cornerRadius === 'number') {
        el.cornerRadius = Math.round(el.cornerRadius * normScale * 10) / 10;
      }
      if (typeof el.fontSize === 'number') {
        el.fontSize = Math.max(10, Math.round(el.fontSize * normScale));
      }
      if (el.points) {
        el.points = el.points.map((p) => ({ x: p.x * normScale, y: p.y * normScale }));
      }
      if (el.bezierNodes) {
        el.bezierNodes = el.bezierNodes.map((n) => ({
          x: n.x * normScale,
          y: n.y * normScale,
          inX: n.inX * normScale,
          inY: n.inY * normScale,
          outX: n.outX * normScale,
          outY: n.outY * normScale,
        }));
      }
    }
    gMinX = options.originX;
    gMinY = options.originY;
    gMaxX = options.originX + rawW * normScale;
    gMaxY = options.originY + rawH * normScale;
  }

  return {
    elements,
    groupId,
    bounds: {
      x: Math.round(gMinX),
      y: Math.round(gMinY),
      width: Math.round(gMaxX - gMinX),
      height: Math.round(gMaxY - gMinY),
    },
  };
}
