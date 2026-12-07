import { computeArrowhead } from '../connectors/Arrowheads';
import { parseRichNoteVisual } from '../ai/richNotesEngine';
import {
  computeOptimalEdgeLabelPosition,
  routeElbowPoints,
} from '../connectors/ElbowRouting';
import type {
  BaseElement,
  BinaryFileData,
  CameraState,
  GridStyle,
  Point,
  ThemeMode,
} from '../core/types';
import {
  expandBounds,
  getElementUnrotatedBounds,
  normalizeRect,
} from '../geometry/Bounds';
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
import { getViewportWorldBounds } from '../viewport/ViewportBounds';
import { isFrontendCodeEnabled } from '../smart/codeBridge';
import { evaluateSmartBlock } from '../smart/coreRegistry';
import { renderSmartPrimitivesToCanvas } from '../smart/renderPrimitives';
import { renderImageElement } from './ImageRenderer';
import { RenderCache } from './RenderCache';
import {
  applyStrokeDash,
  drawRoughEllipse,
  drawRoughPolygon,
  drawVariableWidthStroke,
  fillPolygonPattern,
  sketchLine,
  sketchRoundedRect,
} from './RoughRenderer';
import { SpatialIndex } from './SpatialIndex';
import {
  renderShapeLabel,
  renderTextElement,
  resolveFontCss,
  wrapParagraphs,
} from './TextRenderer';
import { getThemePalette, renderSceneBackground } from './ThemeRenderer';
import { filterVisibleElements } from './VisibilityCulling';

interface VectorShadingCustomData {
  gradient?: {
    kind: 'linear' | 'radial';
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    cx?: number;
    cy?: number;
    r?: number;
    stops: Array<{ offset: number; color: string; opacity?: number }>;
  };
  shadow?: {
    color: string;
    blur: number;
    offsetX?: number;
    offsetY?: number;
  };
  softBlurPx?: number;
}

function resolveCornerRadius(el: BaseElement, w: number, h: number): number {
  if (typeof el.cornerRadius === 'number' && Number.isFinite(el.cornerRadius)) {
    return Math.max(0, Math.min(el.cornerRadius, w / 2, h / 2));
  }
  return el.roundness ? Math.min(18, w * 0.22, h * 0.22) : 0;
}

function getVectorShading(el: BaseElement): VectorShadingCustomData | undefined {
  const fromCustom =
    el.customData && typeof el.customData === 'object'
      ? (el.customData as { vectorShading?: VectorShadingCustomData }).vectorShading
      : undefined;
  const eff = el.effects;
  if (!eff && !fromCustom) return undefined;
  if (!eff) return fromCustom;

  const merged: VectorShadingCustomData = { ...(fromCustom ?? {}) };
  if (eff.gradientStops && eff.gradientStops.length >= 2) {
    const angleRad = ((eff.gradientAngleDeg ?? 180) * Math.PI) / 180;
    merged.gradient = {
      kind: eff.gradientType ?? 'linear',
      x1: 0.5 - Math.sin(angleRad) * 0.5,
      y1: 0.5 - Math.cos(angleRad) * 0.5,
      x2: 0.5 + Math.sin(angleRad) * 0.5,
      y2: 0.5 + Math.cos(angleRad) * 0.5,
      stops: eff.gradientStops,
    };
  } else if (eff.gradientStartColor && eff.gradientEndColor) {
    const angleRad = ((eff.gradientAngleDeg ?? 180) * Math.PI) / 180;
    merged.gradient = {
      kind: eff.gradientType ?? 'linear',
      x1: 0.5 - Math.sin(angleRad) * 0.5,
      y1: 0.5 - Math.cos(angleRad) * 0.5,
      x2: 0.5 + Math.sin(angleRad) * 0.5,
      y2: 0.5 + Math.cos(angleRad) * 0.5,
      stops: [
        { offset: 0, color: eff.gradientStartColor },
        { offset: 1, color: eff.gradientEndColor },
      ],
    };
  }
  if (eff.shadowColor && (eff.shadowBlur ?? 0) > 0) {
    merged.shadow = {
      color: eff.shadowColor,
      blur: eff.shadowBlur ?? 8,
      offsetX: eff.shadowOffsetX ?? 0,
      offsetY: eff.shadowOffsetY ?? 4,
    };
  }
  if (eff.softBlurPx && eff.softBlurPx > 0) {
    merged.softBlurPx = eff.softBlurPx;
  }
  return merged;
}

function formatStopColor(color: string, opacity?: number): string {
  if (opacity === undefined || opacity >= 0.999) return color;
  const trimmed = color.trim();
  const hex = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1];
    const r = h.length === 3 ? parseInt(h[0] + h[0], 16) : parseInt(h.slice(0, 2), 16);
    const g = h.length === 3 ? parseInt(h[1] + h[1], 16) : parseInt(h.slice(2, 4), 16);
    const b = h.length === 3 ? parseInt(h[2] + h[2], 16) : parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, opacity))})`;
  }
  return color;
}

function resolveElementFillBrush(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
  box: { x: number; y: number; width: number; height: number },
): string | CanvasGradient {
  const vs = getVectorShading(el);
  const gradSpec = vs?.gradient;
  if (!gradSpec || gradSpec.stops.length === 0 || box.width <= 0 || box.height <= 0) {
    return el.backgroundColor;
  }
  try {
    let grad: CanvasGradient;
    if (gradSpec.kind === 'radial') {
      const cx = box.x + (gradSpec.cx ?? 0.5) * box.width;
      const cy = box.y + (gradSpec.cy ?? 0.5) * box.height;
      const rad = Math.max(2, (gradSpec.r ?? 0.5) * Math.max(box.width, box.height));
      grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    } else {
      const x1 = box.x + (gradSpec.x1 ?? 0) * box.width;
      const y1 = box.y + (gradSpec.y1 ?? 0) * box.height;
      const x2 = box.x + (gradSpec.x2 ?? 0) * box.width;
      const y2 = box.y + (gradSpec.y2 ?? 1) * box.height;
      grad = ctx.createLinearGradient(x1, y1, x2, y2);
    }
    for (const s of gradSpec.stops) {
      grad.addColorStop(Math.max(0, Math.min(1, s.offset)), formatStopColor(s.color, s.opacity));
    }
    return grad;
  } catch {
    return el.backgroundColor;
  }
}

function applyVectorShadowOrBlur(ctx: CanvasRenderingContext2D, el: BaseElement): void {
  const vs = getVectorShading(el);
  if (!vs) return;
  if (vs.shadow) {
    ctx.shadowColor = vs.shadow.color;
    ctx.shadowBlur = vs.shadow.blur;
    ctx.shadowOffsetX = vs.shadow.offsetX ?? 0;
    ctx.shadowOffsetY = vs.shadow.offsetY ?? 0;
  }
  if (vs.softBlurPx && vs.softBlurPx > 0 && 'filter' in ctx) {
    ctx.filter = `blur(${vs.softBlurPx}px)`;
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function traceElementClipPath(ctx: CanvasRenderingContext2D, el: BaseElement): void {
  const r = normalizeRect(el.x, el.y, el.width, el.height);
  if (el.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(
      r.x + r.width / 2,
      r.y + r.height / 2,
      Math.max(1, r.width / 2),
      Math.max(1, r.height / 2),
      0,
      0,
      Math.PI * 2,
    );
    return;
  }
  if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 1) {
    const nodes = el.bezierNodes;
    ctx.beginPath();
    ctx.moveTo(el.x + nodes[0].x, el.y + nodes[0].y);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      ctx.bezierCurveTo(
        el.x + a.x + a.outX,
        el.y + a.y + a.outY,
        el.x + b.x + b.inX,
        el.y + b.y + b.inY,
        el.x + b.x,
        el.y + b.y,
      );
    }
    ctx.closePath();
    return;
  }
  if (
    el.type === 'diamond' ||
    el.type === 'triangle' ||
    el.type === 'polygon' ||
    el.type === 'star' ||
    el.type === 'custom' ||
    el.type === 'callout'
  ) {
    const verts =
      el.type === 'diamond'
        ? getDiamondVertices(r.x, r.y, r.width, r.height)
        : el.type === 'triangle'
          ? getTriangleVertices(r.x, r.y, r.width, r.height)
          : el.type === 'polygon'
            ? getPolygonVertices(r.x, r.y, r.width, r.height, el.polygonSides ?? 6)
            : el.type === 'star'
              ? getStarVertices(r.x, r.y, r.width, r.height, el.polygonSides ?? 5, el.starInnerRatio ?? 0.45)
              : el.type === 'callout'
                ? getCalloutVertices(el).polygon
                : getCustomShapeVertices(el);
    ctx.beginPath();
    verts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    return;
  }
  const rad = resolveCornerRadius(el, r.width, r.height);
  if (rad > 0) {
    traceRoundedRect(ctx, r.x, r.y, r.width, r.height, rad);
  } else {
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.width, r.height);
  }
}

function renderPolygonShape(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
  pts: Point[],
  box: { x: number; y: number; width: number; height: number },
): void {
  const vs = getVectorShading(el);
  if (vs && el.fillStyle === 'solid' && el.backgroundColor !== 'transparent') {
    ctx.save();
    applyVectorShadowOrBlur(ctx, el);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = resolveElementFillBrush(ctx, el, box);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if ('filter' in ctx) ctx.filter = 'none';
    if (el.strokeColor && el.strokeColor !== 'transparent' && el.strokeWidth > 0) {
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  drawRoughPolygon(
    ctx,
    pts,
    el.backgroundColor,
    el.fillStyle,
    el.strokeWidth,
    el.seed,
    el.roughness,
  );
}

export function renderSingleElement(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
  files: Record<string, BinaryFileData>,
  theme: ThemeMode,
  onImageLoad?: () => void,
): void {
  if (el.isDeleted) return;
  const box = getElementUnrotatedBounds(el);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  ctx.save();
  if (el.angle) {
    ctx.translate(cx, cy);
    ctx.rotate(el.angle);
    ctx.translate(-cx, -cy);
  }

  const baseAlpha = Math.max(0.05, Math.min(1, el.opacity / 100));
  ctx.globalAlpha = el.type === 'marker' ? baseAlpha * 0.42 : baseAlpha;
  if (el.blendMode && el.blendMode !== 'source-over') {
    ctx.globalCompositeOperation = el.blendMode;
  }
  ctx.strokeStyle = el.strokeColor;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  applyStrokeDash(ctx, el.strokeStyle, el.strokeWidth);

  const smartEvaluated = evaluateSmartBlock(el);
  if (smartEvaluated) {
    renderSmartPrimitivesToCanvas(ctx, el, smartEvaluated.result, theme);
    ctx.restore();
    return;
  }

  if (el.type === 'rectangle') {
    const rBox = normalizeRect(el.x, el.y, el.width, el.height);
    const pts: Point[] = [
      { x: rBox.x, y: rBox.y },
      { x: rBox.x + rBox.width, y: rBox.y },
      { x: rBox.x + rBox.width, y: rBox.y + rBox.height },
      { x: rBox.x, y: rBox.y + rBox.height },
    ];
    const vs = getVectorShading(el);
    const cornerR = resolveCornerRadius(el, rBox.width, rBox.height);
    if (vs && el.fillStyle === 'solid' && el.backgroundColor !== 'transparent') {
      ctx.save();
      applyVectorShadowOrBlur(ctx, el);
      if (cornerR > 0) {
        traceRoundedRect(ctx, rBox.x, rBox.y, rBox.width, rBox.height, cornerR);
      } else {
        ctx.beginPath();
        ctx.rect(rBox.x, rBox.y, rBox.width, rBox.height);
      }
      ctx.fillStyle = resolveElementFillBrush(ctx, el, rBox);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if ('filter' in ctx) ctx.filter = 'none';
      if (el.strokeColor && el.strokeColor !== 'transparent' && el.strokeWidth > 0) {
        ctx.stroke();
      }
      ctx.restore();
    } else if (cornerR > 0) {
      ctx.save();
      traceRoundedRect(ctx, rBox.x, rBox.y, rBox.width, rBox.height, cornerR);
      ctx.clip();
      fillPolygonPattern(
        ctx,
        pts,
        el.backgroundColor,
        el.fillStyle,
        el.strokeWidth,
        el.seed,
        el.roughness,
      );
      ctx.restore();
      sketchRoundedRect(
        ctx,
        rBox.x,
        rBox.y,
        rBox.width,
        rBox.height,
        cornerR,
        el.seed,
        el.roughness,
      );
    } else {
      drawRoughPolygon(
        ctx,
        pts,
        el.backgroundColor,
        el.fillStyle,
        el.strokeWidth,
        el.seed,
        el.roughness,
      );
    }
    renderShapeLabel(ctx, el);
  } else if (el.type === 'diamond') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    renderPolygonShape(ctx, el, getDiamondVertices(r.x, r.y, r.width, r.height), r);
    renderShapeLabel(ctx, el);
  } else if (el.type === 'triangle') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    renderPolygonShape(ctx, el, getTriangleVertices(r.x, r.y, r.width, r.height), r);
    renderShapeLabel(ctx, el);
  } else if (el.type === 'polygon') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    renderPolygonShape(ctx, el, getPolygonVertices(r.x, r.y, r.width, r.height, el.polygonSides ?? 6), r);
    renderShapeLabel(ctx, el);
  } else if (el.type === 'star') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    renderPolygonShape(
      ctx,
      el,
      getStarVertices(r.x, r.y, r.width, r.height, el.polygonSides ?? 5, el.starInnerRatio ?? 0.45),
      r,
    );
    renderShapeLabel(ctx, el);
  } else if (el.type === 'arc') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const verts = getArcVertices(el, 32);
    const vs = getVectorShading(el);
    if (vs && el.fillStyle === 'solid' && el.backgroundColor !== 'transparent') {
      renderPolygonShape(ctx, el, verts, r);
    } else if (el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
      fillPolygonPattern(
        ctx,
        verts,
        el.backgroundColor,
        el.fillStyle,
        el.strokeWidth,
        el.seed,
        el.roughness,
      );
      ctx.beginPath();
      verts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    } else {
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const rx = Math.max(2, r.width / 2);
      const ry = Math.max(2, r.height / 2);
      const sRad = ((el.startAngle ?? -45) * Math.PI) / 180;
      const eRad = ((el.endAngle ?? 225) * Math.PI) / 180;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, sRad, eRad, eRad < sRad);
      ctx.stroke();
    }
  } else if (el.type === 'callout') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const { polygon } = getCalloutVertices(el);
    renderPolygonShape(ctx, el, polygon, r);
    renderShapeLabel(ctx, el);
  } else if (el.type === 'step') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const bg =
      el.backgroundColor === 'transparent' ? '#6965db' : el.backgroundColor;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const rx = Math.max(12, r.width / 2);
    const ry = Math.max(12, r.height / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.5, el.strokeWidth);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();
    ctx.fillStyle = el.strokeColor || '#ffffff';
    const fs = Math.max(12, Math.min(r.width * 0.55, el.fontSize ?? 18));
    ctx.font = `700 ${fs}px "Inter", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(el.text || '1', cx, cy + 1);
    ctx.restore();
  } else if (el.type === 'tape') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const bg = el.backgroundColor === 'transparent' ? '#ffd43b' : el.backgroundColor;
    ctx.save();
    if (el.revealed) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = bg;
      traceRoundedRect(ctx, r.x, r.y, r.width, r.height, 4);
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = el.strokeColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = bg;
      traceRoundedRect(ctx, r.x, r.y, r.width, r.height, 4);
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 6;
      ctx.setLineDash([]);
      for (let x = r.x - r.height; x < r.x + r.width + r.height; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, r.y + r.height);
        ctx.lineTo(x + r.height, r.y);
        ctx.stroke();
      }
      ctx.fillStyle = el.strokeColor === '#ffffff' ? '#1e1e1e' : el.strokeColor;
      ctx.font = '700 11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.text || 'SPOILER', r.x + r.width / 2, r.y + r.height / 2);
    }
    ctx.restore();
  } else if (el.type === 'redact') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const rMode = el.redactMode ?? 'pixelate';
    ctx.save();
    if (rMode === 'solid') {
      ctx.fillStyle = '#0f172a';
      traceRoundedRect(ctx, r.x, r.y, r.width, r.height, el.roundness ? 8 : 2);
      ctx.fill();
    } else {
      const cell = rMode === 'blur' ? 8 : 11;
      let sampled = false;
      try {
        const m = ctx.getTransform();
        if (Math.abs(m.b) < 1e-4 && Math.abs(m.c) < 1e-4) {
          const sx = Math.floor(r.x * m.a + m.e);
          const sy = Math.floor(r.y * m.d + m.f);
          const sw = Math.max(1, Math.ceil(r.width * m.a));
          const sh = Math.max(1, Math.ceil(r.height * m.d));
          if (sw < 1600 && sh < 1600) {
            const imgData = ctx.getImageData(sx, sy, sw, sh);
            const data = imgData.data;
            const stepX = Math.max(2, Math.round(cell * m.a));
            const stepY = Math.max(2, Math.round(cell * m.d));
            const cols = Math.ceil(r.width / cell);
            const rows = Math.ceil(r.height / cell);
            for (let cy = 0; cy < rows; cy++) {
              for (let cx = 0; cx < cols; cx++) {
                const px = Math.min(sw - 1, Math.floor((cx + 0.5) * stepX));
                const py = Math.min(sh - 1, Math.floor((cy + 0.5) * stepY));
                const idx = (py * sw + px) * 4;
                ctx.fillStyle = `rgb(${data[idx]},${data[idx + 1]},${data[idx + 2]})`;
                ctx.fillRect(
                  r.x + cx * cell,
                  r.y + cy * cell,
                  Math.min(cell + 0.4, r.x + r.width - (r.x + cx * cell)),
                  Math.min(cell + 0.4, r.y + r.height - (r.y + cy * cell)),
                );
              }
            }
            sampled = true;
          }
        }
      } catch {
        sampled = false;
      }
      if (!sampled) {
        const cols = Math.max(1, Math.ceil(r.width / cell));
        const rows = Math.max(1, Math.ceil(r.height / cell));
        for (let cy = 0; cy < rows; cy++) {
          for (let cx = 0; cx < cols; cx++) {
            ctx.fillStyle = (cx + cy) % 2 === 0 ? '#cbd5e1' : '#94a3b8';
            ctx.fillRect(r.x + cx * cell, r.y + cy * cell, cell, cell);
          }
        }
      }
      if (rMode === 'blur') {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(r.x, r.y, r.width, r.height);
      }
      ctx.strokeStyle = 'rgba(100,116,139,0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(r.x, r.y, r.width, r.height);
    }
    ctx.restore();
  } else if (el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length > 0) {
    const nodes = el.bezierNodes;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(el.x + nodes[0].x, el.y + nodes[0].y);
    const segs = el.closed ? nodes.length : nodes.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      ctx.bezierCurveTo(
        el.x + a.x + a.outX,
        el.y + a.y + a.outY,
        el.x + b.x + b.inX,
        el.y + b.y + b.inY,
        el.x + b.x,
        el.y + b.y,
      );
    }
    if (el.closed) {
      ctx.closePath();
      if (el.fillStyle !== 'none' && el.backgroundColor !== 'transparent') {
        applyVectorShadowOrBlur(ctx, el);
        ctx.fillStyle = resolveElementFillBrush(ctx, el, box);
        ctx.globalAlpha = el.fillStyle === 'solid' ? baseAlpha : baseAlpha * 0.45;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        if ('filter' in ctx) ctx.filter = 'none';
        ctx.globalAlpha = baseAlpha;
      }
    }
    if (el.strokeColor && el.strokeColor !== 'transparent' && el.strokeWidth > 0) {
      ctx.stroke();
    }
    ctx.restore();
  } else if (el.type === 'custom') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    renderPolygonShape(ctx, el, getCustomShapeVertices(el), r);
    renderShapeLabel(ctx, el);
  } else if (el.type === 'ellipse') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const vs = getVectorShading(el);
    if (vs && el.fillStyle === 'solid' && el.backgroundColor !== 'transparent') {
      ctx.save();
      applyVectorShadowOrBlur(ctx, el);
      ctx.beginPath();
      ctx.ellipse(
        r.x + r.width / 2,
        r.y + r.height / 2,
        Math.max(1, r.width / 2),
        Math.max(1, r.height / 2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = resolveElementFillBrush(ctx, el, r);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if ('filter' in ctx) ctx.filter = 'none';
      if (el.strokeColor && el.strokeColor !== 'transparent' && el.strokeWidth > 0) {
        ctx.stroke();
      }
      ctx.restore();
    } else {
      drawRoughEllipse(
        ctx,
        r.x,
        r.y,
        r.width,
        r.height,
        el.backgroundColor,
        el.fillStyle,
        el.strokeWidth,
        el.seed,
        el.roughness,
      );
    }
    renderShapeLabel(ctx, el);
  } else if (el.type === 'line' || el.type === 'arrow') {
    let pts = getAbsolutePoints(el);
    if (el.elbowed && pts.length === 2) {
      pts = routeElbowPoints(pts[0], pts[1]);
    }
    if (el.elbowed && pts.length >= 3 && el.roughness <= 0.5) {
      // Smooth rounded orthogonal elbow path
      const cornerR = 10;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const pPrev = pts[i - 1];
        const pCurr = pts[i];
        const pNext = pts[i + 1];
        const d1 = Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y);
        const d2 = Math.hypot(pNext.x - pCurr.x, pNext.y - pCurr.y);
        const r = Math.min(cornerR, d1 / 2, d2 / 2);
        const inX = pCurr.x - ((pCurr.x - pPrev.x) / (d1 || 1)) * r;
        const inY = pCurr.y - ((pCurr.y - pPrev.y) / (d1 || 1)) * r;
        const outX = pCurr.x + ((pNext.x - pCurr.x) / (d2 || 1)) * r;
        const outY = pCurr.y + ((pNext.y - pCurr.y) / (d2 || 1)) * r;
        ctx.lineTo(inX, inY);
        ctx.quadraticCurveTo(pCurr.x, pCurr.y, outX, outY);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        sketchLine(
          ctx,
          pts[i].x,
          pts[i].y,
          pts[i + 1].x,
          pts[i + 1].y,
          el.seed + i * 17,
          el.roughness,
        );
      }
    }

    if (pts.length >= 2) {
      const startHead = computeArrowhead(
        pts[0],
        pts[1],
        el.startArrowhead ?? 'none',
      );
      const endHead = computeArrowhead(
        pts[pts.length - 1],
        pts[pts.length - 2],
        el.endArrowhead ?? (el.type === 'arrow' ? 'arrow' : 'none'),
      );

      for (const head of [startHead, endHead]) {
        if (!head) continue;
        ctx.setLineDash([]);
        if (head.type === 'dot' && head.radius) {
          ctx.fillStyle = el.strokeColor;
          ctx.beginPath();
          ctx.arc(head.points[0].x, head.points[0].y, head.radius, 0, Math.PI * 2);
          ctx.fill();
        } else if (head.type === 'bar') {
          sketchLine(
            ctx,
            head.points[0].x,
            head.points[0].y,
            head.points[1].x,
            head.points[1].y,
            el.seed + 9,
            el.roughness,
          );
        } else if (head.type === 'triangle') {
          ctx.fillStyle = el.strokeColor;
          ctx.beginPath();
          ctx.moveTo(head.points[0].x, head.points[0].y);
          ctx.lineTo(head.points[1].x, head.points[1].y);
          ctx.lineTo(head.points[2].x, head.points[2].y);
          ctx.closePath();
          ctx.fill();
        } else {
          sketchLine(
            ctx,
            head.points[0].x,
            head.points[0].y,
            head.points[1].x,
            head.points[1].y,
            el.seed + 5,
            el.roughness,
          );
          sketchLine(
            ctx,
            head.points[2].x,
            head.points[2].y,
            head.points[1].x,
            head.points[1].y,
            el.seed + 7,
            el.roughness,
          );
        }
      }
    }

    if (el.text && pts.length >= 2) {
      const storedAnchor = (
        el.customData as { labelAnchor?: { x?: number; y?: number } } | undefined
      )?.labelAnchor;
      const mid =
        storedAnchor &&
        typeof storedAnchor.x === 'number' &&
        typeof storedAnchor.y === 'number'
          ? { x: storedAnchor.x, y: storedAnchor.y }
          : computeOptimalEdgeLabelPosition(pts, 0, 0, []);
      ctx.save();
      ctx.font = `600 11.5px ${resolveFontCss('helvetica')}`;
      const lw = ctx.measureText(el.text).width + 16;
      const lh = 22;
      const px = mid.x - lw / 2;
      const py = mid.y - lh / 2;
      ctx.fillStyle = theme === 'dark' ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = theme === 'dark' ? 'rgba(148, 163, 184, 0.35)' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      traceRoundedRect(ctx, px, py, lw, lh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = el.strokeColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.text, mid.x, mid.y + 0.5);
      ctx.restore();
    }
  } else if (
    el.type === 'freedraw' ||
    el.type === 'pencil' ||
    el.type === 'pen' ||
    el.type === 'brush' ||
    el.type === 'marker' ||
    el.type === 'calligraphy' ||
    el.type === 'spray'
  ) {
    const pts = getAbsolutePoints(el);
    if (pts.length > 0) {
      ctx.setLineDash([]);
      if (el.type === 'spray') {
        ctx.fillStyle = el.strokeColor;
        for (const p of pts) {
          const rad = Math.max(0.8, el.strokeWidth * (p.pressure ?? 0.6));
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (el.type === 'calligraphy') {
        const angle = -Math.PI / 4; // 40-45 deg nib
        const halfNib = Math.max(3, el.strokeWidth * 2.8);
        const nx = Math.cos(angle) * halfNib;
        const ny = Math.sin(angle) * halfNib;
        ctx.fillStyle = el.strokeColor;
        if (pts.length === 1) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x - nx, pts[0].y - ny);
          ctx.lineTo(pts[0].x + nx, pts[0].y + ny);
          ctx.stroke();
        } else {
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i];
            const b = pts[i + 1];
            ctx.beginPath();
            ctx.moveTo(a.x - nx, a.y - ny);
            ctx.lineTo(a.x + nx, a.y + ny);
            ctx.lineTo(b.x + nx, b.y + ny);
            ctx.lineTo(b.x - nx, b.y - ny);
            ctx.closePath();
            ctx.fill();
          }
        }
      } else if (el.type === 'pen' || el.type === 'freedraw') {
        drawVariableWidthStroke(ctx, pts, el.strokeWidth * 2.2, el.strokeColor);
      } else if (el.type === 'brush') {
        ctx.shadowColor = el.strokeColor;
        ctx.shadowBlur = 4;
        drawVariableWidthStroke(ctx, pts, el.strokeWidth * 4.5, el.strokeColor);
      } else if (el.type === 'pencil') {
        if (pts.length === 1) {
          ctx.fillStyle = el.strokeColor;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, Math.max(1, el.strokeWidth * 0.6), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.lineWidth = Math.max(1.2, el.strokeWidth * 0.75);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      } else {
        // Marker: chisel-tip flat stroke
        if (pts.length === 1) {
          ctx.fillStyle = el.strokeColor;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, el.strokeWidth * 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.lineWidth = el.strokeWidth * 6;
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length - 1; i++) {
            const midX = (pts[i].x + pts[i + 1].x) / 2;
            const midY = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
          }
          ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
          ctx.stroke();
        }
      }
    }
  } else if (el.type === 'text') {
    renderTextElement(ctx, el);
  } else if (el.type === 'image') {
    renderImageElement(ctx, el, files, onImageLoad);
  } else if (el.type === 'note') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const bg = el.backgroundColor === 'transparent' ? '#fef08a' : el.backgroundColor;
    const fold = Math.min(20, r.width * 0.16, r.height * 0.16);
    const meta = parseRichNoteVisual(el.text || 'Notatka', el.strokeColor, bg);

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 5;

    const traceFoldedNote = () => {
      ctx.beginPath();
      ctx.moveTo(r.x + 8, r.y);
      ctx.lineTo(r.x + r.width - fold, r.y);
      ctx.lineTo(r.x + r.width, r.y + fold);
      ctx.lineTo(r.x + r.width, r.y + r.height - 8);
      ctx.quadraticCurveTo(r.x + r.width, r.y + r.height, r.x + r.width - 8, r.y + r.height);
      ctx.lineTo(r.x + 8, r.y + r.height);
      ctx.quadraticCurveTo(r.x, r.y + r.height, r.x, r.y + r.height - 8);
      ctx.lineTo(r.x, r.y + 8);
      ctx.quadraticCurveTo(r.x, r.y, r.x + 8, r.y);
      ctx.closePath();
    };

    const paperGrad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
    paperGrad.addColorStop(0, bg);
    paperGrad.addColorStop(1, bg);
    traceFoldedNote();
    ctx.fillStyle = paperGrad;
    ctx.fill();

    // Soft top highlight & clipped top accent bar
    ctx.shadowColor = 'transparent';
    ctx.save();
    traceFoldedNote();
    ctx.clip();
    const sheen = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(15, 23, 42, 0.05)');
    ctx.fillStyle = sheen;
    ctx.fillRect(r.x, r.y, r.width, r.height);

    ctx.fillStyle = meta.accent;
    ctx.fillRect(r.x, r.y, r.width, 4);

    // Subtle masking tape accent centered near top edge
    if (r.width >= 150) {
      const tapeW = Math.min(48, r.width * 0.24);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      traceRoundedRect(ctx, r.x + (r.width - fold - tapeW) / 2, r.y + 1, tapeW, 6, 2);
      ctx.fill();
    }
    ctx.restore();

    traceFoldedNote();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 1.15;
    ctx.setLineDash([]);
    ctx.stroke();

    // 3D dog-ear fold
    ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
    ctx.beginPath();
    ctx.moveTo(r.x + r.width - fold, r.y);
    ctx.lineTo(r.x + r.width - fold, r.y + fold);
    ctx.lineTo(r.x + r.width, r.y + fold);
    ctx.closePath();
    ctx.fill();

    const padX = 14;
    const textMaxW = Math.max(48, r.width - padX * 2);
    const noteFontFamily =
      el.fontFamily && el.fontFamily !== 'virgil'
        ? resolveFontCss(el.fontFamily)
        : 'Inter, system-ui, -apple-system, sans-serif';
    let curY = r.y + 13;

    if (meta.hasStructuredHeader || meta.category !== 'note') {
      ctx.font = `800 10px ${noteFontFamily}`;
      const badgeW = Math.min(textMaxW - 24, ctx.measureText(meta.badgeLabel).width + 14);
      ctx.fillStyle = meta.pillBg;
      traceRoundedRect(ctx, r.x + padX, curY, badgeW, 18, 9);
      ctx.fill();
      ctx.fillStyle = meta.pillFg;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(meta.badgeLabel, r.x + padX + 7, curY + 9.2);

      if (meta.priority) {
        const prioW = 26;
        const prioX = r.x + r.width - padX - fold * 0.4 - prioW;
        if (prioX > r.x + padX + badgeW + 6) {
          ctx.fillStyle = meta.priority === 'P0' ? '#e11d48' : meta.priority === 'P1' ? '#d97706' : '#4f46e5';
          traceRoundedRect(ctx, prioX, curY + 1, prioW, 16, 5);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 9px ${noteFontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(meta.priority, prioX + prioW / 2, curY + 9.2);
          ctx.textAlign = 'left';
        }
      }
      curY += 23;
    }

    const titleSize = meta.items.length > 0 ? Math.min(16, Math.max(13, (el.fontSize ?? 16) * 0.88)) : Math.min(20, Math.max(14, (el.fontSize ?? 18) * 0.92));
    ctx.fillStyle = meta.inkColor;
    ctx.font = `700 ${titleSize}px ${noteFontFamily}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const titleLines = wrapParagraphs(ctx, meta.title || 'Notatka', Math.max(48, r.width - padX * 2 - (curY < r.y + 24 ? fold : 0)));
    const footerReserve = meta.tags.length > 0 ? 28 : 10;
    const maxContentY = r.y + r.height - footerReserve;

    for (const line of titleLines.slice(0, meta.items.length > 0 ? 3 : 8)) {
      if (curY + titleSize <= maxContentY) {
        ctx.fillText(line, r.x + padX, curY);
        curY += titleSize * 1.26;
      }
    }

    if (meta.items.length > 0 && curY + 18 <= maxContentY) {
      curY += 3;
      ctx.strokeStyle = meta.dividerColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x + padX, curY);
      ctx.lineTo(r.x + r.width - padX, curY);
      ctx.stroke();
      curY += 6;

      const bodyFs = Math.min(13.5, Math.max(11.5, titleSize * 0.82));
      for (const item of meta.items) {
        if (curY + bodyFs > maxContentY) break;
        const isPrefixed = item.kind !== 'paragraph';
        const indentX = isPrefixed ? 18 : 0;
        if (item.kind === 'checkbox_open' || item.kind === 'checkbox_done') {
          const boxY = curY + 1.5;
          const boxSize = 11;
          traceRoundedRect(ctx, r.x + padX, boxY, boxSize, boxSize, 2.8);
          if (item.kind === 'checkbox_done') {
            ctx.fillStyle = '#10b981';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(r.x + padX + 2.6, boxY + 5.6);
            ctx.lineTo(r.x + padX + 4.8, boxY + 7.9);
            ctx.lineTo(r.x + padX + 8.6, boxY + 3.2);
            ctx.stroke();
          } else {
            ctx.strokeStyle = meta.accent;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        } else if (item.kind === 'bullet') {
          ctx.fillStyle = meta.accent;
          ctx.beginPath();
          ctx.arc(r.x + padX + 4.5, curY + bodyFs * 0.56, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.kind === 'numbered' && item.numLabel) {
          ctx.fillStyle = meta.accent;
          ctx.font = `700 ${bodyFs}px ${noteFontFamily}`;
          ctx.fillText(item.numLabel, r.x + padX, curY);
        }

        ctx.font = `500 ${bodyFs}px ${noteFontFamily}`;
        ctx.fillStyle = item.kind === 'checkbox_done' ? 'rgba(100, 116, 139, 0.85)' : meta.mutedInkColor;
        const wrapped = wrapParagraphs(ctx, item.text, Math.max(40, textMaxW - indentX));
        for (const wl of wrapped) {
          if (curY + bodyFs > maxContentY) break;
          ctx.fillText(wl, r.x + padX + indentX, curY);
          curY += bodyFs * 1.32;
        }
        curY += 2.5;
      }
    }

    if (meta.tags.length > 0 && r.height >= 90) {
      const tagY = r.y + r.height - 23;
      let tagX = r.x + padX;
      ctx.font = `700 9.5px ${noteFontFamily}`;
      for (const tag of meta.tags) {
        const tw = ctx.measureText(tag).width + 10;
        if (tagX + tw > r.x + r.width - padX) break;
        ctx.fillStyle = meta.pillBg;
        traceRoundedRect(ctx, tagX, tagY, tw, 15, 5);
        ctx.fill();
        ctx.fillStyle = meta.pillFg;
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, tagX + 5, tagY + 7.7);
        tagX += tw + 5;
      }
    }
    ctx.restore();
  } else if (el.type === 'frame') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    const frameRad = resolveCornerRadius(el, r.width, r.height) || 8;
    const palette = getThemePalette(theme);
    const vs = getVectorShading(el);
    ctx.save();
    if (vs) applyVectorShadowOrBlur(ctx, el);
    ctx.fillStyle = vs?.gradient
      ? resolveElementFillBrush(ctx, el, r)
      : el.backgroundColor === 'transparent'
        ? 'rgba(148, 163, 184, 0.05)'
        : el.backgroundColor;
    traceRoundedRect(ctx, r.x, r.y, r.width, r.height, frameRad);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = el.isComponentMaster ? '#7c3aed' : el.strokeColor;
    ctx.lineWidth = el.isComponentMaster ? 1.8 : 1.5;
    if (!el.isComponentMaster && el.strokeStyle !== 'solid') {
      ctx.setLineDash([8, 6]);
    } else {
      ctx.setLineDash([]);
    }
    traceRoundedRect(ctx, r.x, r.y, r.width, r.height, frameRad);
    ctx.stroke();

    const baseLabel = el.name || el.text || 'Frame';
    const prefix = el.isComponentMaster ? '❖ ' : el.componentId ? '◇ ' : '';
    const autoBadge =
      el.autoLayout && el.autoLayout.direction !== 'none'
        ? el.autoLayout.direction === 'horizontal'
          ? ' ⇄'
          : el.autoLayout.direction === 'vertical'
            ? ' ⇅'
            : ' ⊞'
        : '';
    const label = `${prefix}${baseLabel}${autoBadge}`;
    ctx.setLineDash([]);
    ctx.font = '600 12px "Inter", system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 16;
    ctx.fillStyle = el.isComponentMaster ? '#7c3aed' : palette.frameHeaderBg;
    traceRoundedRect(ctx, r.x, r.y - 24, Math.max(56, lw), 20, 6);
    ctx.fill();
    ctx.fillStyle = el.isComponentMaster ? '#ffffff' : palette.frameHeaderText;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, r.x + 8, r.y - 14);
  } else if (el.type === 'embeddable') {
    const r = normalizeRect(el.x, el.y, el.width, el.height);
    ctx.fillStyle = theme === 'dark' ? '#1e293b' : '#f8fafc';
    traceRoundedRect(ctx, r.x, r.y, r.width, r.height, 10);
    ctx.fill();
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1.5;
    traceRoundedRect(ctx, r.x, r.y, r.width, r.height, 10);
    ctx.stroke();

    ctx.fillStyle = '#6366f1';
    ctx.font = '600 13px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Embed: ' + (el.url || 'URL'), r.x + r.width / 2, r.y + r.height / 2, r.width - 24);
  }

  ctx.restore();
}

export class CanvasRenderer {
  private cache = new RenderCache();
  private spatialIndex = new SpatialIndex();
  private lastSpatialSig = '';

  renderScene(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    elements: BaseElement[],
    files: Record<string, BinaryFileData>,
    camera: CameraState,
    theme: ThemeMode,
    gridEnabled: boolean,
    gridSize: number,
    onImageLoad?: () => void,
    gridStyle: GridStyle = 'dots',
  ): void {
    renderSceneBackground(ctx, width, height, camera, theme, gridEnabled, gridSize, gridStyle);

    const sig = elements.map((e) => `${e.id}:${e.versionNonce}`).join('|');
    if (sig !== this.lastSpatialSig) {
      this.spatialIndex.rebuild(elements);
      this.lastSpatialSig = sig;
    }

    const visibleBounds = getViewportWorldBounds(width, height, camera);
    const expanded = expandBounds(visibleBounds, 120);
    const candidates =
      elements.length > 40
        ? this.spatialIndex.queryBox(expanded)
        : filterVisibleElements(elements, visibleBounds);

    const orderMap = new Map(elements.map((el, idx) => [el.id, idx]));
    candidates.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
    const frameMap = new Map(
      elements
        .filter((e) => e.type === 'frame' && !e.isDeleted)
        .map((f) => {
          const box = normalizeRect(f.x, f.y, f.width, f.height);
          return [
            f.id,
            {
              box,
              clipContent: f.clipContent !== false,
              radius: resolveCornerRadius(f, box.width, box.height) || 8,
            },
          ];
        }),
    );

    ctx.save();
    ctx.translate(camera.scrollX, camera.scrollY);
    ctx.scale(camera.zoom, camera.zoom);

    const cacheScale = Math.min(2, Math.max(1, camera.zoom));
    let activeMaskFrameId: string | null = null;
    let activeMaskGroupSet: Set<string> | null = null;
    let activeMaskEl: BaseElement | null = null;

    for (const el of candidates) {
      if (el.isDeleted || el.layerHidden || isFrontendCodeEnabled(el)) continue;

      if (el.type === 'frame') {
        activeMaskFrameId = null;
        activeMaskGroupSet = null;
        activeMaskEl = null;
      } else if (activeMaskFrameId && el.frameId !== activeMaskFrameId) {
        activeMaskFrameId = null;
        activeMaskEl = null;
      } else if (
        activeMaskGroupSet &&
        !el.groupIds.some((gid) => activeMaskGroupSet!.has(gid))
      ) {
        activeMaskGroupSet = null;
        activeMaskEl = null;
      }

      if (el.isMask && el.type !== 'frame') {
        if (el.frameId) {
          activeMaskFrameId = el.frameId;
          activeMaskGroupSet = null;
          activeMaskEl = el;
          continue;
        }
        if (el.groupIds.length > 0) {
          activeMaskFrameId = null;
          activeMaskGroupSet = new Set(el.groupIds);
          activeMaskEl = el;
          continue;
        }
        // Standalone unframed & ungrouped mask should never clip the rest of the canvas!
        ctx.save();
        ctx.strokeStyle = '#7c3aed';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        traceElementClipPath(ctx, el);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const parentFrame = el.frameId ? frameMap.get(el.frameId) : undefined;
      const shouldClipFrame = Boolean(parentFrame && parentFrame.clipContent);
      const matchesMaskScope = Boolean(
        activeMaskEl &&
          ((activeMaskFrameId && el.frameId === activeMaskFrameId) ||
            (activeMaskGroupSet && el.groupIds.some((gid) => activeMaskGroupSet!.has(gid)))),
      );
      const shouldClipMask = Boolean(activeMaskEl && matchesMaskScope);

      if (shouldClipFrame && parentFrame) {
        ctx.save();
        traceRoundedRect(
          ctx,
          parentFrame.box.x,
          parentFrame.box.y,
          parentFrame.box.width,
          parentFrame.box.height,
          parentFrame.radius,
        );
        ctx.clip();
      }
      if (shouldClipMask && activeMaskEl) {
        ctx.save();
        traceElementClipPath(ctx, activeMaskEl);
        ctx.clip();
      }

      // Use RenderCache bitmap for static shapes when zoom <= 2
      const box = getElementUnrotatedBounds(el);
      const canCache =
        typeof document !== 'undefined' &&
        el.type !== 'image' &&
        el.type !== 'embeddable' &&
        el.type !== 'redact' &&
        el.type !== 'callout' &&
        el.type !== 'frame' &&
        el.type !== 'bezier' &&
        !el.effects &&
        (!el.blendMode || el.blendMode === 'source-over') &&
        box.width > 0 &&
        box.height > 0 &&
        box.width < 900 &&
        box.height < 900 &&
        camera.zoom <= 2;

      if (canCache) {
        const cacheSig = `${el.versionNonce}_${theme}_${cacheScale.toFixed(1)}`;
        let cached = this.cache.get(el.id, cacheSig);
        if (!cached) {
          const pad = 28;
          const offW = Math.ceil((box.width + pad * 2) * cacheScale);
          const offH = Math.ceil((box.height + pad * 2) * cacheScale);
          const off = document.createElement('canvas');
          off.width = offW;
          off.height = offH;
          const offCtx = off.getContext('2d');
          if (offCtx) {
            offCtx.scale(cacheScale, cacheScale);
            offCtx.translate(-(box.x - pad), -(box.y - pad));
            renderSingleElement(offCtx, el, files, theme, onImageLoad);
            cached = {
              canvas: off,
              offsetX: box.x - pad,
              offsetY: box.y - pad,
              width: box.width + pad * 2,
              height: box.height + pad * 2,
            };
            this.cache.set(el.id, cacheSig, cached);
          }
        }
        if (cached) {
          ctx.drawImage(
            cached.canvas,
            cached.offsetX,
            cached.offsetY,
            cached.width,
            cached.height,
          );
          if (shouldClipMask) ctx.restore();
          if (shouldClipFrame) ctx.restore();
          continue;
        }
      }

      renderSingleElement(ctx, el, files, theme, onImageLoad);
      if (shouldClipMask) ctx.restore();
      if (shouldClipFrame) ctx.restore();
    }

    ctx.restore();
  }
}
