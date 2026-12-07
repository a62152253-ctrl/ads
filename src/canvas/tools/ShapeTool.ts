import type {
  BaseElement,
  CanvasTool,
  ElementType,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { computeObjectSnapping } from '../editing/SnappingEngine';
import { createElement, normalizeElement } from '../elements/ElementFactory';
import { normalizeRect } from '../geometry/Bounds';

export class ShapeTool implements CanvasTool {
  public readonly id: ElementType;
  public readonly label: string;
  public readonly shortcut?: string;

  private ctx: ToolContext | null = null;
  private start: Point | null = null;
  private draft: BaseElement | null = null;

  constructor(id: ElementType, label: string, shortcut?: string) {
    this.id = id;
    this.label = label;
    this.shortcut = shortcut;
  }

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.(
      `${this.label}: przeciągnij lub kliknij (Shift = 1:1, Alt = od środka)`,
    );
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  private snapVal(v: number): number {
    const state = this.ctx?.getAppState();
    if (!state?.gridEnabled) return v;
    return Math.round(v / state.gridSize) * state.gridSize;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const x = this.snapVal(event.worldX);
    const y = this.snapVal(event.worldY);
    this.start = { x, y };
    this.draft = createElement(
      { type: this.id, x, y, width: 0, height: 0 },
      this.ctx.getAppState().currentStyle,
    );
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start || !this.draft) return;
    const state = this.ctx.getAppState();
    const curX = this.snapVal(event.worldX);
    const curY = this.snapVal(event.worldY);

    let x = this.start.x;
    let y = this.start.y;
    let w = curX - this.start.x;
    let h = curY - this.start.y;

    if (event.shiftKey) {
      const size = Math.max(Math.abs(w), Math.abs(h));
      w = w >= 0 ? size : -size;
      h = h >= 0 ? size : -size;
    }

    if (event.altKey) {
      x = this.start.x - w;
      y = this.start.y - h;
      w = w * 2;
      h = h * 2;
    }

    if (state.snapToObjects && !state.gridEnabled && Math.abs(w) > 12 && Math.abs(h) > 12) {
      const norm = normalizeRect(x, y, w, h);
      const snap = computeObjectSnapping(norm, this.ctx.getElements());
      if (snap.guides.length > 0) {
        if (!event.altKey) {
          if (w >= 0) w += snap.dx;
          else x += snap.dx;
          if (h >= 0) h += snap.dy;
          else y += snap.dy;
        }
        this.ctx.setSnapGuidesOverlay?.(snap.guides);
      } else {
        this.ctx.setSnapGuidesOverlay?.(null);
      }
    } else {
      this.ctx.setSnapGuidesOverlay?.(null);
    }

    this.draft = { ...this.draft, x, y, width: w, height: h };
    this.ctx.setPreviewElement(this.draft);
    this.ctx.notifyStatus?.(
      `${this.label}: ${Math.round(Math.abs(w))} × ${Math.round(Math.abs(h))} px`,
    );
  }

  private resolveClickStepLabel(): string {
    if (!this.ctx) return '1';
    const preset = this.ctx.getAppState().currentStyle.stepPreset ?? 'number';
    if (preset === 'number') {
      let maxStep = 0;
      for (const el of this.ctx.getElements()) {
        if (!el.isDeleted && el.type === 'step') {
          const n = parseInt(String(el.text ?? '0'), 10);
          if (Number.isFinite(n) && n > maxStep) maxStep = n;
        }
      }
      return String(maxStep + 1);
    }
    if (preset === 'check') return '✓';
    if (preset === 'cross') return '✕';
    if (preset === 'warn') return '!';
    return '★';
  }

  onPointerUp(): void {
    if (!this.ctx || !this.draft) return;
    const normalized = normalizeElement(this.draft);
    this.ctx.setPreviewElement(null);
    this.ctx.setSnapGuidesOverlay?.(null);
    this.draft = null;
    this.start = null;

    if (normalized.width < 6 && normalized.height < 6) {
      let createdInput: Parameters<ToolContext['createElement']>[0] | null = null;
      if (this.id === 'step') {
        const size = 38;
        createdInput = {
          ...normalized,
          x: normalized.x - size / 2,
          y: normalized.y - size / 2,
          width: size,
          height: size,
          text: this.resolveClickStepLabel(),
        };
      } else if (this.id === 'tape') {
        createdInput = { ...normalized, width: 190, height: 36 };
      } else if (this.id === 'redact') {
        createdInput = { ...normalized, width: 180, height: 42 };
      } else if (this.id === 'callout') {
        createdInput = {
          ...normalized,
          width: 196,
          height: 94,
          tailPoint: { x: 42, y: 128 },
        };
      } else if (
        this.id === 'polygon'
        || this.id === 'star'
        || this.id === 'arc'
        || this.id === 'custom'
      ) {
        createdInput = {
          ...normalized,
          x: normalized.x - 56,
          y: normalized.y - 56,
          width: 112,
          height: 112,
        };
      } else if (
        this.id === 'rectangle'
        || this.id === 'diamond'
        || this.id === 'ellipse'
        || this.id === 'triangle'
      ) {
        createdInput = {
          ...normalized,
          x: normalized.x - 68,
          y: normalized.y - 44,
          width: 136,
          height: 88,
        };
      }

      if (!createdInput) return;
      const clickId = this.ctx.createElement(createdInput);
      this.ctx.setSelection([clickId]);
      if (!this.ctx.getAppState().toolLocked) {
        this.ctx.setAppState({ activeTool: 'select' });
      }
      return;
    }

    if (this.id === 'step') {
      normalized.text = this.resolveClickStepLabel();
    }

    const id = this.ctx.createElement(normalized);
    this.ctx.setSelection([id]);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.draft = null;
    this.start = null;
    this.ctx?.setPreviewElement(null);
    this.ctx?.setSnapGuidesOverlay?.(null);
  }
}
