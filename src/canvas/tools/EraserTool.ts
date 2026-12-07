import type {
  BaseElement,
  CanvasTool,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { generateElementId, generateSeed } from '../elements/BaseElement';
import { getPointsBounds } from '../geometry/Bounds';
import { sampleBezierSegments, simplifyPoints } from '../geometry/CurveGeometry';
import { findTopElementAt } from '../geometry/HitTest';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import { splitStrokeByEraser } from '../geometry/StrokeEngine';

const SPLITTABLE_STROKE_TYPES = new Set<BaseElement['type']>([
  'freedraw',
  'pencil',
  'pen',
  'brush',
  'marker',
  'calligraphy',
  'line',
  'arrow',
  'bezier',
]);

export class EraserTool implements CanvasTool {
  public readonly id = 'eraser';
  public readonly label = 'Eraser';
  public readonly shortcut = 'E';

  private ctx: ToolContext | null = null;
  private erasing = false;
  private trail: Point[] = [];
  private pendingDeleteIds = new Set<string>();
  private splitModified = false;

  activate(context: ToolContext): void {
    this.ctx = context;
    const mode = context.getAppState().currentStyle.eraserMode ?? 'whole';
    context.notifyStatus?.(
      mode === 'split'
        ? 'Gumka (Przecinanie linii): przeciągnij przez linię lub rysunek'
        : 'Gumka: przeciągnij po obiektach (Alt = precyzyjne wymazywanie fragmentu kreski)',
    );
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  private applyPartialStrokeErase(worldX: number, worldY: number): boolean {
    if (!this.ctx) return false;
    const zoom = this.ctx.getAppState().camera.zoom;
    const radius = Math.max(10, 14 / Math.max(0.4, zoom));
    const elements = this.ctx.getElements();
    let changed = false;
    const nextElements: BaseElement[] = [];

    for (const el of elements) {
      if (el.isDeleted || el.locked || !SPLITTABLE_STROKE_TYPES.has(el.type)) {
        nextElements.push(el);
        continue;
      }

      const rawAbsPts =
        el.type === 'bezier' && el.bezierNodes && el.bezierNodes.length >= 2
          ? sampleBezierSegments(el.x, el.y, el.bezierNodes, Boolean(el.closed), 10)
          : el.points && el.points.length >= 2
            ? getAbsolutePoints(el)
            : null;
      if (!rawAbsPts) {
        nextElements.push(el);
        continue;
      }

      // Densify sparse line/arrow segments so partial erase cleanly cuts at the eraser boundary
      const stepLen = Math.max(3, radius * 0.25);
      const absPts: Point[] = [];
      for (let i = 0; i < rawAbsPts.length; i++) {
        const cur = rawAbsPts[i];
        if (i === 0) {
          absPts.push(cur);
          continue;
        }
        const prev = rawAbsPts[i - 1];
        const segD = Math.hypot(cur.x - prev.x, cur.y - prev.y);
        if (segD > stepLen) {
          const steps = Math.ceil(segD / stepLen);
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            absPts.push({
              x: prev.x + (cur.x - prev.x) * t,
              y: prev.y + (cur.y - prev.y) * t,
              pressure:
                prev.pressure !== undefined && cur.pressure !== undefined
                  ? prev.pressure + (cur.pressure - prev.pressure) * t
                  : prev.pressure,
            });
          }
        }
        absPts.push(cur);
      }

      const segments = splitStrokeByEraser(absPts, { x: worldX, y: worldY }, radius);
      const removedAll = segments.length === 0;
      const splitMultiple = segments.length > 1;
      const trimmedSingle = segments.length === 1 && segments[0].length !== absPts.length;

      if (!removedAll && !splitMultiple && !trimmedSingle) {
        nextElements.push(el);
        continue;
      }

      changed = true;
      if (removedAll) {
        nextElements.push({ ...el, isDeleted: true, version: el.version + 1 });
        continue;
      }

      segments.forEach((rawSegPts, idx) => {
        const segPts =
          el.type === 'line' || el.type === 'arrow'
            ? simplifyPoints(rawSegPts, 0.5)
            : rawSegPts;
        const origin = segPts[0];
        const b = getPointsBounds(segPts);
        if (el.type === 'bezier') {
          nextElements.push({
            ...el,
            id: idx === 0 ? el.id : generateElementId(),
            type: 'freedraw',
            seed: idx === 0 ? el.seed : generateSeed(),
            x: origin.x,
            y: origin.y,
            width: b.width,
            height: b.height,
            bezierNodes: undefined,
            closed: false,
            points: segPts.map((pt) => ({
              x: pt.x - origin.x,
              y: pt.y - origin.y,
              pressure: pt.pressure ?? 0.55,
            })),
            version: el.version + 1,
          });
          return;
        }
        nextElements.push({
          ...el,
          id: idx === 0 ? el.id : generateElementId(),
          seed: idx === 0 ? el.seed : generateSeed(),
          x: origin.x,
          y: origin.y,
          width: b.width,
          height: b.height,
          startBinding: idx === 0 ? el.startBinding : null,
          endBinding: idx === segments.length - 1 ? el.endBinding : null,
          startArrowhead: el.type === 'arrow' && idx > 0 ? 'none' : el.startArrowhead,
          endArrowhead: el.type === 'arrow' && idx < segments.length - 1 ? 'none' : el.endArrowhead,
          points: segPts.map((pt) => ({
            x: pt.x - origin.x,
            y: pt.y - origin.y,
            pressure: pt.pressure,
          })),
          version: el.version + 1,
        });
      });
    }

    if (changed) {
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: nextElements,
        recordHistory: !this.splitModified,
      });
      this.splitModified = true;
    }
    return changed;
  }

  private sampleWholeMark(worldX: number, worldY: number): void {
    if (!this.ctx) return;
    const elements = this.ctx.getElements();
    const hit = findTopElementAt(
      elements,
      { x: worldX, y: worldY },
      this.ctx.getAppState().camera.zoom,
    );
    if (hit && !hit.locked && !this.pendingDeleteIds.has(hit.id)) {
      this.pendingDeleteIds.add(hit.id);
    }
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.erasing = true;
    this.splitModified = false;
    this.pendingDeleteIds.clear();
    this.trail = [{ x: event.worldX, y: event.worldY }];

    const useSplit =
      event.altKey || (this.ctx.getAppState().currentStyle.eraserMode ?? 'whole') === 'split';
    if (useSplit) {
      if (!this.applyPartialStrokeErase(event.worldX, event.worldY)) {
        this.sampleWholeMark(event.worldX, event.worldY);
      }
    } else {
      this.sampleWholeMark(event.worldX, event.worldY);
    }
    this.ctx.setEraserTrail?.(this.trail, Array.from(this.pendingDeleteIds));
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.erasing) return;
    const prev = this.trail[this.trail.length - 1] ?? { x: event.worldX, y: event.worldY };
    const cur = { x: event.worldX, y: event.worldY };
    this.trail.push(cur);
    if (this.trail.length > 36) this.trail.shift();

    const useSplit =
      event.altKey || (this.ctx.getAppState().currentStyle.eraserMode ?? 'whole') === 'split';
    const zoom = this.ctx.getAppState().camera.zoom;
    const stepSize = Math.max(4, (14 / Math.max(0.4, zoom)) * 0.45);
    const segLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const steps = Math.max(1, Math.min(24, Math.ceil(segLen / stepSize)));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = prev.x + (cur.x - prev.x) * t;
      const sy = prev.y + (cur.y - prev.y) * t;
      if (useSplit) {
        this.applyPartialStrokeErase(sx, sy);
      } else {
        this.sampleWholeMark(sx, sy);
      }
    }
    this.ctx.setEraserTrail?.([...this.trail], Array.from(this.pendingDeleteIds));
  }

  onPointerUp(): void {
    if (!this.ctx) return;
    const idsToDelete = Array.from(this.pendingDeleteIds);
    this.erasing = false;
    this.trail = [];
    this.pendingDeleteIds.clear();
    this.ctx.setEraserTrail?.(null, []);

    if (idsToDelete.length > 0) {
      this.ctx.deleteElements(idsToDelete);
      this.ctx.notifyStatus?.(`Wymazano ${idsToDelete.length} obiektów`);
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.erasing = false;
    this.trail = [];
    this.pendingDeleteIds.clear();
    this.splitModified = false;
    this.ctx?.setEraserTrail?.(null, []);
  }
}
