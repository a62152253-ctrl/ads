import type { BaseElement, ThemeMode } from '../core/types';
import { computeContrastRatio, parseCssColor } from '../ai/staging/OffscreenInspector';
import { getGroupBounds } from '../geometry/Bounds';

export interface MinimapViewportProjection {
  worldBounds: { minX: number; minY: number; width: number; height: number };
  scale: number;
  viewportRect: { x: number; y: number; width: number; height: number };
  items: Array<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fill: string;
    stroke: string;
    isFrame: boolean;
    isSelected: boolean;
  }>;
}

export function resolveAccessibleTextColor(
  backgroundColor: string,
  preferredColor = '#0f172a',
): { color: string; ratio: number; adjusted: boolean } {
  const bg = parseCssColor(backgroundColor);
  if (!bg || bg.a < 0.2) {
    return { color: preferredColor, ratio: 14, adjusted: false };
  }
  const luma = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b;
  const inferredTheme: ThemeMode = luma > 140 ? 'light' : 'dark';
  if (parseCssColor(preferredColor)) {
    const ratio = computeContrastRatio(preferredColor, backgroundColor, inferredTheme);
    if (ratio >= 4.5) {
      return { color: preferredColor, ratio, adjusted: false };
    }
  }
  const rDark = computeContrastRatio('#0f172a', backgroundColor, inferredTheme);
  const rLight = computeContrastRatio('#f8fafc', backgroundColor, inferredTheme);
  return rDark >= rLight
    ? { color: '#0f172a', ratio: rDark, adjusted: true }
    : { color: '#f8fafc', ratio: rLight, adjusted: true };
}

export function getAdaptiveSurfacePalette(theme: ThemeMode) {
  if (theme === 'dark') {
    return {
      canvasBg: '#0f172a',
      gridDot: 'rgba(148, 163, 184, 0.22)',
      surface: '#1e293b',
      surfaceElevated: '#334155',
      textPrimary: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#818cf8',
      border: '#334155',
    };
  }
  return {
    canvasBg: '#f8fafc',
    gridDot: 'rgba(100, 116, 139, 0.2)',
    surface: '#ffffff',
    surfaceElevated: '#f1f5f9',
    textPrimary: '#0f172a',
    textMuted: '#64748b',
    accent: '#4f46e5',
    border: '#e2e8f0',
  };
}

/**
 * Projects all active elements + live camera viewport into normalized minimap widget coordinates.
 */
export function buildMinimapProjection(
  elements: BaseElement[],
  selectedIds: string[],
  camera: { scrollX: number; scrollY: number; zoom: number },
  viewportWidth: number,
  viewportHeight: number,
  minimapW = 196,
  minimapH = 124,
): MinimapViewportProjection {
  const active = elements.filter((e) => !e.isDeleted && !e.layerHidden);
  const selSet = new Set(selectedIds);
  const rawBounds = getGroupBounds(active) ?? {
    x: 0,
    y: 0,
    width: viewportWidth,
    height: viewportHeight,
  };

  const viewWorldX = -camera.scrollX;
  const viewWorldY = -camera.scrollY;
  const viewWorldW = viewportWidth / Math.max(0.05, camera.zoom);
  const viewWorldH = viewportHeight / Math.max(0.05, camera.zoom);

  const minX = Math.min(rawBounds.x, viewWorldX) - 120;
  const minY = Math.min(rawBounds.y, viewWorldY) - 120;
  const maxX = Math.max(rawBounds.x + rawBounds.width, viewWorldX + viewWorldW) + 120;
  const maxY = Math.max(rawBounds.y + rawBounds.height, viewWorldY + viewWorldH) + 120;

  const worldW = Math.max(400, maxX - minX);
  const worldH = Math.max(300, maxY - minY);
  const scale = Math.min(minimapW / worldW, minimapH / worldH);

  const items = active
    .filter((e) => e.type !== 'arrow' && e.type !== 'line')
    .slice(0, 240)
    .map((el) => ({
      id: el.id,
      x: Math.round((el.x - minX) * scale),
      y: Math.round((el.y - minY) * scale),
      width: Math.max(3, Math.round(el.width * scale)),
      height: Math.max(3, Math.round(el.height * scale)),
      fill:
        el.type === 'frame'
          ? 'rgba(99, 102, 241, 0.08)'
          : el.backgroundColor && el.backgroundColor !== 'transparent'
            ? el.backgroundColor
            : '#cbd5e1',
      stroke: el.strokeColor || '#475569',
      isFrame: el.type === 'frame',
      isSelected: selSet.has(el.id),
    }));

  return {
    worldBounds: { minX, minY, width: worldW, height: worldH },
    scale,
    viewportRect: {
      x: Math.round((viewWorldX - minX) * scale),
      y: Math.round((viewWorldY - minY) * scale),
      width: Math.max(12, Math.round(viewWorldW * scale)),
      height: Math.max(10, Math.round(viewWorldH * scale)),
    },
    items,
  };
}
