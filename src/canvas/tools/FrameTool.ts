import type {
  BaseElement,
  CanvasTool,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { createFrameElement } from '../elements/FrameElement';
import { normalizeElement } from '../elements/ElementFactory';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';

export class FrameTool implements CanvasTool {
  public readonly id = 'frame';
  public readonly label = 'Frame';
  public readonly shortcut = 'F';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;
  private draft: BaseElement | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Ramka: przeciągnij obszar (Shift = format 16:9, automatycznie łapie elementy)');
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
    const frameNum =
      this.ctx.getElements().filter((e) => !e.isDeleted && e.type === 'frame').length + 1;
    const x = this.snapVal(event.worldX);
    const y = this.snapVal(event.worldY);
    this.start = { x, y };
    this.draft = createFrameElement({
      type: 'frame',
      x,
      y,
      width: 0,
      height: 0,
      name: `Frame ${frameNum}`,
      text: `Frame ${frameNum}`,
    });
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start || !this.draft) return;
    const dx = this.snapVal(event.worldX) - this.start.x;
    let dy = this.snapVal(event.worldY) - this.start.y;
    if (event.shiftKey) {
      const signY = dy >= 0 ? 1 : -1;
      dy = signY * (Math.abs(dx) * 9) / 16;
    }
    this.draft = {
      ...this.draft,
      width: dx,
      height: dy,
    };
    this.ctx.setPreviewElement(this.draft);
    this.ctx.notifyStatus?.(
      `Ramka: ${Math.round(Math.abs(dx))} × ${Math.round(Math.abs(dy))} px${event.shiftKey ? ' (16:9)' : ''}`,
    );
  }

  onPointerUp(): void {
    if (!this.ctx || !this.draft) return;
    let normalized = normalizeElement(this.draft);
    this.ctx.setPreviewElement(null);
    this.draft = null;
    this.start = null;

    if (normalized.width < 12 && normalized.height < 12) {
      normalized = { ...normalized, width: 420, height: 240 };
    }

    const frameId = this.ctx.createElement(normalized);

    const fb = getElementBounds(normalized);
    let capturedCount = 0;
    for (const el of this.ctx.getElements()) {
      if (el.isDeleted || el.id === frameId || el.type === 'frame' || el.locked || el.frameId) {
        continue;
      }
      const c = boundsCenter(getElementBounds(el));
      if (c.x >= fb.x && c.x <= fb.x + fb.width && c.y >= fb.y && c.y <= fb.y + fb.height) {
        this.ctx.updateElement(el.id, { frameId }, false);
        capturedCount += 1;
      }
    }

    this.ctx.setSelection([frameId]);
    if (capturedCount > 0) {
      this.ctx.notifyStatus?.(`Utworzono ramkę i przypisano ${capturedCount} elementów`);
    }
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
  }
}
