import type {
  BaseElement,
  CanvasTool,
  ElementType,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { createFreehandElement } from '../elements/FreehandElement';
import { createLinearElement } from '../elements/LinearElement';
import { createShapeElement } from '../elements/ShapeElement';
import { getPointsBounds } from '../geometry/Bounds';
import { simplifyPoints } from '../geometry/CurveGeometry';
import {
  computeVelocityPressures,
  recognizeGeometricShape,
  smoothCatmullRom,
  type TimestampedPoint,
} from '../geometry/StrokeEngine';

export class FreehandTool implements CanvasTool {
  public readonly id: Extract<
    ElementType,
    'freedraw' | 'pencil' | 'pen' | 'brush' | 'marker' | 'calligraphy' | 'spray'
  >;
  public readonly label: string;
  public readonly shortcut?: string;

  private ctx: ToolContext | null = null;
  private rawPoints: TimestampedPoint[] = [];
  private draft: BaseElement | null = null;
  private spraySeed = 1337;
  private lastShiftHeld = false;

  constructor(
    id: Extract<
      ElementType,
      'freedraw' | 'pencil' | 'pen' | 'brush' | 'marker' | 'calligraphy' | 'spray'
    >,
    label: string,
    shortcut?: string,
  ) {
    this.id = id;
    this.label = label;
    this.shortcut = shortcut;
  }

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.(
      `${this.label}: rysuj swobodnie (Shift przy puszczeniu = Auto-kształt)`,
    );
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  private appendSprayBurst(cx: number, cy: number, radius: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spraySeed = (this.spraySeed * 1664525 + 1013904223) >>> 0;
      const a = (this.spraySeed / 4294967296) * Math.PI * 2;
      this.spraySeed = (this.spraySeed * 1664525 + 1013904223) >>> 0;
      const r = Math.sqrt(this.spraySeed / 4294967296) * radius;
      this.spraySeed = (this.spraySeed * 1664525 + 1013904223) >>> 0;
      const dotScale = 0.35 + (this.spraySeed / 4294967296) * 0.85;
      this.rawPoints.push({
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a) * r,
        pressure: dotScale,
        t: Date.now(),
      });
    }
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const style = this.ctx.getAppState().currentStyle;
    this.lastShiftHeld = event.shiftKey;

    if (this.id === 'spray') {
      this.spraySeed = (Date.now() & 0xffffff) + 17;
      this.rawPoints = [];
      const spread = Math.max(10, style.sprayRadius ?? Math.max(14, style.strokeWidth * 6));
      this.appendSprayBurst(event.worldX, event.worldY, spread, 18);
      const origin = this.rawPoints[0];
      this.draft = createFreehandElement(
        {
          type: 'spray',
          x: origin.x,
          y: origin.y,
          points: this.rawPoints.map((pt) => ({
            x: pt.x - origin.x,
            y: pt.y - origin.y,
            pressure: pt.pressure,
          })),
        },
        style,
      );
      this.ctx.setPreviewElement(this.draft);
      return;
    }

    const p: TimestampedPoint = {
      x: event.worldX,
      y: event.worldY,
      pressure: event.pressure || 0.5,
      t: Date.now(),
    };
    this.rawPoints = [p];
    this.draft = createFreehandElement(
      {
        type: this.id,
        x: p.x,
        y: p.y,
        points: [{ x: 0, y: 0, pressure: p.pressure }],
      },
      style,
    );
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.draft) return;
    this.lastShiftHeld = event.shiftKey;
    const style = this.ctx.getAppState().currentStyle;

    if (this.id === 'spray') {
      const spread = Math.max(10, style.sprayRadius ?? Math.max(14, this.draft.strokeWidth * 6));
      this.appendSprayBurst(event.worldX, event.worldY, spread, 10);
      const origin = this.rawPoints[0];
      this.draft = {
        ...this.draft,
        points: this.rawPoints.map((pt) => ({
          x: pt.x - origin.x,
          y: pt.y - origin.y,
          pressure: pt.pressure,
        })),
      };
      this.ctx.setPreviewElement(this.draft);
      return;
    }

    const prev = this.rawPoints[this.rawPoints.length - 1];
    const stabilizer = Math.max(0, Math.min(0.65, ((style.freehandSmoothing ?? 1.25) - 0.8) * 0.28));
    const smoothX = prev && stabilizer > 0.05 ? prev.x * stabilizer + event.worldX * (1 - stabilizer) : event.worldX;
    const smoothY = prev && stabilizer > 0.05 ? prev.y * stabilizer + event.worldY * (1 - stabilizer) : event.worldY;
    const p: TimestampedPoint = {
      x: smoothX,
      y: smoothY,
      pressure: event.pressure || 0.5,
      t: Date.now(),
    };
    this.rawPoints.push(p);
    const origin = this.rawPoints[0];
    this.draft = {
      ...this.draft,
      points: this.rawPoints.map((pt) => ({
        x: pt.x - origin.x,
        y: pt.y - origin.y,
        pressure: pt.pressure,
      })),
    };
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerUp(): void {
    if (!this.ctx || !this.draft) return;
    const style = this.ctx.getAppState().currentStyle;
    const shouldAutoShape =
      this.id !== 'spray'
      && this.id !== 'marker'
      && (style.autoShapeDraw || this.lastShiftHeld);

    const rawSnapshot = [...this.rawPoints];
    const draftSnapshot = this.draft;

    this.ctx.setPreviewElement(null);
    this.rawPoints = [];
    this.draft = null;

    if (shouldAutoShape) {
      const recognized = recognizeGeometricShape(rawSnapshot);
      if (recognized) {
        if (recognized.type === 'line' && recognized.points) {
          const lineEl = createLinearElement(
            {
              type: 'line',
              x: recognized.x,
              y: recognized.y,
              width: recognized.width,
              height: recognized.height,
              points: recognized.points,
              startArrowhead: 'none',
              endArrowhead: 'none',
            },
            style,
          );
          const id = this.ctx.createElement(lineEl);
          this.ctx.setSelection([id]);
          this.ctx.notifyStatus?.('Auto-kształt: rozpoznano linię');
          return;
        }
        const shapeEl = createShapeElement(
          {
            type: recognized.type,
            x: recognized.x,
            y: recognized.y,
            width: recognized.width,
            height: recognized.height,
          },
          style,
        );
        const id = this.ctx.createElement(shapeEl);
        this.ctx.setSelection([id]);
        this.ctx.notifyStatus?.(`Auto-kształt: rozpoznano ${recognized.type}`);
        return;
      }
    }

    if (this.id === 'spray') {
      const origin = rawSnapshot[0];
      const bounds = getPointsBounds(rawSnapshot);
      this.ctx.createElement({
        ...draftSnapshot,
        x: origin.x,
        y: origin.y,
        width: bounds.width,
        height: bounds.height,
        points: rawSnapshot.map((pt) => ({
          x: pt.x - origin.x,
          y: pt.y - origin.y,
          pressure: pt.pressure,
        })),
      });
      return;
    }

    const withVelocity = computeVelocityPressures(
      rawSnapshot,
      this.id === 'calligraphy' ? 0.65 : this.id === 'brush' ? 0.72 : 0.52,
    );
    const smoothing = style.freehandSmoothing ?? 1.25;
    const simplified =
      this.id === 'pencil'
        ? simplifyPoints(withVelocity, Math.max(0.4, smoothing * 0.45))
        : simplifyPoints(withVelocity, Math.max(0.7, smoothing));
    const finalPoints: Point[] =
      smoothing >= 1.0 && simplified.length >= 3 && this.id !== 'pencil'
        ? smoothCatmullRom(simplified, smoothing >= 2.0 ? 3 : 2)
        : simplified;

    const origin = finalPoints[0];
    const bounds = getPointsBounds(finalPoints);

    const finalEl: BaseElement = {
      ...draftSnapshot,
      x: origin.x,
      y: origin.y,
      width: bounds.width,
      height: bounds.height,
      points: finalPoints.map((pt) => ({
        x: pt.x - origin.x,
        y: pt.y - origin.y,
        pressure: pt.pressure,
      })),
    };

    this.ctx.createElement(finalEl);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.rawPoints = [];
    this.draft = null;
    this.lastShiftHeld = false;
    this.ctx?.setPreviewElement(null);
  }
}
