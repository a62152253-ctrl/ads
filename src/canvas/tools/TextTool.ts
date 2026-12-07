import type {
  BaseElement,
  CanvasTool,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { createElement, normalizeElement } from '../elements/ElementFactory';
import { findTopElementAt } from '../geometry/HitTest';

const TEXT_CONTAINER_TYPES = new Set<BaseElement['type']>([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'polygon',
  'star',
  'callout',
  'custom',
  'note',
]);

export class TextTool implements CanvasTool {
  public readonly id = 'text';
  public readonly label = 'Text';
  public readonly shortcut = 'T';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;
  private draft: BaseElement | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Tekst: kliknij na płótnie, przeciągnij blok tekstu lub kliknij kształt');
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.start = { x: event.worldX, y: event.worldY };
    this.draft = createElement(
      {
        type: 'text',
        x: event.worldX,
        y: event.worldY,
        width: 0,
        height: 0,
        text: '',
      },
      this.ctx.getAppState().currentStyle,
    );
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start || !this.draft) return;
    const dx = event.worldX - this.start.x;
    const dy = event.worldY - this.start.y;
    if (Math.hypot(dx, dy) > 8) {
      this.draft = {
        ...this.draft,
        width: dx,
        height: dy,
      };
      this.ctx.setPreviewElement(this.draft);
    }
  }

  onPointerUp(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start || !this.draft) return;
    const norm = normalizeElement(this.draft);
    const zoom = this.ctx.getAppState().camera.zoom;
    this.ctx.setPreviewElement(null);
    this.draft = null;
    this.start = null;

    if (norm.width < 24) {
      const hit = findTopElementAt(
        this.ctx.getElements(),
        { x: event.worldX, y: event.worldY },
        zoom,
      );
      if (hit && !hit.locked && TEXT_CONTAINER_TYPES.has(hit.type)) {
        this.ctx.setSelection([hit.id]);
        this.ctx.openTextEditor(hit.id);
        return;
      }
      const id = this.ctx.createElement({
        type: 'text',
        x: event.worldX,
        y: event.worldY,
        text: '',
      });
      this.ctx.setSelection([id]);
      this.ctx.openTextEditor(id);
      return;
    }

    const boxId = this.ctx.createElement({
      ...norm,
      width: Math.max(120, norm.width),
      height: Math.max(36, norm.height),
      text: '',
    });
    this.ctx.setSelection([boxId]);
    this.ctx.openTextEditor(boxId);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.start = null;
    this.draft = null;
    this.ctx?.setPreviewElement(null);
  }
}
