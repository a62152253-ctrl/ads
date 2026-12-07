import type { CanvasTool, ToolContext, ToolPointerEvent } from '../core/types';
import { findTopElementAt } from '../geometry/HitTest';

export class ImageTool implements CanvasTool {
  public readonly id = 'image';
  public readonly label = 'Image';
  public readonly shortcut = 'I';

  private ctx: ToolContext | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.ctx.openImagePicker(event.worldX, event.worldY);
  }

  onPointerMove(): void {}
  onPointerUp(): void {}
  onKeyDown(): void {}
  cancel(): void {}
}

export class CropTool implements CanvasTool {
  public readonly id = 'crop';
  public readonly label = 'Crop';
  public readonly shortcut = 'Shift+C';

  private ctx: ToolContext | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    const state = context.getAppState();
    const sel = context
      .getElements()
      .find((e) => state.selectedIds.includes(e.id) && e.type === 'image');
    if (sel) {
      context.setAppState({ croppingImageId: sel.id, activeTool: 'select' });
      context.notifyStatus?.('Przeciągnij uchwyty obrazu, aby wykadrować');
    } else {
      context.notifyStatus?.('Kliknij obraz, aby rozpocząć kadrowanie');
    }
  }

  deactivate(): void {
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const hit = findTopElementAt(
      this.ctx.getElements(),
      { x: event.worldX, y: event.worldY },
      this.ctx.getAppState().camera.zoom,
    );
    if (hit && hit.type === 'image') {
      this.ctx.setSelection([hit.id]);
      this.ctx.setAppState({
        croppingImageId: hit.id,
        activeTool: 'select',
      });
      this.ctx.notifyStatus?.('Kadrowanie aktywne — przeciągnij krawędzie');
    } else {
      this.ctx.setAppState({ croppingImageId: null });
    }
  }

  onPointerMove(): void {}
  onPointerUp(): void {}
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.ctx?.setAppState({ croppingImageId: null, activeTool: 'select' });
    }
  }
  cancel(): void {
    this.ctx?.setAppState({ croppingImageId: null });
  }
}
