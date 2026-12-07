import { computeArrowhead } from '../connectors/Arrowheads';
import type { BaseElement, FillStyle, FontFamily, Point, StrokeStyle, ThemeMode } from '../core/types';
import { getDiamondVertices } from '../geometry/ShapeGeometry';
import {
  applyStrokeDash,
  drawRoughEllipse,
  drawRoughPolygon,
  fillPolygonPattern,
  sketchLine,
  sketchRoundedRect,
} from '../rendering/RoughRenderer';
import { resolveFontCss, wrapParagraphs } from '../rendering/TextRenderer';
import type { EvaluatedPort, PortDefinition, ShapeRendererResult, SmartIconName } from './types';

export function nx(pct: number, width: number): number {
  return (pct / 100) * width;
}

export function ny(pct: number, height: number): number {
  return (pct / 100) * height;
}

export function scalePorts(ports: PortDefinition[], width: number, height: number): EvaluatedPort[] {
  return ports.map((p) => ({
    id: p.id,
    side: p.side,
    label: p.label,
    x: nx(p.x, width),
    y: ny(p.y, height),
  }));
}

export function escapeSvgText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getIconSvgPaths(name: SmartIconName): string[] {
  switch (name) {
    case 'server':
      return [
        'M3 4h18v6H3z',
        'M3 14h18v6H3z',
        'M7 7h.01M7 17h.01',
      ];
    case 'db':
      return [
        'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z',
        'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
        'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
      ];
    case 'cloud':
      return [
        'M6.5 19h11a4.5 4.5 0 0 0 .9-8.9A6 6 0 0 0 6.8 8.3 4 4 0 0 0 6.5 19z',
      ];
    case 'lock':
      return [
        'M5 11h14v10H5z',
        'M8 11V7a4 4 0 0 1 8 0v4',
      ];
    case 'shield':
      return [
        'M12 2l8 3v6c0 5.5-3.4 9.7-8 11-4.6-1.3-8-5.5-8-11V5l8-3z',
      ];
    case 'user':
      return [
        'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
        'M4 21v-1a6 6 0 0 1 16 0v1',
      ];
    case 'key':
      return [
        'M7.5 15.5a4.5 4.5 0 1 1 3.8-6.9L21 8.5v3h-2.5v2.5H16v-2.5l-4.2-.1a4.5 4.5 0 0 1-4.3 4.1z',
      ];
    case 'bell':
      return [
        'M6 8a6 6 0 0 1 12 0c0 5 2 7 2 7H4s2-2 2-7z',
        'M10 19a2 2 0 0 0 4 0',
      ];
    case 'mail':
      return [
        'M3 5h18v14H3z',
        'M3 6l9 7 9-7',
      ];
    case 'code':
      return [
        'M8 8l-5 4 5 4',
        'M16 8l5 4-5 4',
        'M13.5 5l-3 14',
      ];
    case 'git':
      return [
        'M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
        'M18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
        'M6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
        'M6 8v8',
        'M18 10c0 4-6 3-12 6',
      ];
    case 'cpu':
      return [
        'M7 7h10v10H7z',
        'M9 2v5M15 2v5M9 17v5M15 17v5M2 9h5M2 15h5M17 9h5M17 15h5',
      ];
    case 'globe':
      return [
        'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
        'M2 12h20',
        'M12 2a14 14 0 0 1 0 20 14 14 0 0 1 0-20z',
      ];
    case 'check':
      return [
        'M5 13l4 4L19 7',
      ];
    case 'warn':
      return [
        'M12 3L2 20h20L12 3z',
        'M12 9v5',
        'M12 17h.01',
      ];
    case 'error':
      return [
        'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
        'M9 9l6 6M15 9l-6 6',
      ];
    case 'clock':
      return [
        'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
        'M12 6v6l4 2',
      ];
    case 'bolt':
      return [
        'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
      ];
    case 'chart':
      return [
        'M4 19h16',
        'M6 15l4-4 4 2 5-6',
      ];
    case 'layers':
      return [
        'M12 3l9 4.5-9 4.5-9-4.5L12 3z',
        'M3 12l9 4.5 9-4.5',
        'M3 16.5L12 21l9-4.5',
      ];
    case 'doc':
      return [
        'M6 3h8l4 4v14H6z',
        'M14 3v4h4',
        'M9 12h6M9 16h4',
      ];
    case 'table':
      return [
        'M3 5h18v14H3z',
        'M3 10h18M9 5v14',
      ];
    case 'queue':
      return [
        'M3 6h18v12H3z',
        'M8 6v12M13 6v12',
      ];
    case 'webhook':
      return [
        'M12 4a3 3 0 1 0 0 6',
        'M6 16a3 3 0 1 0 3 3',
        'M18 16a3 3 0 1 0-3 3',
        'M12 10l-3 5M12 10l5 4',
      ];
    case 'card':
      return [
        'M3 6h18v12H3z',
        'M3 10h18M7 15h4',
      ];
    case 'container':
      return [
        'M12 2l9 5v10l-9 5-9-5V7l9-5z',
        'M12 22V12M21 7l-9 5-9-5',
      ];
    case 'activity':
      return [
        'M3 12h4l3-7 4 14 3-7h4',
      ];
    case 'split':
      return [
        'M4 12h6l6-6M10 12l6 6',
        'M16 4h3v3M16 20h3v-3',
      ];
    case 'merge':
      return [
        'M4 6l6 6h10M4 18l6-6',
        'M17 9l3 3-3 3',
      ];
    case 'upload':
      return [
        'M4 17v2h16v-2',
        'M12 15V4',
        'M7 9l5-5 5 5',
      ];
    case 'edit':
      return [
        'M4 20h4l10.5-10.5a2 2 0 0 0-4-4L4 16v4z',
        'M13.5 6.5l4 4',
      ];
    case 'star':
      return [
        'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z',
      ];
    case 'plug':
      return [
        'M9 7v4M15 7v4',
        'M7 11h10v2a5 5 0 0 1-10 0v-2z',
        'M12 18v4',
      ];
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderSmartPrimitivesToCanvas(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
  result: ShapeRendererResult,
  theme: ThemeMode,
): void {
  const ox = el.x;
  const oy = el.y;
  const baseStroke =
    theme === 'dark' && el.strokeColor.toLowerCase() === '#1e1e1e'
      ? '#e2e8f0'
      : el.strokeColor || '#1e293b';
  const baseFill = el.backgroundColor || 'transparent';
  const baseFillStyle: FillStyle = el.fillStyle || 'solid';
  const baseWidth = Math.max(0.75, el.strokeWidth || 1.75);
  const baseRough = Math.max(0, el.roughness ?? 0.35);
  const baseFont: FontFamily = el.fontFamily || 'helvetica';
  const baseAlpha = Math.max(0.05, Math.min(1, (el.opacity ?? 100) / 100));

  result.primitives.forEach((prim, idx) => {
    const seed = (el.seed || 1) + idx * 97;
    ctx.save();

    if (prim.type === 'rect') {
      const x = ox + prim.x;
      const y = oy + prim.y;
      const w = Math.max(1, prim.w);
      const h = Math.max(1, prim.h);
      const strokeCol = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
      const fillCol = prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill;
      const fillSty = prim.fillStyle ?? (prim.fill ? 'solid' : baseFillStyle);
      const sw = prim.strokeWidth ?? baseWidth;
      const stStyle: StrokeStyle = prim.strokeStyle ?? el.strokeStyle ?? 'solid';
      const rx = prim.rx ?? (el.roundness ? Math.min(12, w * 0.14, h * 0.18) : 0);

      if (typeof prim.opacity === 'number') {
        ctx.globalAlpha = baseAlpha * prim.opacity;
      }

      const pts: Point[] = [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];

      if (rx > 1) {
        ctx.save();
        drawRoundedRectPath(ctx, x, y, w, h, rx);
        ctx.clip();
        fillPolygonPattern(ctx, pts, fillCol, fillSty, sw, seed, baseRough);
        ctx.restore();
        if (strokeCol !== 'transparent') {
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = sw;
          applyStrokeDash(ctx, stStyle, sw);
          sketchRoundedRect(ctx, x, y, w, h, rx, seed, baseRough * 0.7);
        }
      } else {
        fillPolygonPattern(ctx, pts, fillCol, fillSty, sw, seed, baseRough);
        if (strokeCol !== 'transparent') {
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = sw;
          applyStrokeDash(ctx, stStyle, sw);
          for (let i = 0; i < 4; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % 4];
            sketchLine(ctx, a.x, a.y, b.x, b.y, seed + i * 19, baseRough * 0.7);
          }
        }
      }
    } else if (prim.type === 'ellipse') {
      const x = ox + prim.x;
      const y = oy + prim.y;
      const w = Math.max(2, prim.w);
      const h = Math.max(2, prim.h);
      const strokeCol = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
      const fillCol = prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill;
      const fillSty = prim.fillStyle ?? (prim.fill ? 'solid' : baseFillStyle);
      const sw = prim.strokeWidth ?? baseWidth;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = sw;
      applyStrokeDash(ctx, prim.strokeStyle ?? el.strokeStyle ?? 'solid', sw);
      drawRoughEllipse(ctx, x, y, w, h, fillCol, fillSty, sw, seed, baseRough * 0.7);
    } else if (prim.type === 'diamond') {
      const x = ox + prim.x;
      const y = oy + prim.y;
      const w = Math.max(4, prim.w);
      const h = Math.max(4, prim.h);
      const verts = getDiamondVertices(x, y, w, h);
      const strokeCol = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
      const fillCol = prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill;
      const fillSty = prim.fillStyle ?? (prim.fill ? 'solid' : baseFillStyle);
      const sw = prim.strokeWidth ?? baseWidth;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = sw;
      applyStrokeDash(ctx, el.strokeStyle ?? 'solid', sw);
      drawRoughPolygon(ctx, verts, fillCol, fillSty, sw, seed, baseRough * 0.7);
    } else if (prim.type === 'polygon') {
      const pts = prim.points.map(([px, py]) => ({ x: ox + px, y: oy + py }));
      const strokeCol = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
      const fillCol = prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill;
      const fillSty = prim.fillStyle ?? (prim.fill ? 'solid' : baseFillStyle);
      const sw = prim.strokeWidth ?? baseWidth;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = sw;
      applyStrokeDash(ctx, prim.strokeStyle ?? el.strokeStyle ?? 'solid', sw);
      drawRoughPolygon(ctx, pts, fillCol, fillSty, sw, seed, baseRough * 0.7);
    } else if (prim.type === 'line') {
      const pts = prim.points.map(([px, py]) => ({ x: ox + px, y: oy + py }));
      const strokeCol = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
      const sw = prim.strokeWidth ?? Math.max(1.2, baseWidth * 0.85);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = sw;
      applyStrokeDash(ctx, prim.strokeStyle ?? 'solid', sw);
      for (let i = 0; i < pts.length - 1; i++) {
        sketchLine(ctx, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, seed + i * 17, baseRough * 0.5);
      }
      ctx.setLineDash([]);
      if (prim.arrowEnd && pts.length >= 2) {
        const head = computeArrowhead(pts[pts.length - 1], pts[pts.length - 2], 'arrow', 9);
        if (head) {
          ctx.beginPath();
          ctx.moveTo(head.points[0].x, head.points[0].y);
          ctx.lineTo(head.points[1].x, head.points[1].y);
          ctx.lineTo(head.points[2].x, head.points[2].y);
          ctx.stroke();
        }
      }
      if (prim.arrowStart && pts.length >= 2) {
        const head = computeArrowhead(pts[0], pts[1], 'arrow', 9);
        if (head) {
          ctx.beginPath();
          ctx.moveTo(head.points[0].x, head.points[0].y);
          ctx.lineTo(head.points[1].x, head.points[1].y);
          ctx.lineTo(head.points[2].x, head.points[2].y);
          ctx.stroke();
        }
      }
    } else if (prim.type === 'path') {
      ctx.translate(ox, oy);
      const p2d = new Path2D(prim.d);
      if (prim.fill && prim.fill !== 'none' && prim.fill !== 'transparent') {
        ctx.fillStyle = prim.fill;
        ctx.fill(p2d);
      }
      if (prim.stroke !== 'transparent') {
        ctx.strokeStyle = prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke;
        ctx.lineWidth = prim.strokeWidth ?? baseWidth;
        applyStrokeDash(ctx, prim.strokeStyle ?? 'solid', ctx.lineWidth);
        ctx.stroke(p2d);
      }
    } else if (prim.type === 'badge') {
      const x = ox + prim.x;
      const y = oy + prim.y;
      drawRoundedRectPath(ctx, x, y, prim.w, prim.h, 6);
      ctx.fillStyle = prim.bg;
      ctx.fill();
      if (prim.border) {
        ctx.strokeStyle = prim.border;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      const fs = prim.fontSize ?? 10;
      ctx.fillStyle = prim.fg;
      ctx.font = `700 ${fs}px ${resolveFontCss('helvetica')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prim.text, x + prim.w / 2, y + prim.h / 2 + 0.5, prim.w - 8);
    } else if (prim.type === 'icon') {
      const iconPaths = getIconSvgPaths(prim.name);
      const scale = prim.size / 24;
      ctx.translate(ox + prim.x, oy + prim.y);
      ctx.scale(scale, scale);
      ctx.strokeStyle = prim.color || baseStroke;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const d of iconPaths) {
        ctx.stroke(new Path2D(d));
      }
    } else if (prim.type === 'text') {
      const fs = prim.fontSize ?? el.fontSize ?? 13;
      const ff = prim.fontFamily ?? baseFont;
      const effFs = ff === 'virgil' ? fs * 1.12 : fs;
      const fgColor =
        prim.color ??
        (theme === 'dark' &&
        (baseFill === 'transparent' || baseFillStyle === 'none') &&
        baseStroke === '#e2e8f0'
          ? '#f1f5f9'
          : '#0f172a');
      ctx.fillStyle = fgColor;
      ctx.font = `${prim.bold ? 700 : 600} ${effFs}px ${resolveFontCss(ff)}`;
      ctx.textAlign = prim.align ?? 'left';
      ctx.textBaseline = 'top';
      const maxW = prim.w && prim.w > 24 ? prim.w : 1000;
      const lines =
        prim.w && prim.w > 24
          ? wrapParagraphs(ctx, prim.text, maxW)
          : prim.text.split('\n');
      const lineH = effFs * 1.28;
      const maxH = typeof prim.maxHeight === 'number' ? prim.maxHeight : Math.max(lineH, el.height - prim.y - 6);
      const allowedByHeight = Math.max(1, Math.floor((maxH + 2) / lineH));
      const maxLines =
        typeof prim.maxLines === 'number'
          ? Math.max(1, Math.min(prim.maxLines, allowedByHeight))
          : allowedByHeight;
      const visibleLines = lines.slice(0, maxLines);
      if (lines.length > maxLines && visibleLines.length > 0) {
        const lastIdx = visibleLines.length - 1;
        visibleLines[lastIdx] = `${visibleLines[lastIdx].replace(/[.,;:\s]+$/, '').slice(0, 42)}…`;
      }
      visibleLines.forEach((line, li) => {
        ctx.fillText(line, ox + prim.x, oy + prim.y + li * lineH, maxW);
      });
    }

    ctx.restore();
  });
}

export function renderSmartPrimitivesToSvgParts(
  el: BaseElement,
  result: ShapeRendererResult,
  theme: ThemeMode,
): string[] {
  const ox = el.x;
  const oy = el.y;
  const baseStroke =
    theme === 'dark' && el.strokeColor.toLowerCase() === '#1e1e1e'
      ? '#e2e8f0'
      : el.strokeColor || '#1e293b';
  const baseFill = el.backgroundColor || 'transparent';
  const baseWidth = Math.max(0.75, el.strokeWidth || 1.75);
  const parts: string[] = [];

  for (const prim of result.primitives) {
    if (prim.type === 'rect') {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const fill = escapeSvgText(
        prim.fill === 'inherit' || prim.fill === undefined
          ? el.fillStyle === 'none'
            ? 'none'
            : baseFill
          : prim.fill,
      );
      const rx = prim.rx ?? (el.roundness ? Math.min(12, prim.w * 0.14, prim.h * 0.18) : 0);
      const dash = prim.strokeStyle === 'dashed' ? ' stroke-dasharray="6 4"' : '';
      const op = typeof prim.opacity === 'number' ? ` opacity="${prim.opacity}"` : '';
      parts.push(
        `<rect x="${ox + prim.x}" y="${oy + prim.y}" width="${Math.max(1, prim.w)}" height="${Math.max(1, prim.h)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}"${dash}${op} />`,
      );
    } else if (prim.type === 'ellipse') {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const fill = escapeSvgText(prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill);
      parts.push(
        `<ellipse cx="${ox + prim.x + prim.w / 2}" cy="${oy + prim.y + prim.h / 2}" rx="${Math.max(1, prim.w / 2)}" ry="${Math.max(1, prim.h / 2)}" fill="${fill}" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}" />`,
      );
    } else if (prim.type === 'diamond') {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const fill = escapeSvgText(prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill);
      const pts = getDiamondVertices(ox + prim.x, oy + prim.y, prim.w, prim.h)
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      parts.push(
        `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}" />`,
      );
    } else if (prim.type === 'polygon') {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const fill = escapeSvgText(prim.fill === 'inherit' || prim.fill === undefined ? baseFill : prim.fill);
      const pts = prim.points.map(([px, py]) => `${ox + px},${oy + py}`).join(' ');
      parts.push(
        `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}" />`,
      );
    } else if (prim.type === 'line' && prim.points.length >= 2) {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const d = prim.points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${ox + px} ${oy + py}`).join(' ');
      const dash = prim.strokeStyle === 'dashed' ? ' stroke-dasharray="5 4"' : '';
      parts.push(
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}" stroke-linecap="round"${dash} />`,
      );
    } else if (prim.type === 'path') {
      const stroke = escapeSvgText(prim.stroke === 'inherit' || !prim.stroke ? baseStroke : prim.stroke);
      const fill = escapeSvgText(prim.fill || 'none');
      parts.push(
        `<g transform="translate(${ox} ${oy})"><path d="${escapeSvgText(prim.d)}" fill="${fill}" stroke="${stroke}" stroke-width="${prim.strokeWidth ?? baseWidth}" /></g>`,
      );
    } else if (prim.type === 'badge') {
      const fs = prim.fontSize ?? 10;
      parts.push(
        `<rect x="${ox + prim.x}" y="${oy + prim.y}" width="${prim.w}" height="${prim.h}" rx="5" fill="${escapeSvgText(prim.bg)}" stroke="${escapeSvgText(prim.border || prim.bg)}" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${ox + prim.x + prim.w / 2}" y="${oy + prim.y + prim.h / 2 + fs * 0.35}" fill="${escapeSvgText(prim.fg)}" text-anchor="middle" font-size="${fs}" font-weight="700" font-family="Inter, sans-serif">${escapeSvgText(prim.text)}</text>`,
      );
    } else if (prim.type === 'icon') {
      const scale = prim.size / 24;
      const stroke = escapeSvgText(prim.color || baseStroke);
      const paths = (getIconSvgPaths(prim.name) ?? getIconSvgPaths('cpu'))
        .map((d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`)
        .join('');
      parts.push(`<g transform="translate(${ox + prim.x} ${oy + prim.y}) scale(${scale})">${paths}</g>`);
    } else if (prim.type === 'text') {
      const fs = prim.fontSize ?? 13;
      const anchor = prim.align === 'center' ? 'middle' : prim.align === 'right' ? 'end' : 'start';
      const fg = escapeSvgText(prim.color || '#0f172a');
      const lineH = fs * 1.25;
      const rawLines = prim.text.split('\n');
      const maxH = typeof prim.maxHeight === 'number' ? prim.maxHeight : Math.max(lineH, el.height - prim.y - 6);
      const allowedByHeight = Math.max(1, Math.floor((maxH + 2) / lineH));
      const maxLines =
        typeof prim.maxLines === 'number'
          ? Math.max(1, Math.min(prim.maxLines, allowedByHeight))
          : allowedByHeight;
      rawLines.slice(0, maxLines).forEach((line, li) => {
        const clipped =
          li === maxLines - 1 && rawLines.length > maxLines
            ? `${line.replace(/[.,;:\s]+$/, '').slice(0, 42)}…`
            : line;
        parts.push(
          `<text x="${ox + prim.x}" y="${oy + prim.y + fs + li * lineH}" fill="${fg}" text-anchor="${anchor}" font-size="${fs}" font-weight="${prim.bold ? '700' : '600'}" font-family="Inter, sans-serif">${escapeSvgText(clipped)}</text>`,
        );
      });
    }
  }

  return parts;
}
