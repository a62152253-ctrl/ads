import { getLinearGhostMidpoints } from '../connectors/LinearEditor';
import type { ConnectorCrossing } from '../connectors/ElbowRouting';
import type { EqualGapGuide } from '../tools/ToolAssistEngine';
import type {
  BaseElement,
  BoundingBox,
  CameraState,
  Collaborator,
  EyedropperPreview,
  MeasureReadout,
  Point,
  RedlineMeasureOverlay,
  ThemeMode,
} from '../core/types';
import type { SnapGuide } from '../editing/SnappingEngine';
import {
  getElementBounds,
  getElementUnrotatedBounds,
  getGroupBounds,
  normalizeRect,
} from '../geometry/Bounds';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import { getStarVertices } from '../geometry/ShapeGeometry';
import { rotatePoint } from '../geometry/Vector2';
import { getSmartWorldPorts, isSmartBlockElement } from '../smart/coreRegistry';
import { getTransformHandles } from '../selection/TransformHandles';
import { getThemePalette } from './ThemeRenderer';

export interface LaserPoint {
  x: number;
  y: number;
  timestamp: number;
}

export interface OverlayRenderInput {
  camera: CameraState;
  theme: ThemeMode;
  selectedElements: BaseElement[];
  hoveredElement: BaseElement | null;
  previewElement?: BaseElement | null;
  croppingElement?: BaseElement | null;
  marqueeBox: BoundingBox | null;
  snapGuides: SnapGuide[];
  laserTrail: LaserPoint[];
  collaborators: Collaborator[];
  bindHighlightId: string | null;
  allElements: BaseElement[];
  lassoPoints?: Point[] | null;
  knifeLine?: [Point, Point] | null;
  eraserTrail?: Point[] | null;
  pendingEraseIds?: string[];
  smartPortsHint?: Array<{ id: string; point: Point; side: 'top' | 'right' | 'bottom' | 'left'; active?: boolean }> | null;
  measureOverlay?: MeasureReadout | null;
  redlineOverlay?: RedlineMeasureOverlay | null;
  showPrototypeLinks?: boolean;
  eyedropperPreview?: EyedropperPreview | null;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string,
  fg: string,
  zoom: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / zoom, 1 / zoom);
  ctx.font = '600 11px "Inter", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(-w / 2, 0, w, 20, 6);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 10);
  ctx.restore();
}

export function renderInteractionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  input: OverlayRenderInput,
): void {
  ctx.clearRect(0, 0, width, height);
  const { camera, theme } = input;
  const palette = getThemePalette(theme);

  ctx.save();
  ctx.translate(camera.scrollX, camera.scrollY);
  ctx.scale(camera.zoom, camera.zoom);

  // Bindable target highlight while dragging arrows
  if (input.bindHighlightId) {
    const target = input.allElements.find((e) => e.id === input.bindHighlightId);
    if (target) {
      const b = getElementBounds(target);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.5 / camera.zoom;
      ctx.strokeRect(b.x - 5, b.y - 5, b.width + 10, b.height + 10);
      if (isSmartBlockElement(target)) {
        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 / camera.zoom;
        for (const p of getSmartWorldPorts(target)) {
          ctx.beginPath();
          ctx.arc(p.point.x, p.point.y, 4.5 / camera.zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  // Hovered outline
  if (
    input.hoveredElement &&
    !input.selectedElements.some((s) => s.id === input.hoveredElement?.id)
  ) {
    const hb = getElementBounds(input.hoveredElement);
    ctx.strokeStyle = 'rgba(105, 101, 219, 0.4)';
    ctx.lineWidth = 1.4 / camera.zoom;
    ctx.strokeRect(hb.x - 2, hb.y - 2, hb.width + 4, hb.height + 4);
  }

  // Live preview dimension pill while drawing
  if (input.previewElement) {
    const pb = getElementBounds(input.previewElement);
    if (pb.width > 12 || pb.height > 12) {
      drawBadge(
        ctx,
        pb.x + pb.width / 2,
        pb.y + pb.height + 10 / camera.zoom,
        `${Math.round(pb.width)} × ${Math.round(pb.height)}`,
        '#6965db',
        '#ffffff',
        camera.zoom,
      );
    }
  }

  // Interactive crop highlight when croppingImageId is set
  if (input.croppingElement) {
    const cb = getElementBounds(input.croppingElement);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2 / camera.zoom;
    ctx.setLineDash([]);
    ctx.strokeRect(cb.x, cb.y, cb.width, cb.height);
    drawBadge(
      ctx,
      cb.x + cb.width / 2,
      cb.y - 26 / camera.zoom,
      'Tryb kadrowania',
      '#f59e0b',
      '#111827',
      camera.zoom,
    );
  }

  // Selection boxes & transform handles
  if (input.selectedElements.length > 0 && !input.croppingElement) {
    const groupBounds = getGroupBounds(input.selectedElements);
    if (groupBounds) {
      const pad = 8 / Math.max(0.4, camera.zoom);

      if (input.selectedElements.length > 1) {
        ctx.strokeStyle = 'rgba(105, 101, 219, 0.42)';
        ctx.lineWidth = 1 / camera.zoom;
        ctx.setLineDash([4 / camera.zoom, 3 / camera.zoom]);
        for (const el of input.selectedElements) {
          const b = getElementBounds(el);
          ctx.strokeRect(b.x - 3, b.y - 3, b.width + 6, b.height + 6);
        }

        // Group bounding box + 8 resize handles
        ctx.strokeStyle = palette.selectionStroke;
        ctx.lineWidth = 1.5 / camera.zoom;
        ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
        ctx.strokeRect(
          groupBounds.x - pad,
          groupBounds.y - pad,
          groupBounds.width + pad * 2,
          groupBounds.height + pad * 2,
        );

        ctx.setLineDash([]);
        ctx.fillStyle = '#ffffff';
        const size = 8 / camera.zoom;
        for (const h of getTransformHandles(groupBounds, true, camera.zoom)) {
          if (h.id === 'rotation') {
            ctx.beginPath();
            ctx.arc(h.x, h.y, size * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillRect(h.x - size / 2, h.y - size / 2, size, size);
            ctx.strokeRect(h.x - size / 2, h.y - size / 2, size, size);
          }
        }
      } else {
        const single = input.selectedElements[0];
        const unrot = getElementUnrotatedBounds(single);
        const cx = unrot.x + unrot.width / 2;
        const cy = unrot.y + unrot.height / 2;

        ctx.save();
        if (single.angle) {
          ctx.translate(cx, cy);
          ctx.rotate(single.angle);
          ctx.translate(-cx, -cy);
        }

        ctx.strokeStyle = palette.selectionStroke;
        ctx.lineWidth = 1.5 / camera.zoom;
        ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
        ctx.strokeRect(
          unrot.x - pad,
          unrot.y - pad,
          unrot.width + pad * 2,
          unrot.height + pad * 2,
        );

        ctx.setLineDash([]);
        ctx.fillStyle = '#ffffff';
        const size = 8 / camera.zoom;
        const handles = getTransformHandles(unrot, !single.locked, camera.zoom);

        const rotHandle = handles.find((h) => h.id === 'rotation');
        if (rotHandle) {
          ctx.beginPath();
          ctx.moveTo(unrot.x + unrot.width / 2, unrot.y - pad);
          ctx.lineTo(rotHandle.x, rotHandle.y);
          ctx.stroke();
        }

        for (const h of handles) {
          if (h.id === 'rotation') {
            ctx.beginPath();
            ctx.arc(h.x, h.y, size * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillRect(h.x - size / 2, h.y - size / 2, size, size);
            ctx.strokeRect(h.x - size / 2, h.y - size / 2, size, size);
          }
        }
        ctx.restore();

        if (isSmartBlockElement(single)) {
          const ports = getSmartWorldPorts(single);
          ctx.fillStyle = '#10b981';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5 / camera.zoom;
          for (const p of ports) {
            ctx.beginPath();
            ctx.arc(p.point.x, p.point.y, 4 / camera.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Figma Smart Handles (cornerRadius on rectangle, innerRatio on star, start/end angles on arc)
        if (!single.locked) {
          if (single.type === 'rectangle') {
            const rb = normalizeRect(single.x, single.y, single.width, single.height);
            if (rb.width >= 32 && rb.height >= 32) {
              const curR =
                typeof single.cornerRadius === 'number'
                  ? Math.min(single.cornerRadius, rb.width / 2, rb.height / 2)
                  : single.roundness
                    ? Math.min(18, rb.width * 0.22, rb.height * 0.22)
                    : 0;
              const inset = Math.max(10, curR);
              const handlePt = {
                x: rb.x + Math.min(rb.width * 0.42, inset),
                y: rb.y + Math.min(rb.height * 0.42, inset),
              };
              const rotHandlePt = single.angle
                ? rotatePoint(handlePt, { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 }, single.angle)
                : handlePt;
              ctx.save();
              ctx.fillStyle = '#ffffff';
              ctx.strokeStyle = '#3b82f6';
              ctx.lineWidth = 2 / camera.zoom;
              ctx.beginPath();
              ctx.arc(rotHandlePt.x, rotHandlePt.y, 4.5 / camera.zoom, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          } else if (single.type === 'star') {
            const rb = normalizeRect(single.x, single.y, single.width, single.height);
            const starVerts = getStarVertices(
              rb.x,
              rb.y,
              rb.width,
              rb.height,
              single.polygonSides ?? 5,
              single.starInnerRatio ?? 0.45,
            );
            if (starVerts.length > 1) {
              const innerPt = single.angle
                ? rotatePoint(
                    starVerts[1],
                    { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 },
                    single.angle,
                  )
                : starVerts[1];
              ctx.save();
              ctx.fillStyle = '#f59e0b';
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6 / camera.zoom;
              const dr = 5 / camera.zoom;
              ctx.beginPath();
              ctx.moveTo(innerPt.x, innerPt.y - dr);
              ctx.lineTo(innerPt.x + dr, innerPt.y);
              ctx.lineTo(innerPt.x, innerPt.y + dr);
              ctx.lineTo(innerPt.x - dr, innerPt.y);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          } else if (single.type === 'arc') {
            const rb = normalizeRect(single.x, single.y, single.width, single.height);
            const cxArc = rb.x + rb.width / 2;
            const cyArc = rb.y + rb.height / 2;
            const rx = Math.max(2, rb.width / 2);
            const ry = Math.max(2, rb.height / 2);
            for (const angDeg of [single.startAngle ?? -45, single.endAngle ?? 225]) {
              const rad = (angDeg * Math.PI) / 180;
              const rawPt = { x: cxArc + Math.cos(rad) * rx, y: cyArc + Math.sin(rad) * ry };
              const pt = single.angle
                ? rotatePoint(rawPt, { x: cxArc, y: cyArc }, single.angle)
                : rawPt;
              ctx.save();
              ctx.fillStyle = '#06b6d4';
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.8 / camera.zoom;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 4.8 / camera.zoom, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // Linear vertex & ghost midpoint handles for lines / arrows
        if ((single.type === 'arrow' || single.type === 'line') && !single.locked) {
          const absPts = getAbsolutePoints(single);
          const ghostMids = getLinearGhostMidpoints(single);

          ctx.setLineDash([]);
          for (const m of ghostMids) {
            ctx.fillStyle = 'rgba(105, 101, 219, 0.35)';
            ctx.strokeStyle = '#6965db';
            ctx.lineWidth = 1.2 / camera.zoom;
            ctx.beginPath();
            ctx.arc(m.point.x, m.point.y, 4.5 / camera.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          for (const pt of absPts) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#6965db';
            ctx.lineWidth = 2 / camera.zoom;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 5.5 / camera.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Callout tail handle
        if (single.type === 'callout' && !single.locked) {
          const box = getElementUnrotatedBounds(single);
          const relTail = single.tailPoint ?? { x: box.width * 0.22, y: box.height + 34 };
          const absTail = { x: single.x + relTail.x, y: single.y + relTail.y };
          const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          const tip = single.angle ? rotatePoint(absTail, center, single.angle) : absTail;
          ctx.save();
          ctx.fillStyle = '#f59e0b';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2 / camera.zoom;
          const r = 6 / camera.zoom;
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y - r);
          ctx.lineTo(tip.x + r, tip.y);
          ctx.lineTo(tip.x, tip.y + r);
          ctx.lineTo(tip.x - r, tip.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Bezier anchors & tangent handles
        if (single.type === 'bezier' && single.bezierNodes && !single.locked) {
          ctx.save();
          ctx.setLineDash([]);
          for (const node of single.bezierNodes) {
            const ax = single.x + node.x;
            const ay = single.y + node.y;
            if (node.inX !== 0 || node.inY !== 0) {
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 1.2 / camera.zoom;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(ax + node.inX, ay + node.inY);
              ctx.stroke();
              ctx.fillStyle = '#6366f1';
              ctx.beginPath();
              ctx.arc(ax + node.inX, ay + node.inY, 4 / camera.zoom, 0, Math.PI * 2);
              ctx.fill();
            }
            if (node.outX !== 0 || node.outY !== 0) {
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 1.2 / camera.zoom;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(ax + node.outX, ay + node.outY);
              ctx.stroke();
              ctx.fillStyle = '#6366f1';
              ctx.beginPath();
              ctx.arc(ax + node.outX, ay + node.outY, 4 / camera.zoom, 0, Math.PI * 2);
              ctx.fill();
            }
            const s = 4 / camera.zoom;
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#6965db';
            ctx.lineWidth = 1.8 / camera.zoom;
            ctx.fillRect(ax - s, ay - s, s * 2, s * 2);
            ctx.strokeRect(ax - s, ay - s, s * 2, s * 2);
          }
          ctx.restore();
        }

        // Angle readout badge if rotated
        if (single.angle) {
          const deg = Math.round(((single.angle * 180) / Math.PI) % 360);
          drawBadge(
            ctx,
            groupBounds.x + groupBounds.width / 2,
            groupBounds.y - 34 / camera.zoom,
            `${deg}°`,
            '#1e293b',
            '#ffffff',
            camera.zoom,
          );
        }

        // Locked badge
        if (single.locked) {
          drawBadge(
            ctx,
            groupBounds.x + groupBounds.width / 2,
            groupBounds.y + groupBounds.height + 10 / camera.zoom,
            'Zablokowany',
            '#475569',
            '#ffffff',
            camera.zoom,
          );
        }
      }
    }
  }

  // Marquee selection box
  if (input.marqueeBox) {
    ctx.setLineDash([]);
    ctx.fillStyle = palette.selectionFill;
    ctx.strokeStyle = palette.selectionStroke;
    ctx.lineWidth = 1.2 / camera.zoom;
    ctx.fillRect(
      input.marqueeBox.x,
      input.marqueeBox.y,
      input.marqueeBox.width,
      input.marqueeBox.height,
    );
    ctx.strokeRect(
      input.marqueeBox.x,
      input.marqueeBox.y,
      input.marqueeBox.width,
      input.marqueeBox.height,
    );
  }

  // Lasso selection polygon
  if (input.lassoPoints && input.lassoPoints.length > 1) {
    ctx.save();
    ctx.fillStyle = 'rgba(105, 101, 219, 0.12)';
    ctx.strokeStyle = '#6965db';
    ctx.lineWidth = 1.6 / camera.zoom;
    ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
    ctx.beginPath();
    input.lassoPoints.forEach((p, idx) =>
      idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Knife cut blade line
  if (input.knifeLine) {
    const [ka, kb] = input.knifeLine;
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.2 / camera.zoom;
    ctx.setLineDash([6 / camera.zoom, 4 / camera.zoom]);
    ctx.beginPath();
    ctx.moveTo(ka.x, ka.y);
    ctx.lineTo(kb.x, kb.y);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.setLineDash([]);
    for (const pt of [ka, kb]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4 / camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ruler / Measure readout overlay
  if (input.measureOverlay) {
    const { start, end, dx, dy, distance, angleDeg } = input.measureOverlay;
    ctx.save();
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2 / camera.zoom;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();

    // Reference triangle legs ΔX / ΔY
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.38)';
    ctx.lineWidth = 1 / camera.zoom;
    ctx.setLineDash([4 / camera.zoom, 3 / camera.zoom]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = '#0ea5e9';
    for (const pt of [start, end]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4 / camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }

    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2 - 26 / camera.zoom;
    drawBadge(
      ctx,
      midX,
      midY,
      `${Math.round(distance)} px · ΔX ${Math.round(dx)} · ΔY ${Math.round(dy)} · ${angleDeg.toFixed(1)}°`,
      '#0284c7',
      '#ffffff',
      camera.zoom,
    );
    ctx.restore();
  }

  // Eyedropper color loupe swatch
  if (input.eyedropperPreview) {
    const { point, color } = input.eyedropperPreview;
    ctx.save();
    ctx.translate(point.x + 18 / camera.zoom, point.y - 18 / camera.zoom);
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawBadge(
      ctx,
      point.x + 18 / camera.zoom,
      point.y + 4 / camera.zoom,
      color.toUpperCase(),
      '#0f172a',
      '#ffffff',
      camera.zoom,
    );
  }

  // Prototype transition links overlay
  const showPrototypes =
    input.showPrototypeLinks !== false &&
    input.allElements.some((e) => !e.isDeleted && Boolean(e.prototypeLink?.targetFrameId));
  if (showPrototypes) {
    const byId = new Map(input.allElements.map((e) => [e.id, e]));
    ctx.save();
    for (const el of input.allElements) {
      if (el.isDeleted || !el.prototypeLink?.targetFrameId) continue;
      const target = byId.get(el.prototypeLink.targetFrameId);
      if (!target || target.isDeleted) continue;
      const sb = getElementBounds(el);
      const tb = getElementBounds(target);
      const sx = sb.x + sb.width;
      const sy = sb.y + sb.height / 2;
      const tx = tb.x;
      const ty = tb.y + tb.height / 2;
      const ctrl = Math.max(40, Math.abs(tx - sx) * 0.45);

      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2 / camera.zoom;
      ctx.setLineDash([6 / camera.zoom, 4 / camera.zoom]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + ctrl, sy, tx - ctrl, ty, tx, ty);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(sx, sy, 4 / camera.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tx, ty, 5 / camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Figma Alt-Hover Redline measurement guides
  if (input.redlineOverlay && input.redlineOverlay.segments.length > 0) {
    ctx.save();
    if (input.redlineOverlay.targetBox) {
      const tb = input.redlineOverlay.targetBox;
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 1.2 / camera.zoom;
      ctx.setLineDash([4 / camera.zoom, 3 / camera.zoom]);
      ctx.strokeRect(tb.x, tb.y, tb.width, tb.height);
    }

    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 1.6 / camera.zoom;
    ctx.setLineDash([]);
    for (const seg of input.redlineOverlay.segments) {
      ctx.beginPath();
      ctx.moveTo(seg.startX, seg.startY);
      ctx.lineTo(seg.endX, seg.endY);
      ctx.stroke();

      // End ticks
      const tick = 4 / camera.zoom;
      ctx.beginPath();
      if (seg.axis === 'x') {
        ctx.moveTo(seg.startX, seg.startY - tick);
        ctx.lineTo(seg.startX, seg.startY + tick);
        ctx.moveTo(seg.endX, seg.endY - tick);
        ctx.lineTo(seg.endX, seg.endY + tick);
      } else {
        ctx.moveTo(seg.startX - tick, seg.startY);
        ctx.lineTo(seg.startX + tick, seg.startY);
        ctx.moveTo(seg.endX - tick, seg.endY);
        ctx.lineTo(seg.endX + tick, seg.endY);
      }
      ctx.stroke();

      const mx = (seg.startX + seg.endX) / 2;
      const my = (seg.startY + seg.endY) / 2;
      drawBadge(ctx, mx, my - 10 / camera.zoom, seg.label, '#f43f5e', '#ffffff', camera.zoom);
    }
    ctx.restore();
  }

  // Smart snap guides + gap labels
  if (input.snapGuides.length > 0) {
    ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);
    ctx.strokeStyle = palette.snapGuide;
    ctx.lineWidth = 1.2 / camera.zoom;
    for (const guide of input.snapGuides) {
      ctx.beginPath();
      if (guide.axis === 'x') {
        ctx.moveTo(guide.position, guide.start);
        ctx.lineTo(guide.position, guide.end);
      } else {
        ctx.moveTo(guide.start, guide.position);
        ctx.lineTo(guide.end, guide.position);
      }
      ctx.stroke();
      if (guide.label) {
        const mx = guide.axis === 'x' ? guide.position : (guide.start + guide.end) / 2;
        const my = guide.axis === 'y' ? guide.position : (guide.start + guide.end) / 2;
        drawBadge(ctx, mx, my - 10 / camera.zoom, guide.label, palette.snapGuide, '#ffffff', camera.zoom);
      }
    }
  }

  // Smart Block port snap rings
  if (input.smartPortsHint && input.smartPortsHint.length > 0) {
    ctx.setLineDash([]);
    for (const p of input.smartPortsHint) {
      ctx.beginPath();
      ctx.arc(p.point.x, p.point.y, (p.active ? 7 : 4.5) / camera.zoom, 0, Math.PI * 2);
      ctx.fillStyle = p.active ? '#10b981' : 'rgba(16, 185, 129, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6 / camera.zoom;
      ctx.stroke();
    }
  }

  // Eraser glowing trail & marked-for-deletion halos
  if (input.pendingEraseIds && input.pendingEraseIds.length > 0) {
    ctx.setLineDash([5 / camera.zoom, 3 / camera.zoom]);
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2 / camera.zoom;
    for (const pid of input.pendingEraseIds) {
      const target = input.allElements.find((e) => e.id === pid);
      if (!target) continue;
      const tb = getElementBounds(target);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
      ctx.fillRect(tb.x - 4, tb.y - 4, tb.width + 8, tb.height + 8);
      ctx.strokeRect(tb.x - 4, tb.y - 4, tb.width + 8, tb.height + 8);
    }
  }
  if (input.eraserTrail && input.eraserTrail.length > 1) {
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.42)';
    ctx.lineWidth = 14 / camera.zoom;
    ctx.beginPath();
    input.eraserTrail.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  // Laser pointer fading trail
  if (input.laserTrail.length > 1) {
    const now = Date.now();
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    for (let i = 1; i < input.laserTrail.length; i++) {
      const p0 = input.laserTrail[i - 1];
      const p1 = input.laserTrail[i];
      const age = now - p1.timestamp;
      if (age > 1100) continue;
      const alpha = Math.max(0, 1 - age / 1100);
      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
      ctx.lineWidth = (4.5 * alpha + 1) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }

  // Remote collaborator cursors
  for (const collab of input.collaborators) {
    if (!collab.cursor) continue;
    drawCollaboratorCursor(
      ctx,
      collab.cursor,
      collab.name,
      collab.color,
      camera.zoom,
    );
  }

  ctx.restore();
}

function drawCollaboratorCursor(
  ctx: CanvasRenderingContext2D,
  cursor: Point,
  name: string,
  color: string,
  zoom: number,
): void {
  const s = 1 / zoom;
  ctx.save();
  ctx.translate(cursor.x, cursor.y);
  ctx.scale(s, s);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(14, 7);
  ctx.lineTo(7, 9);
  ctx.lineTo(5, 16);
  ctx.closePath();
  ctx.fill();

  ctx.font = '600 11px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(name).width + 12;
  ctx.beginPath();
  ctx.roundRect(10, 14, tw, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 16, 24);
  ctx.restore();
}

export function drawEqualGapSpacingGuides(
  ctx: CanvasRenderingContext2D,
  guides: EqualGapGuide[],
  zoom: number,
): void {
  if (guides.length === 0) return;
  ctx.save();
  ctx.strokeStyle = '#ec4899';
  ctx.fillStyle = '#ec4899';
  ctx.lineWidth = 1.25 / zoom;
  ctx.setLineDash([4 / zoom, 3 / zoom]);
  ctx.font = `600 ${Math.round(11 / zoom)}px "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const g of guides) {
    ctx.beginPath();
    ctx.moveTo(g.segmentAStart.x, g.segmentAStart.y);
    ctx.lineTo(g.segmentAEnd.x, g.segmentAEnd.y);
    ctx.moveTo(g.segmentBStart.x, g.segmentBStart.y);
    ctx.lineTo(g.segmentBEnd.x, g.segmentBEnd.y);
    ctx.stroke();

    const midAX = (g.segmentAStart.x + g.segmentAEnd.x) / 2;
    const midAY = (g.segmentAStart.y + g.segmentAEnd.y) / 2;
    const label = `${Math.round(g.gap)}px`;
    const padX = 5 / zoom;
    const boxW = Math.max(24 / zoom, label.length * (6.5 / zoom) + padX * 2);
    const boxH = 16 / zoom;

    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.roundRect(midAX - boxW / 2, midAY - boxH / 2, boxW, boxH, 4 / zoom);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, midAX, midAY);
  }
  ctx.restore();
}

export function drawConnectorCrossingJumps(
  ctx: CanvasRenderingContext2D,
  crossings: ConnectorCrossing[],
  zoom: number,
  bgColor = '#ffffff',
): void {
  if (crossings.length === 0) return;
  ctx.save();
  const radius = 5.5 / zoom;
  for (const c of crossings) {
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.arc(c.x, c.y, radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8 / zoom;
    ctx.beginPath();
    ctx.arc(c.x, c.y, radius, Math.PI, 0);
    ctx.stroke();
  }
  ctx.restore();
}
