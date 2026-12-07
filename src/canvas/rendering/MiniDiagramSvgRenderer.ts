import type { BaseElement, BoundingBox, ThemeMode } from '../core/types';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { evaluateSmartBlock } from '../smart/coreRegistry';
import {
  computeSceneRevisionDiff,
  type SceneRevisionDiffSummary,
} from '../collaboration/HistoryAndCommentEngine';
import { computeSceneTelemetry } from '../core/SceneMetricsAnalyzer';

export interface MiniSvgRenderOptions {
  width?: number;
  height?: number;
  theme?: ThemeMode;
  padding?: number;
  highlightIds?: string[];
  badgeIds?: Record<string, { label: string; color: string }>;
  showGrid?: boolean;
  showFrameLabels?: boolean;
  showConnectorArrows?: boolean;
  titleHeader?: string;
}

export interface DiffHighlightSvgReport {
  svg: string;
  diff: SceneRevisionDiffSummary;
  changedElementCount: number;
  bounds: BoundingBox | null;
}

export interface SpatialHeatmapGrid {
  cols: number;
  rows: number;
  bounds: BoundingBox;
  cells: Array<{
    col: number;
    row: number;
    x: number;
    y: number;
    width: number;
    height: number;
    occupancyCount: number;
    heatRatio: number;
    hasOverlap: boolean;
  }>;
  maxOccupancy: number;
  hotspotCells: number;
  sparseWhitespaceRatio: number;
  svgOverlay: string;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pickMiniFillColor(el: BaseElement, isDark: boolean): string {
  const smart = evaluateSmartBlock(el);
  if (smart) {
    const bg = smart.instance.style.backgroundColor;
    if (bg && bg !== 'transparent') return bg;
    return isDark ? '#25263a' : '#eef2ff';
  }
  if (el.backgroundColor && el.backgroundColor !== 'transparent') {
    return el.backgroundColor;
  }
  if (el.type === 'note') return '#fef08a';
  if (el.type === 'frame') return isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.05)';
  return isDark ? '#1e202b' : '#ffffff';
}

function pickMiniStrokeColor(el: BaseElement, isDark: boolean): string {
  if (el.strokeColor && el.strokeColor !== 'transparent') {
    return el.strokeColor;
  }
  if (el.type === 'frame') return '#6366f1';
  return isDark ? '#94a3b8' : '#334155';
}

function computeEndpointWorldPos(el: BaseElement, pointIndex: number): { x: number; y: number } {
  const pts = el.points && el.points.length > 0 ? el.points : [{ x: 0, y: 0 }, { x: el.width, y: el.height }];
  const pt = pts[Math.min(pointIndex, pts.length - 1)] ?? { x: 0, y: 0 };
  return { x: el.x + pt.x, y: el.y + pt.y };
}

/**
 * Pure deterministic miniature SVG renderer for thumbnails, cards, revision comparisons,
 * inspector previews, and offscreen structural summaries without requiring browser DOM.
 */
export function renderSceneToMiniatureSvg(
  elements: BaseElement[],
  options: MiniSvgRenderOptions = {},
): string {
  const width = options.width ?? 420;
  const height = options.height ?? 240;
  const theme = options.theme ?? 'light';
  const isDark = theme === 'dark';
  const padding = options.padding ?? 18;
  const topHeaderOffset = options.titleHeader ? 26 : 0;

  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const bg = isDark ? '#0f172a' : '#f8fafc';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(100, 116, 139, 0.09)';

  if (active.length === 0) {
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<rect width="${width}" height="${height}" rx="12" fill="${bg}" />`,
      options.titleHeader
        ? `<text x="16" y="20" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${isDark ? '#e2e8f0' : '#1e293b'}">${escapeXml(options.titleHeader)}</text>`
        : '',
      `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="${isDark ? '#64748b' : '#94a3b8'}">Pusta scena</text>`,
      `</svg>`,
    ].join('');
  }

  const sceneBox = getGroupBounds(active) ?? { x: 0, y: 0, width: 400, height: 240 };
  const availW = Math.max(40, width - padding * 2);
  const availH = Math.max(40, height - padding * 2 - topHeaderOffset);
  const spanW = Math.max(120, sceneBox.width);
  const spanH = Math.max(120, sceneBox.height);
  const scale = Math.min(availW / spanW, availH / spanH);

  const offsetX = padding + (availW - sceneBox.width * scale) / 2 - sceneBox.x * scale;
  const offsetY =
    padding + topHeaderOffset + (availH - sceneBox.height * scale) / 2 - sceneBox.y * scale;

  const tx = (wx: number) => offsetX + wx * scale;
  const ty = (wy: number) => offsetY + wy * scale;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs>`,
    `<marker id="mini-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">`,
    `<path d="M0,0 L6,3 L0,6 Z" fill="${isDark ? '#818cf8' : '#4f46e5'}" />`,
    `</marker>`,
    `</defs>`,
    `<rect width="${width}" height="${height}" rx="12" fill="${bg}" />`,
  ];

  if (options.showGrid) {
    const step = 28;
    for (let gx = step; gx < width; gx += step) {
      parts.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${height}" stroke="${gridStroke}" stroke-width="1" />`);
    }
    for (let gy = step; gy < height; gy += step) {
      parts.push(`<line x1="0" y1="${gy}" x2="${width}" y2="${gy}" stroke="${gridStroke}" stroke-width="1" />`);
    }
  }

  if (options.titleHeader) {
    parts.push(
      `<rect x="0" y="0" width="${width}" height="24" fill="${isDark ? 'rgba(30,41,59,0.85)' : 'rgba(226,232,240,0.75)'}" />`,
      `<text x="12" y="16" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${isDark ? '#f1f5f9' : '#0f172a'}">${escapeXml(options.titleHeader)}</text>`,
    );
  }

  const highlightSet = new Set(options.highlightIds ?? []);

  // Pass 1: Frames
  const frames = active.filter((e) => e.type === 'frame');
  for (const fr of frames) {
    const b = getElementBounds(fr);
    const x = tx(b.x);
    const y = ty(b.y);
    const w = Math.max(8, b.width * scale);
    const h = Math.max(8, b.height * scale);
    const isHl = highlightSet.has(fr.id);
    parts.push(
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${pickMiniFillColor(fr, isDark)}" stroke="${isHl ? '#f59e0b' : pickMiniStrokeColor(fr, isDark)}" stroke-width="${isHl ? '2' : '1'}" stroke-dasharray="4 3" />`,
    );
    if (options.showFrameLabels !== false && (fr.name || fr.text)) {
      const lbl = (fr.name || fr.text || '').slice(0, 26);
      parts.push(
        `<text x="${(x + 5).toFixed(1)}" y="${(y + 11).toFixed(1)}" font-family="system-ui, sans-serif" font-size="8.5" font-weight="700" fill="${isDark ? '#c7d2fe' : '#4338ca'}">${escapeXml(lbl)}</text>`,
      );
    }
  }

  // Pass 2: Connectors
  const connectors = active.filter((e) => e.type === 'arrow' || e.type === 'line');
  for (const conn of connectors) {
    const pts =
      conn.points && conn.points.length >= 2
        ? conn.points.map((p) => ({ x: conn.x + p.x, y: conn.y + p.y }))
        : [computeEndpointWorldPos(conn, 0), computeEndpointWorldPos(conn, 1)];
    const dAttr = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`)
      .join(' ');
    const isHl = highlightSet.has(conn.id);
    const dash = conn.strokeStyle === 'dashed' ? ' stroke-dasharray="4 3"' : conn.strokeStyle === 'dotted' ? ' stroke-dasharray="1.5 2"' : '';
    const marker =
      conn.type === 'arrow' && options.showConnectorArrows !== false ? ' marker-end="url(#mini-arrow)"' : '';
    parts.push(
      `<path d="${dAttr}" fill="none" stroke="${isHl ? '#f59e0b' : pickMiniStrokeColor(conn, isDark)}" stroke-width="${isHl ? '2' : '1.3'}"${dash}${marker} />`,
    );
  }

  // Pass 3: Shapes & Smart Blocks
  const shapes = active.filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line');
  for (const el of shapes) {
    const b = getElementBounds(el);
    const x = tx(b.x);
    const y = ty(b.y);
    const w = Math.max(4, b.width * scale);
    const h = Math.max(4, b.height * scale);
    const fill = pickMiniFillColor(el, isDark);
    const stroke = highlightSet.has(el.id) ? '#f59e0b' : pickMiniStrokeColor(el, isDark);
    const sw = highlightSet.has(el.id) ? 2 : 1.1;

    if (el.type === 'ellipse') {
      parts.push(
        `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`,
      );
    } else if (el.type === 'diamond') {
      const cx = (x + w / 2).toFixed(1);
      const cy = (y + h / 2).toFixed(1);
      parts.push(
        `<polygon points="${cx},${y.toFixed(1)} ${(x + w).toFixed(1)},${cy} ${cx},${(y + h).toFixed(1)} ${x.toFixed(1)},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`,
      );
    } else if (el.type === 'text') {
      if (w > 12) {
        parts.push(
          `<line x1="${x.toFixed(1)}" y1="${(y + h / 2).toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + h / 2).toFixed(1)}" stroke="${stroke}" stroke-width="1.5" stroke-opacity="0.45" />`,
        );
      }
    } else {
      const rx = el.roundness ? Math.min(5, Math.min(w, h) * 0.22) : 1.5;
      parts.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`,
      );
    }

    const badge = options.badgeIds?.[el.id];
    if (badge) {
      parts.push(
        `<rect x="${(x + w - 16).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="18" height="10" rx="4" fill="${badge.color}" />`,
        `<text x="${(x + w - 7).toFixed(1)}" y="${(y + 2.5).toFixed(1)}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="6.5" font-weight="800" fill="#ffffff">${escapeXml(badge.label)}</text>`,
      );
    } else if (w >= 24 && h >= 12) {
      const smart = evaluateSmartBlock(el);
      const label = (
        smart ? String(smart.instance.props.title ?? smart.manifest.title) : el.text || el.name || ''
      )
        .split('\n')[0]
        .trim();
      if (label) {
        const fontSize = Math.max(5.5, Math.min(9.5, h * 0.34));
        const maxChars = Math.max(4, Math.floor(w / (fontSize * 0.58)));
        const clipped = label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label;
        parts.push(
          `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + fontSize * 0.32).toFixed(1)}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${fontSize.toFixed(1)}" font-weight="600" fill="${isDark ? '#f1f5f9' : '#0f172a'}">${escapeXml(clipped)}</text>`,
        );
      }
    }
  }

  parts.push(`</svg>`);
  return parts.join('');
}

/**
 * Generates an interactive visual Diff Highlights miniature SVG comparing two scene states
 * (added nodes in emerald, modified in amber, deleted ghosts in rose).
 */
export function renderSceneDiffComparisonSvg(
  before: BaseElement[],
  after: BaseElement[],
  options: { width?: number; height?: number; theme?: ThemeMode } = {},
): DiffHighlightSvgReport {
  const diff = computeSceneRevisionDiff(before, after);
  const badgeIds: Record<string, { label: string; color: string }> = {};
  for (const id of diff.addedIds) {
    badgeIds[id] = { label: '+NEW', color: '#10b981' };
  }
  for (const id of diff.modifiedIds) {
    badgeIds[id] = { label: '~MOD', color: '#f59e0b' };
  }

  const afterActive = after.filter((e) => !e.isDeleted);
  const removedGhosts = before
    .filter((e) => diff.removedIds.includes(e.id))
    .map((e) => ({
      ...e,
      strokeColor: '#ef4444',
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      strokeStyle: 'dashed' as const,
    }));
  for (const g of removedGhosts) {
    badgeIds[g.id] = { label: '-DEL', color: '#ef4444' };
  }

  const combined = [...afterActive, ...removedGhosts];
  const highlightIds = [...diff.addedIds, ...diff.modifiedIds, ...diff.removedIds];
  const svg = renderSceneToMiniatureSvg(combined, {
    width: options.width ?? 460,
    height: options.height ?? 250,
    theme: options.theme ?? 'dark',
    highlightIds,
    badgeIds,
    showGrid: true,
    titleHeader: `Diff: +${diff.addedIds.length} / ~${diff.modifiedIds.length} / -${diff.removedIds.length}`,
  });

  return {
    svg,
    diff,
    changedElementCount: diff.addedIds.length + diff.modifiedIds.length + diff.removedIds.length,
    bounds: getGroupBounds(combined),
  };
}

/**
 * Computes a spatial occupancy heatmap grid over the active scene and renders a matching
 * SVG heatmap card useful for detecting visual hotspots, clutter, or unused canvas quadrants.
 */
export function analyzeSpatialDensityHeatmap(
  elements: BaseElement[],
  cols = 8,
  rows = 5,
): SpatialHeatmapGrid {
  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden && e.type !== 'frame');
  const rawBounds = getGroupBounds(active) ?? { x: 0, y: 0, width: 800, height: 500 };
  const bounds: BoundingBox = {
    x: rawBounds.x - 24,
    y: rawBounds.y - 24,
    width: Math.max(240, rawBounds.width + 48),
    height: Math.max(160, rawBounds.height + 48),
  };

  const cellW = bounds.width / cols;
  const cellH = bounds.height / rows;
  const cells: SpatialHeatmapGrid['cells'] = [];
  let maxOccupancy = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = bounds.x + c * cellW;
      const cy = bounds.y + r * cellH;
      let count = 0;
      for (const el of active) {
        const eb = getElementBounds(el);
        const overlapsX = eb.x < cx + cellW && eb.x + eb.width > cx;
        const overlapsY = eb.y < cy + cellH && eb.y + eb.height > cy;
        if (overlapsX && overlapsY) count++;
      }
      if (count > maxOccupancy) maxOccupancy = count;
      cells.push({
        col: c,
        row: r,
        x: cx,
        y: cy,
        width: cellW,
        height: cellH,
        occupancyCount: count,
        heatRatio: 0,
        hasOverlap: count >= 3,
      });
    }
  }

  let emptyCells = 0;
  let hotspotCells = 0;
  for (const cell of cells) {
    cell.heatRatio = maxOccupancy > 0 ? cell.occupancyCount / maxOccupancy : 0;
    if (cell.occupancyCount === 0) emptyCells++;
    if (cell.occupancyCount >= 3) hotspotCells++;
  }

  const vw = 320;
  const vh = 190;
  const rw = vw / cols;
  const rh = vh / rows;
  const rects = cells
    .map((cell) => {
      const alpha = (0.06 + cell.heatRatio * 0.72).toFixed(2);
      const fill = cell.hasOverlap
        ? `rgba(239, 68, 68, ${alpha})`
        : cell.occupancyCount > 0
          ? `rgba(99, 102, 241, ${alpha})`
          : 'rgba(148, 163, 184, 0.06)';
      return `<rect x="${(cell.col * rw).toFixed(1)}" y="${(cell.row * rh).toFixed(1)}" width="${(rw - 1).toFixed(1)}" height="${(rh - 1).toFixed(1)}" rx="3" fill="${fill}" />`;
    })
    .join('');

  return {
    cols,
    rows,
    bounds,
    cells,
    maxOccupancy,
    hotspotCells,
    sparseWhitespaceRatio: Number((emptyCells / Math.max(1, cells.length)).toFixed(2)),
    svgOverlay: `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}"><rect width="${vw}" height="${vh}" rx="8" fill="#0f172a"/>${rects}</svg>`,
  };
}

/**
 * Generates an executive infographic card SVG summarizing topology, density, and element mix
 * for quick export or embedding onto another board.
 */
export function renderSceneTelemetrySummaryCardSvg(
  elements: BaseElement[],
  theme: ThemeMode = 'dark',
): string {
  const isDark = theme === 'dark';
  const snap = computeSceneTelemetry(elements, [], isDark ? '#0f172a' : '#ffffff');
  const bg = isDark ? '#111827' : '#ffffff';
  const border = isDark ? '#334155' : '#cbd5e1';
  const textPrimary = isDark ? '#f8fafc' : '#0f172a';
  const textSecondary = isDark ? '#94a3b8' : '#475569';
  const fillPct = Math.round(snap.scorecard.whitespaceScore * 1);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="148" viewBox="0 0 380 148">`,
    `<rect x="1" y="1" width="378" height="146" rx="12" fill="${bg}" stroke="${border}" stroke-width="1.5" />`,
    `<text x="16" y="26" font-family="system-ui, sans-serif" font-size="13" font-weight="800" fill="#6366f1">TELEMETRIA SCENY DIAGRAMU</text>`,
    `<text x="16" y="50" font-family="system-ui, sans-serif" font-size="11" fill="${textPrimary}">Elementy: ${snap.totalActive} · Połączenia: ${snap.connectorCount} · Przestrzeń: ${fillPct}/100</text>`,
    `<text x="16" y="72" font-family="system-ui, sans-serif" font-size="11" fill="${textSecondary}">Osierocone węzły: ${snap.topology.orphanNodeIds.length} · Odpięte łącza: ${snap.topology.brokenEdgeIds.length}</text>`,
    `<text x="16" y="94" font-family="system-ui, sans-serif" font-size="11" fill="${textSecondary}">Składowe spójne: ${snap.topology.connectedComponents.length} · Przecięcia: ${snap.crossingCount}</text>`,
    `<rect x="16" y="110" width="348" height="22" rx="6" fill="${isDark ? '#1e293b' : '#f1f5f9'}" />`,
    `<text x="26" y="125" font-family="system-ui, sans-serif" font-size="10.5" font-weight="700" fill="${snap.topology.brokenEdgeIds.length === 0 ? '#10b981' : '#f59e0b'}">${snap.topology.brokenEdgeIds.length === 0 ? '✓ Wszystkie połączenia prawidłowo przypięte' : `⚠ Wymaga uwagi: ${snap.topology.brokenEdgeIds.length} odpiętych łączy`}</text>`,
    `</svg>`,
  ].join('');
}
