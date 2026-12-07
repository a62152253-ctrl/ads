import { computeArrowhead } from '../connectors/Arrowheads';
import { parseRichNoteVisual } from '../ai/richNotesEngine';
import {
  computeOptimalEdgeLabelPosition,
  routeElbowPoints,
} from '../connectors/ElbowRouting';
import type { BaseElement, BinaryFileData, BoundingBox, ThemeMode } from '../core/types';
import { getElementUnrotatedBounds, getGroupBounds, normalizeRect } from '../geometry/Bounds';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import {
  getArcVertices,
  getCalloutVertices,
  getCustomShapeVertices,
  getDiamondVertices,
  getPolygonVertices,
  getStarVertices,
  getTriangleVertices,
} from '../geometry/ShapeGeometry';
import { renderSingleElement } from '../rendering/CanvasRenderer';
import {
  escapeHtml,
  getFrontendCodePayload,
  isFrontendCodeEnabled,
  sanitizeFrontendCss,
  sanitizeFrontendHtml,
} from '../smart/codeBridge';
import { evaluateSmartBlock } from '../smart/coreRegistry';
import { WIDGET_SANDBOX_CSP } from '../smart/sanitizer';
import { renderSmartPrimitivesToSvgParts } from '../smart/renderPrimitives';
import { exportToExcalidrawJson } from './ExcalidrawAdapter';

export interface ImageExportOptions {
  area: 'entire' | 'selection';
  scale: 1 | 2 | 3;
  includeBackground: boolean;
  embedSceneData: boolean;
  theme: ThemeMode;
}

const PNG_TEXT_KEYWORD = 'excalicanvas';

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function injectPngTextChunk(pngBytes: Uint8Array, textData: string): Uint8Array {
  // Insert tEXt chunk right before IEND (last 12 bytes of a standard PNG)
  if (pngBytes.length < 24) return pngBytes;
  const keywordBytes = new TextEncoder().encode(PNG_TEXT_KEYWORD);
  const valueBytes = new TextEncoder().encode(textData);
  const dataLen = keywordBytes.length + 1 + valueBytes.length;

  const chunk = new Uint8Array(12 + dataLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, dataLen, false);
  chunk.set([0x74, 0x45, 0x58, 0x74], 4); // "tEXt"
  chunk.set(keywordBytes, 8);
  chunk[8 + keywordBytes.length] = 0;
  chunk.set(valueBytes, 9 + keywordBytes.length);

  const crc = crc32(chunk.subarray(4, 8 + dataLen));
  view.setUint32(8 + dataLen, crc, false);

  const insertPos = pngBytes.length - 12;
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + chunk.length);
  return out;
}

export function extractEmbeddedSceneFromPng(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 24) return null;
  const view = new DataView(buffer);
  let pos = 8; // skip PNG signature

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7],
    );

    if (pos + 12 + length > bytes.length) break;

    if (type === 'tEXt') {
      const payload = bytes.subarray(pos + 8, pos + 8 + length);
      const sep = payload.indexOf(0);
      if (sep !== -1) {
        const key = new TextDecoder().decode(payload.subarray(0, sep));
        if (key === PNG_TEXT_KEYWORD) {
          return new TextDecoder().decode(payload.subarray(sep + 1));
        }
      }
    }

    if (type === 'IEND') break;
    pos += 12 + length;
  }

  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeImageDataUrl(url: string): string | null {
  const trimmed = url.trim();
  return /^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(trimmed)
    ? trimmed
    : null;
}

export function exportSceneToSvgString(
  elements: BaseElement[],
  selectedIds: string[],
  files: Record<string, BinaryFileData>,
  options: ImageExportOptions,
): string {
  const target =
    options.area === 'selection' && selectedIds.length > 0
      ? elements.filter((e) => selectedIds.includes(e.id) && !e.isDeleted)
      : elements.filter((e) => !e.isDeleted);

  const bounds = getGroupBounds(target);
  const pad = 28;
  const x0 = bounds ? bounds.x - pad : 0;
  const y0 = bounds ? bounds.y - pad : 0;
  const w = bounds ? Math.max(120, bounds.width + pad * 2) : 800;
  const h = bounds ? Math.max(120, bounds.height + pad * 2) : 500;
  const bgColor = options.theme === 'dark' ? '#121212' : '#ffffff';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w * options.scale}" height="${h * options.scale}">`,
  ];

  if (options.embedSceneData) {
    const encoded = escapeXml(
      exportToExcalidrawJson({
        elements: target,
        files,
        appState: { theme: options.theme },
      }),
    );
    parts.push(`<metadata id="excalicanvas-scene">${encoded}</metadata>`);
  }

  if (options.includeBackground) {
    parts.push(`<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${bgColor}" />`);
  }

  const defs: string[] = [];
  const resolveFillAttr = (el: BaseElement): string => {
    if (el.fillStyle === 'none' || !el.backgroundColor || el.backgroundColor === 'transparent') {
      return 'none';
    }
    const bgEsc = escapeXml(el.backgroundColor);
    if (el.fillStyle === 'solid') return bgEsc;
    const patId = escapeXml(`pat_${el.id}_${el.fillStyle}`);
    if (el.fillStyle === 'cross-hatch') {
      defs.push(
        `<pattern id="${patId}" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 0 10 L 10 0 M 0 0 L 10 10" stroke="${bgEsc}" stroke-width="1.5" /></pattern>`,
      );
    } else {
      defs.push(
        `<pattern id="${patId}" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M 0 8 L 8 0" stroke="${bgEsc}" stroke-width="1.5" /></pattern>`,
      );
    }
    return `url(#${patId})`;
  };

  const bodyParts: string[] = [];

  for (const el of target) {
    const alpha = (el.type === 'marker' ? (el.opacity / 100) * 0.42 : el.opacity / 100).toFixed(2);
    const fill = resolveFillAttr(el);
    const strokeEsc = escapeXml(el.strokeColor || '#1e1e1e');
    const bgEsc = escapeXml(el.backgroundColor || 'transparent');
    const dash =
      el.strokeStyle === 'dashed'
        ? ' stroke-dasharray="10 7"'
        : el.strokeStyle === 'dotted'
          ? ' stroke-dasharray="2 5"'
          : '';
    const common = `stroke="${strokeEsc}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${alpha}"${dash}`;

    const elParts: string[] = [];

    const htmlPayload = getFrontendCodePayload(el);
    const smartEval = evaluateSmartBlock(el);
    if (htmlPayload?.enabled) {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const safeCss = sanitizeFrontendCss(htmlPayload.css);
      const safeHtml = sanitizeFrontendHtml(htmlPayload.html);
      elParts.push(
        `<foreignObject x="${r.x}" y="${r.y}" width="${Math.max(20, r.width)}" height="${Math.max(20, r.height)}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;overflow:hidden;"><style>${safeCss}</style>${safeHtml}</div></foreignObject>`,
      );
    } else if (smartEval) {
      elParts.push(
        ...renderSmartPrimitivesToSvgParts(el, smartEval.result, options.theme),
      );
    } else if (el.type === 'rectangle') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const rx = el.roundness ? Math.min(18, r.width * 0.22, r.height * 0.22) : 0;
      elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${rx}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'ellipse') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      elParts.push(`<ellipse cx="${r.x + r.width / 2}" cy="${r.y + r.height / 2}" rx="${r.width / 2}" ry="${r.height / 2}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'diamond') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const pts = getDiamondVertices(r.x, r.y, r.width, r.height)
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'triangle') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const pts = getTriangleVertices(r.x, r.y, r.width, r.height)
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height * 0.62}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'polygon') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const pts = getPolygonVertices(r.x, r.y, r.width, r.height, el.polygonSides ?? 6)
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'star') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const pts = getStarVertices(
        r.x,
        r.y,
        r.width,
        r.height,
        el.polygonSides ?? 5,
        el.starInnerRatio ?? 0.45,
      )
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'arc') {
      const verts = getArcVertices(el, 28);
      if (el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
        const pts = verts.map((p) => `${p.x},${p.y}`).join(' ');
        elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      } else if (verts.length > 1) {
        const d = verts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        elParts.push(`<path d="${d}" fill="none" ${common} />`);
      }
    } else if (el.type === 'callout') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const pts = getCalloutVertices(el).polygon.map((p) => `${p.x},${p.y}`).join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
      if (el.text) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="${strokeEsc}" text-anchor="middle" font-size="${el.fontSize ?? 18}">${escapeXml(el.text)}</text>`);
      }
    } else if (el.type === 'step') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const bg = el.backgroundColor === 'transparent' ? '#6965db' : bgEsc;
      elParts.push(`<ellipse cx="${r.x + r.width / 2}" cy="${r.y + r.height / 2}" rx="${r.width / 2}" ry="${r.height / 2}" fill="${bg}" stroke="#ffffff" stroke-width="2" opacity="${alpha}" />`);
      elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 6}" fill="${el.strokeColor ? strokeEsc : '#ffffff'}" text-anchor="middle" font-weight="700" font-size="${el.fontSize ?? 18}">${escapeXml(el.text || '1')}</text>`);
    } else if (el.type === 'tape') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const bg = el.backgroundColor === 'transparent' ? '#ffd43b' : bgEsc;
      const op = el.revealed ? '0.25' : alpha;
      elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="4" fill="${bg}" stroke="${strokeEsc}" opacity="${op}" />`);
      if (!el.revealed) {
        elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 4}" fill="#1e1e1e" text-anchor="middle" font-weight="700" font-size="11">${escapeXml(el.text || 'SPOILER')}</text>`);
      }
    } else if (el.type === 'redact') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const fillCol = el.redactMode === 'solid' ? '#0f172a' : '#94a3b8';
      elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="4" fill="${fillCol}" opacity="0.92" />`);
    } else if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
      const nodes = el.bezierNodes;
      const segs = el.closed ? nodes.length : nodes.length - 1;
      const cmds = [`M ${el.x + nodes[0].x} ${el.y + nodes[0].y}`];
      for (let i = 0; i < segs; i++) {
        const a = nodes[i];
        const b = nodes[(i + 1) % nodes.length];
        cmds.push(
          `C ${el.x + a.x + a.outX} ${el.y + a.y + a.outY}, ${el.x + b.x + b.inX} ${el.y + b.y + b.inY}, ${el.x + b.x} ${el.y + b.y}`,
        );
      }
      if (el.closed) cmds.push('Z');
      elParts.push(`<path d="${cmds.join(' ')}" fill="${el.closed ? fill : 'none'}" ${common} />`);
    } else if (el.type === 'spray' && el.points && el.points.length > 0) {
      for (const p of getAbsolutePoints(el)) {
        const rad = Math.max(0.8, el.strokeWidth * (p.pressure ?? 0.6));
        elParts.push(`<circle cx="${p.x}" cy="${p.y}" r="${rad}" fill="${strokeEsc}" opacity="${alpha}" />`);
      }
    } else if (el.type === 'custom') {
      const pts = getCustomShapeVertices(el)
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      elParts.push(`<polygon points="${pts}" fill="${fill}" ${common} />`);
    } else if ((el.type === 'line' || el.type === 'arrow') && el.points && el.points.length > 0) {
      let pts = getAbsolutePoints(el);
      if (el.elbowed && pts.length === 2) {
        pts = routeElbowPoints(pts[0], pts[1]);
      }
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      elParts.push(`<path d="${d}" fill="none" ${common} />`);
      if (pts.length >= 2) {
        const startHead = computeArrowhead(pts[0], pts[1], el.startArrowhead ?? 'none');
        const endHead = computeArrowhead(
          pts[pts.length - 1],
          pts[pts.length - 2],
          el.endArrowhead ?? (el.type === 'arrow' ? 'arrow' : 'none'),
        );
        for (const head of [startHead, endHead]) {
          if (!head) continue;
          if (head.type === 'dot' && head.radius) {
            elParts.push(`<circle cx="${head.points[0].x}" cy="${head.points[0].y}" r="${head.radius}" fill="${strokeEsc}" opacity="${alpha}" />`);
          } else if (head.type === 'bar') {
            elParts.push(`<line x1="${head.points[0].x}" y1="${head.points[0].y}" x2="${head.points[1].x}" y2="${head.points[1].y}" stroke="${strokeEsc}" stroke-width="${el.strokeWidth}" stroke-linecap="round" opacity="${alpha}" />`);
          } else if (head.type === 'triangle') {
            const hPts = head.points.map((p) => `${p.x},${p.y}`).join(' ');
            elParts.push(`<polygon points="${hPts}" fill="${strokeEsc}" opacity="${alpha}" />`);
          } else {
            elParts.push(`<path d="M ${head.points[0].x} ${head.points[0].y} L ${head.points[1].x} ${head.points[1].y} L ${head.points[2].x} ${head.points[2].y}" fill="none" stroke="${strokeEsc}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${alpha}" />`);
          }
        }
        if (el.text) {
          const storedAnchor = (
            el.customData as { labelAnchor?: { x?: number; y?: number } } | undefined
          )?.labelAnchor;
          const mid =
            storedAnchor &&
            typeof storedAnchor.x === 'number' &&
            typeof storedAnchor.y === 'number'
              ? { x: storedAnchor.x, y: storedAnchor.y }
              : computeOptimalEdgeLabelPosition(pts, 0, 0, []);
          const lw = Math.max(40, el.text.length * 6.8 + 14);
          elParts.push(
            `<rect x="${mid.x - lw / 2}" y="${mid.y - 11}" width="${lw}" height="22" rx="6" fill="white" fill-opacity="0.95" stroke="#cbd5e1" stroke-width="1" />`,
          );
          elParts.push(
            `<text x="${mid.x}" y="${mid.y + 4}" fill="${strokeEsc}" text-anchor="middle" font-size="11.5" font-weight="600" font-family="Inter, sans-serif">${escapeXml(el.text)}</text>`,
          );
        }
      }
    } else if (el.points && el.points.length > 0) {
      const d = getAbsolutePoints(el)
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
        .join(' ');
      elParts.push(`<path d="${d}" fill="none" ${common} />`);
    } else if (el.type === 'text' && el.text) {
      const fs = el.fontSize ?? 20;
      el.text.split('\n').forEach((line, idx) => {
        elParts.push(`<text x="${el.x}" y="${el.y + fs + idx * fs * 1.3}" fill="${strokeEsc}" font-size="${fs}" opacity="${alpha}">${escapeXml(line)}</text>`);
      });
    } else if (el.type === 'image') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const dataUrl = el.fileId && files[el.fileId] ? safeImageDataUrl(files[el.fileId].dataURL) : null;
      if (dataUrl) {
        elParts.push(`<image href="${escapeXml(dataUrl)}" x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" opacity="${alpha}" />`);
      } else {
        elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="6" fill="#e2e8f0" stroke="#94a3b8" stroke-dasharray="6 4" opacity="${alpha}" />`);
      }
    } else if (el.type === 'note') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      const bg = el.backgroundColor === 'transparent' ? '#fef08a' : bgEsc;
      const fold = Math.min(20, r.width * 0.16, r.height * 0.16);
      const meta = parseRichNoteVisual(el.text || 'Notatka', el.strokeColor, el.backgroundColor);
      const pathD = `M ${r.x + 8} ${r.y} L ${r.x + r.width - fold} ${r.y} L ${r.x + r.width} ${r.y + fold} L ${r.x + r.width} ${r.y + r.height - 8} Q ${r.x + r.width} ${r.y + r.height} ${r.x + r.width - 8} ${r.y + r.height} L ${r.x + 8} ${r.y + r.height} Q ${r.x} ${r.y + r.height} ${r.x} ${r.y + r.height - 8} L ${r.x} ${r.y + 8} Q ${r.x} ${r.y} ${r.x + 8} ${r.y} Z`;
      elParts.push(`<path d="${pathD}" fill="${bg}" stroke="rgba(15,23,42,0.22)" stroke-width="1.2" opacity="${alpha}" />`);
      elParts.push(`<rect x="${r.x + 6}" y="${r.y}" width="${Math.max(20, r.width - fold - 8)}" height="4" rx="2" fill="${escapeXml(meta.accent)}" opacity="${alpha}" />`);
      elParts.push(`<polygon points="${r.x + r.width - fold},${r.y} ${r.x + r.width - fold},${r.y + fold} ${r.x + r.width},${r.y + fold}" fill="rgba(15,23,42,0.12)" opacity="${alpha}" />`);
      let sy = r.y + 14;
      if (meta.hasStructuredHeader || meta.category !== 'note') {
        elParts.push(`<rect x="${r.x + 14}" y="${sy}" width="${Math.min(130, r.width - 42)}" height="17" rx="8.5" fill="${escapeXml(meta.pillBg)}" opacity="${alpha}" />`);
        elParts.push(`<text x="${r.x + 21}" y="${sy + 12}" fill="${escapeXml(meta.pillFg)}" font-size="10" font-weight="800">${escapeXml(meta.badgeLabel)}</text>`);
        sy += 23;
      }
      elParts.push(`<text x="${r.x + 14}" y="${sy + 14}" fill="${escapeXml(meta.inkColor)}" font-size="14" font-weight="700">${escapeXml(meta.title.slice(0, 44))}</text>`);
      sy += 24;
      meta.items.slice(0, 6).forEach((item) => {
        if (sy + 14 <= r.y + r.height - 12) {
          const prefix =
            item.kind === 'checkbox_done'
              ? '☑ '
              : item.kind === 'checkbox_open'
                ? '☐ '
                : item.kind === 'bullet'
                  ? '• '
                  : item.kind === 'numbered'
                    ? `${item.numLabel ?? '1.'} `
                    : '';
          elParts.push(`<text x="${r.x + 14}" y="${sy + 11}" fill="${escapeXml(meta.mutedInkColor)}" font-size="12">${escapeXml(prefix + item.text.slice(0, 48))}</text>`);
          sy += 17;
        }
      });
    } else if (el.type === 'frame') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="8" fill="none" stroke="${strokeEsc}" stroke-dasharray="8 6" opacity="${alpha}" />`);
      elParts.push(`<text x="${r.x + 8}" y="${r.y - 8}" fill="${strokeEsc}" font-size="12">${escapeXml(el.name || 'Frame')}</text>`);
    } else if (el.type === 'embeddable') {
      const r = normalizeRect(el.x, el.y, el.width, el.height);
      elParts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="10" fill="#f8fafc" stroke="#6366f1" stroke-width="1.5" opacity="${alpha}" />`);
      elParts.push(`<text x="${r.x + r.width / 2}" y="${r.y + r.height / 2 + 5}" fill="#6366f1" text-anchor="middle" font-size="13">${escapeXml('Embed: ' + (el.url || 'URL'))}</text>`);
    }

    if (elParts.length > 0) {
      if (el.angle) {
        const box = getElementUnrotatedBounds(el);
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const deg = ((el.angle * 180) / Math.PI).toFixed(2);
        bodyParts.push(`<g transform="rotate(${deg} ${cx} ${cy})">${elParts.join('')}</g>`);
      } else {
        bodyParts.push(...elParts);
      }
    }
  }

  if (defs.length > 0) {
    parts.push(`<defs>${defs.join('')}</defs>`);
  }
  parts.push(...bodyParts);
  parts.push('</svg>');
  return parts.join('\n');
}

export function extractEmbeddedSceneFromSvg(svgText: string): string | null {
  const match = svgText.match(
    /<metadata[^>]*id="excalicanvas-scene"[^>]*>([\s\S]*?)<\/metadata>/,
  );
  if (!match) return null;
  return match[1]
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

export async function exportSceneToPngBlob(
  elements: BaseElement[],
  selectedIds: string[],
  files: Record<string, BinaryFileData>,
  options: ImageExportOptions,
): Promise<Blob | null> {
  const target =
    options.area === 'selection' && selectedIds.length > 0
      ? elements.filter((e) => selectedIds.includes(e.id) && !e.isDeleted)
      : elements.filter((e) => !e.isDeleted);

  const bounds = getGroupBounds(target);
  const pad = 28;
  const x0 = bounds ? bounds.x - pad : 0;
  const y0 = bounds ? bounds.y - pad : 0;
  const w = bounds ? Math.max(120, bounds.width + pad * 2) : 800;
  const h = bounds ? Math.max(120, bounds.height + pad * 2) : 500;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * options.scale);
  canvas.height = Math.round(h * options.scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (options.includeBackground) {
    ctx.fillStyle = options.theme === 'dark' ? '#121212' : '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.scale(options.scale, options.scale);
  ctx.translate(-x0, -y0);

  for (const el of target) {
    renderSingleElement(ctx, el, files, options.theme);
  }

  const rawBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!rawBlob || !options.embedSceneData) {
    return rawBlob;
  }

  const bytes = new Uint8Array(await rawBlob.arrayBuffer());
  const sceneJson = exportToExcalidrawJson({
    elements: target,
    files,
    appState: { theme: options.theme },
  });
  const enriched = injectPngTextChunk(bytes, sceneJson);
  return new Blob([enriched.buffer as ArrayBuffer], { type: 'image/png' });
}

export async function exportRegionToPngBlob(
  elements: BaseElement[],
  files: Record<string, BinaryFileData>,
  box: BoundingBox,
  theme: ThemeMode,
  scale = 2,
): Promise<Blob | null> {
  const w = Math.max(16, Math.round(box.width));
  const h = Math.max(16, Math.round(box.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = theme === 'dark' ? '#121212' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.scale(scale, scale);
  ctx.translate(-box.x, -box.y);

  for (const el of elements) {
    if (!el.isDeleted) {
      renderSingleElement(ctx, el, files, theme);
    }
  }

  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/**
 * Exports all active elements into a clean structured Markdown outline (Frames, Smart Blocks, ERD schemas, Notes, Links).
 */
export function exportSceneToMarkdown(
  elements: BaseElement[],
  boardTitle = 'ExcaliCanvas Export',
): string {
  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const lines: string[] = [`# ${boardTitle}`, ''];

  const frames = active.filter((e) => e.type === 'frame');
  const frameIds = new Set(frames.map((f) => f.id));

  const formatItem = (el: BaseElement): string | null => {
    const smart = evaluateSmartBlock(el);
    if (smart) {
      const title = String(smart.instance.props.title ?? smart.manifest.title);
      const sub = smart.instance.props.subtitle ? ` — *${String(smart.instance.props.subtitle)}*` : '';
      const cols = smart.instance.props.columnsText
        ? `\n  - Schemat/pola: \`${String(smart.instance.props.columnsText).replace(/\n+/g, ', ')}\``
        : '';
      return `- **[${smart.manifest.id}] ${title}**${sub}${cols}`;
    }
    if (el.type === 'note') {
      const text = (el.text || 'Pusta notatka').replace(/\n+/g, ' — ');
      return `- 📝 **Notatka**: ${text}`;
    }
    if (el.type === 'arrow' || el.type === 'line' || el.type === 'frame' || el.type === 'bezier') {
      return null;
    }
    const label = (el.text || el.name || '').trim();
    return label ? `- **[${el.type}]** ${label.replace(/\n+/g, ' ')}` : null;
  };

  for (const frame of frames) {
    lines.push(`## Ramka: ${frame.name || frame.text || 'Sekcja'}`);
    const children = active.filter((e) => e.frameId === frame.id);
    if (children.length === 0) {
      lines.push('_Brak elementów w ramce._');
    } else {
      for (const ch of children) {
        const line = formatItem(ch);
        if (line) lines.push(line);
      }
    }
    lines.push('');
  }

  const loose = active.filter((e) => !e.frameId || !frameIds.has(e.frameId));
  const looseLines = loose.map(formatItem).filter((s): s is string => Boolean(s));
  if (looseLines.length > 0) {
    lines.push('## Elementy na tablicy');
    lines.push(...looseLines);
    lines.push('');
  }

  const byId = new Map(active.map((e) => [e.id, e]));
  const connectors = active.filter(
    (e) => (e.type === 'arrow' || e.type === 'line') && e.startBinding?.elementId && e.endBinding?.elementId,
  );
  if (connectors.length > 0) {
    lines.push('## Połączenia');
    for (const c of connectors) {
      const fromEl = byId.get(c.startBinding!.elementId);
      const toEl = byId.get(c.endBinding!.elementId);
      if (!fromEl || !toEl) continue;
      const fromLabel = fromEl.text || String(evaluateSmartBlock(fromEl)?.instance.props.title ?? '') || fromEl.type;
      const toLabel = toEl.text || String(evaluateSmartBlock(toEl)?.instance.props.title ?? '') || toEl.type;
      const edgeLbl = c.text ? ` —[${c.text}]→ ` : ' → ';
      lines.push(`- ${fromLabel}${edgeLbl}${toLabel}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Exports a standalone HTML file combining vector SVG board geometry with interactive CSS-scoped HTML overlays.
 */
export function exportSceneToInteractiveHtml(
  elements: BaseElement[],
  selectedIds: string[],
  files: Record<string, BinaryFileData>,
  options: ImageExportOptions,
  title = 'ExcaliCanvas Interactive Board',
): string {
  const nonHtmlElements = elements.filter((e) => !e.isDeleted && !e.layerHidden && !isFrontendCodeEnabled(e));
  const htmlWidgets = elements.filter((e) => !e.isDeleted && !e.layerHidden && isFrontendCodeEnabled(e));

  const targetAll =
    options.area === 'selection' && selectedIds.length > 0
      ? elements.filter((e) => selectedIds.includes(e.id) && !e.isDeleted && !e.layerHidden)
      : elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const bounds = getGroupBounds(targetAll);
  const pad = 28;
  const x0 = bounds ? bounds.x - pad : 0;
  const y0 = bounds ? bounds.y - pad : 0;
  const w = bounds ? Math.max(240, bounds.width + pad * 2) : 800;
  const h = bounds ? Math.max(180, bounds.height + pad * 2) : 500;

  const svgStr = exportSceneToSvgString(
    nonHtmlElements,
    selectedIds,
    files,
    { ...options, area: 'entire' },
  );

  const widgetDivs = htmlWidgets
    .map((el, idx) => {
      const payload = getFrontendCodePayload(el);
      if (!payload) return '';
      const cleanHtml = sanitizeFrontendHtml(payload.html);
      const cleanCss = sanitizeFrontendCss(payload.css);
      const scopeCls = `w_${idx}`;
      const scopedCss = cleanCss.replace(/\.root\b/g, `.${scopeCls} .root`);
      const left = Math.round(el.x - x0);
      const top = Math.round(el.y - y0);
      return `<style>${scopedCss}</style>
<div class="${scopeCls}" style="position:absolute;left:${left}px;top:${top}px;width:${Math.round(el.width)}px;height:${Math.round(el.height)}px;overflow:hidden;">${cleanHtml}</div>`;
    })
    .join('\n');

  const bg = options.theme === 'dark' ? '#121212' : '#f8fafc';
  return `<!doctype html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${WIDGET_SANDBOX_CSP}" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; padding: 24px; background: ${bg}; font-family: Inter, system-ui, sans-serif; display: flex; justify-content: center; }
    .board { position: relative; width: ${Math.round(w)}px; height: ${Math.round(h)}px; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 40px rgba(15, 23, 42, 0.14); }
    .board > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div class="board">
    ${svgStr}
    ${widgetDivs}
  </div>
</body>
</html>`;
}

/**
 * Generates individual SVG slices per Frame so multi-slide decks or architecture tiers can be previewed or exported separately.
 */
export function exportFramesIndividuallyToSvg(
  elements: BaseElement[],
  files: Record<string, BinaryFileData>,
  options: ImageExportOptions,
): Array<{ frameId: string; frameName: string; svg: string }> {
  const frames = elements.filter((e) => !e.isDeleted && !e.layerHidden && e.type === 'frame');
  if (frames.length === 0) return [];

  return frames.map((frame) => {
    const inside = elements.filter(
      (e) =>
        !e.isDeleted &&
        !e.layerHidden &&
        (e.id === frame.id || e.frameId === frame.id),
    );
    const svg = exportSceneToSvgString(inside, [frame.id], files, {
      ...options,
      area: 'selection',
    });
    return {
      frameId: frame.id,
      frameName: frame.name || frame.text || 'Frame',
      svg,
    };
  });
}
