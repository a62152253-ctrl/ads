import type {
  BaseElement,
  BezierNode,
  BoundingBox,
  CameraState,
  CanvasTool,
  CopiedStyleSnapshot,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { bumpElementVersion, generateElementId, generateSeed } from '../elements/BaseElement';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import { createEmbeddableElement } from '../elements/EmbeddableElement';
import { normalizeElement } from '../elements/ElementFactory';
import { createBezierElement, createLinearElement } from '../elements/LinearElement';
import { createStickyNoteElement } from '../elements/StickyNoteElement';
import { getPointsBounds, normalizeRect } from '../geometry/Bounds';
import { sampleBezierSegments } from '../geometry/CurveGeometry';
import { findTopElementAt } from '../geometry/HitTest';
import { splitPolygonByLine, splitPolylineByLine } from '../geometry/Intersections';
import { getAbsolutePoints, snapAngle } from '../geometry/LinearGeometry';
import { getElementOutlinePolygon } from '../geometry/ShapeGeometry';
import { MarqueeSelection } from '../selection/MarqueeSelection';
import { SelectionManager } from '../selection/SelectionManager';

export class HandTool implements CanvasTool {
  public readonly id = 'hand';
  public readonly label = 'Hand';
  public readonly shortcut = 'H';

  private ctx: ToolContext | null = null;
  private startScreen: Point | null = null;
  private startCamera: CameraState | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.startScreen = { x: event.screenX, y: event.screenY };
    this.startCamera = { ...this.ctx.getAppState().camera };
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.startScreen || !this.startCamera) return;
    this.ctx.setAppState({
      camera: {
        ...this.startCamera,
        scrollX:
          this.startCamera.scrollX + (event.screenX - this.startScreen.x),
        scrollY:
          this.startCamera.scrollY + (event.screenY - this.startScreen.y),
      },
    });
  }

  onPointerUp(): void {
    this.startScreen = null;
    this.startCamera = null;
  }

  onKeyDown(): void {}

  cancel(): void {
    this.startScreen = null;
    this.startCamera = null;
  }
}

export class StickyNoteTool implements CanvasTool {
  public readonly id = 'note';
  public readonly label = 'Note';
  public readonly shortcut = 'N';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;
  private draft: BaseElement | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.start = { x: event.worldX, y: event.worldY };
    this.draft = createStickyNoteElement(
      { type: 'note', x: event.worldX, y: event.worldY, width: 0, height: 0 },
      this.ctx.getAppState().currentStyle,
    );
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start || !this.draft) return;
    this.draft = {
      ...this.draft,
      width: event.worldX - this.start.x,
      height: event.worldY - this.start.y,
    };
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerUp(): void {
    if (!this.ctx || !this.draft) return;
    let norm = normalizeElement(this.draft);
    this.ctx.setPreviewElement(null);
    this.draft = null;
    this.start = null;

    if (norm.width < 12 && norm.height < 12) {
      norm = { ...norm, width: 190, height: 160 };
    }
    const id = this.ctx.createElement(norm);
    this.ctx.setSelection([id]);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onKeyDown(): void {}
  cancel(): void {
    this.draft = null;
    this.start = null;
    this.ctx?.setPreviewElement(null);
  }
}

export class LaserTool implements CanvasTool {
  public readonly id = 'laser';
  public readonly label = 'Laser';
  public readonly shortcut = 'K';

  private ctx: ToolContext | null = null;
  private active = false;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.active = false;
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    this.active = true;
    this.ctx?.addLaserPoint({ x: event.worldX, y: event.worldY });
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (this.active) {
      this.ctx?.addLaserPoint({ x: event.worldX, y: event.worldY });
    }
  }

  onPointerUp(): void {
    this.active = false;
  }

  onKeyDown(): void {}
  cancel(): void {
    this.active = false;
  }
}

export class EmbeddableTool implements CanvasTool {
  public readonly id = 'embeddable';
  public readonly label = 'Embed';
  public readonly shortcut = 'M';

  private ctx: ToolContext | null = null;
  public onRequestEmbedUrl?: (worldX: number, worldY: number) => void;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    if (this.onRequestEmbedUrl) {
      this.onRequestEmbedUrl(event.worldX, event.worldY);
      return;
    }

    const el = createEmbeddableElement({
      type: 'embeddable',
      x: event.worldX,
      y: event.worldY,
      url: 'https://example.com',
    });
    const id = this.ctx.createElement(el);
    this.ctx.setSelection([id]);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onPointerMove(): void {}
  onPointerUp(): void {}
  onKeyDown(): void {}
  cancel(): void {}
}

export class LassoTool implements CanvasTool {
  public readonly id = 'lasso';
  public readonly label = 'Lasso';
  public readonly shortcut = 'Q';

  private ctx: ToolContext | null = null;
  private points: Point[] = [];
  private active = false;
  private marquee = new MarqueeSelection();
  private selMgr = new SelectionManager();

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.active = true;
    this.points = [{ x: event.worldX, y: event.worldY }];
    this.ctx.setLassoPoints?.(this.points);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.active) return;
    const last = this.points[this.points.length - 1];
    if (!last || Math.hypot(event.worldX - last.x, event.worldY - last.y) >= 4) {
      this.points = [...this.points, { x: event.worldX, y: event.worldY }];
      this.ctx.setLassoPoints?.(this.points);
    }
  }

  onPointerUp(event: ToolPointerEvent): void {
    if (!this.ctx || !this.active) return;
    const loop = this.points;
    this.active = false;
    this.points = [];
    this.ctx.setLassoPoints?.(null);

    if (loop.length < 3) return;
    const elements = this.ctx.getElements();
    const hitIds = this.marquee.selectIntersectingPolygon(elements, loop);
    const baseIds = event.shiftKey
      ? Array.from(new Set([...this.ctx.getAppState().selectedIds, ...hitIds]))
      : hitIds;
    this.ctx.setSelection(this.selMgr.expandWithGroups(elements, baseIds));
    if (hitIds.length > 0 && !this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.active = false;
    this.points = [];
    this.ctx?.setLassoPoints?.(null);
  }
}

export class BezierTool implements CanvasTool {
  public readonly id = 'bezier';
  public readonly label = 'Bezier';
  public readonly shortcut = 'B';

  private ctx: ToolContext | null = null;
  private nodes: BezierNode[] = [];
  private draggingHandle = false;
  private lastClickTime = 0;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.(
      'Bézier: klikaj lub przeciągaj styczne. Enter/2x klik = zakończ, klik w 1. punkt = zamknij.',
    );
  }

  deactivate(): void {
    if (this.nodes.length >= 2) {
      this.commitCurve(false);
    } else {
      this.cancel();
    }
    this.ctx = null;
  }

  private updatePreview(): void {
    if (!this.ctx || this.nodes.length === 0) {
      this.ctx?.setPreviewElement(null);
      return;
    }
    const origin = this.nodes[0];
    const rel = this.nodes.map((n) => ({
      x: n.x - origin.x,
      y: n.y - origin.y,
      inX: n.inX,
      inY: n.inY,
      outX: n.outX,
      outY: n.outY,
    }));
    const sampled = sampleBezierSegments(origin.x, origin.y, rel, false, 10);
    const bounds = getPointsBounds(sampled);
    const draft = createBezierElement(
      {
        type: 'bezier',
        x: origin.x,
        y: origin.y,
        width: bounds.width,
        height: bounds.height,
        bezierNodes: rel,
        closed: false,
      },
      this.ctx.getAppState().currentStyle,
    );
    this.ctx.setPreviewElement(draft);
  }

  private commitCurve(closed: boolean): void {
    if (!this.ctx || this.nodes.length < 2) {
      this.cancel();
      return;
    }
    const origin = this.nodes[0];
    const rel = this.nodes.map((n) => ({
      x: n.x - origin.x,
      y: n.y - origin.y,
      inX: n.inX,
      inY: n.inY,
      outX: n.outX,
      outY: n.outY,
    }));
    const sampled = sampleBezierSegments(origin.x, origin.y, rel, closed, 14);
    const bounds = getPointsBounds(sampled);
    const el = createBezierElement(
      {
        type: 'bezier',
        x: origin.x,
        y: origin.y,
        width: bounds.width,
        height: bounds.height,
        bezierNodes: rel,
        closed,
      },
      this.ctx.getAppState().currentStyle,
    );
    this.nodes = [];
    this.draggingHandle = false;
    this.ctx.setPreviewElement(null);
    const id = this.ctx.createElement(el);
    this.ctx.setSelection([id]);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const now = Date.now();
    const zoom = this.ctx.getAppState().camera.zoom;

    // Close loop when clicking start anchor with >= 3 points
    if (this.nodes.length >= 3) {
      const first = this.nodes[0];
      if (Math.hypot(event.worldX - first.x, event.worldY - first.y) <= 12 / Math.max(0.4, zoom)) {
        this.commitCurve(true);
        return;
      }
    }

    // Double-click finishes open curve
    if (this.nodes.length >= 2 && now - this.lastClickTime < 300) {
      this.commitCurve(false);
      return;
    }
    this.lastClickTime = now;

    this.nodes.push({
      x: event.worldX,
      y: event.worldY,
      inX: 0,
      inY: 0,
      outX: 0,
      outY: 0,
    });
    this.draggingHandle = true;
    this.updatePreview();
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.draggingHandle || this.nodes.length === 0) return;
    const last = this.nodes[this.nodes.length - 1];
    const ox = event.worldX - last.x;
    const oy = event.worldY - last.y;
    this.nodes[this.nodes.length - 1] = {
      ...last,
      outX: ox,
      outY: oy,
      inX: -ox,
      inY: -oy,
    };
    this.updatePreview();
  }

  onPointerUp(): void {
    this.draggingHandle = false;
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.commitCurve(false);
    } else if (event.key === 'Backspace' && this.nodes.length > 0) {
      this.nodes = this.nodes.slice(0, -1);
      this.updatePreview();
    } else if (event.key === 'Escape') {
      this.cancel();
    }
  }

  cancel(): void {
    this.nodes = [];
    this.draggingHandle = false;
    this.ctx?.setPreviewElement(null);
  }
}

export class EyedropperTool implements CanvasTool {
  public readonly id = 'eyedropper';
  public readonly label = 'Pipeta';
  public readonly shortcut = 'Shift+I';

  private ctx: ToolContext | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Pipeta: kliknij aby pobrać kolor obrysu (Shift = kolor tła)');
  }

  deactivate(): void {
    this.ctx?.setEyedropperPreview?.(null);
    this.ctx = null;
  }

  private sampleAt(worldX: number, worldY: number): { color: string; target?: BaseElement } {
    if (!this.ctx) return { color: '#1e1e1e' };
    const hit = findTopElementAt(
      this.ctx.getElements(),
      { x: worldX, y: worldY },
      this.ctx.getAppState().camera.zoom,
    );
    if (hit && hit.type !== 'image' && !hit.effects?.gradientStartColor && !hit.customData?.vectorShading) {
      const color =
        hit.backgroundColor && hit.backgroundColor !== 'transparent' && hit.fillStyle !== 'none'
          ? hit.backgroundColor
          : hit.strokeColor;
      return { color, target: hit };
    }
    const pxColor = this.ctx.sampleCanvasPixel?.(worldX, worldY);
    return {
      color:
        pxColor ??
        hit?.effects?.gradientStartColor ??
        (hit?.backgroundColor !== 'transparent' ? hit?.backgroundColor : undefined) ??
        hit?.strokeColor ??
        '#1e1e1e',
      target: hit ?? undefined,
    };
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const { color, target } = this.sampleAt(event.worldX, event.worldY);
    this.ctx.setEyedropperPreview?.({
      point: { x: event.worldX, y: event.worldY },
      color,
      targetName: target?.type,
    });
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const { color, target } = this.sampleAt(event.worldX, event.worldY);
    const state = this.ctx.getAppState();
    const patch = event.shiftKey
      ? {
          backgroundColor: color,
          fillStyle:
            state.currentStyle.fillStyle === 'none' ? ('solid' as const) : state.currentStyle.fillStyle,
        }
      : {
          strokeColor: target && target.type !== 'image' ? target.strokeColor : color,
          ...(target && target.type !== 'image'
            ? {
                backgroundColor: target.backgroundColor,
                fillStyle: target.fillStyle,
                strokeWidth: target.strokeWidth,
              }
            : {}),
        };

    this.ctx.setAppState({
      currentStyle: { ...state.currentStyle, ...patch },
    });

    if (state.selectedIds.length > 0) {
      const selSet = new Set(state.selectedIds);
      const next = this.ctx
        .getElements()
        .map((el) =>
          !el.isDeleted && !el.locked && selSet.has(el.id)
            ? bumpElementVersion({ ...el, ...patch })
            : el,
        );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: true,
      });
    }

    this.ctx.notifyStatus?.(`Pobrano kolor ${color.toUpperCase()}`);
    this.ctx.setEyedropperPreview?.(null);
    if (!state.toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onPointerUp(): void {}
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.ctx?.setEyedropperPreview?.(null);
      this.ctx?.setAppState({ activeTool: 'select' });
    }
  }
  cancel(): void {
    this.ctx?.setEyedropperPreview?.(null);
  }
}

function snapshotElementStyle(el: BaseElement): CopiedStyleSnapshot {
  return {
    strokeColor: el.strokeColor,
    backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle,
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle,
    roughness: el.roughness,
    roundness: el.roundness,
    cornerRadius: el.cornerRadius,
    blendMode: el.blendMode,
    effects: el.effects ? { ...el.effects } : undefined,
    opacity: el.opacity,
    fontSize: el.fontSize,
    fontFamily: el.fontFamily,
    textAlign: el.textAlign,
    lineHeight: el.lineHeight,
    letterSpacing: el.letterSpacing,
  };
}

export class FormatPainterTool implements CanvasTool {
  public readonly id = 'painter';
  public readonly label = 'Malarz formatów';
  public readonly shortcut = 'Shift+P';

  private ctx: ToolContext | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    const state = context.getAppState();
    const sel = context.getElements().find((e) => state.selectedIds.includes(e.id));
    if (sel) {
      context.setAppState({ copiedStyle: snapshotElementStyle(sel) });
      context.notifyStatus?.('Skopiowano styl zaznaczenia — klikaj obiekty, aby pomalować');
    } else if (state.copiedStyle) {
      context.notifyStatus?.('Malarz aktywny — klikaj obiekty lub Alt+Klik aby pobrać nowy styl');
    } else {
      context.notifyStatus?.('Kliknij obiekt wzorcowy, aby pobrać jego styl');
    }
  }

  deactivate(): void {
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const state = this.ctx.getAppState();
    const hit = findTopElementAt(
      this.ctx.getElements(),
      { x: event.worldX, y: event.worldY },
      state.camera.zoom,
    );

    if (!hit) {
      if (state.copiedStyle) {
        this.ctx.setAppState({ copiedStyle: null });
        this.ctx.notifyStatus?.('Wyczyszczono pobrany styl');
      }
      return;
    }

    if (!state.copiedStyle || event.altKey) {
      const snap = snapshotElementStyle(hit);
      this.ctx.setAppState({ copiedStyle: snap });
      this.ctx.setSelection([hit.id]);
      this.ctx.notifyStatus?.('Pobrano styl — kliknij docelowy obiekt');
      return;
    }

    this.ctx.updateElement(hit.id, state.copiedStyle, true);
    this.ctx.setSelection([hit.id]);
    this.ctx.notifyStatus?.('Zastosowano styl');
  }

  onPointerMove(): void {}
  onPointerUp(): void {}
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.ctx?.setAppState({ copiedStyle: null, activeTool: 'select' });
    }
  }
  cancel(): void {}
}

export class PaintBucketTool implements CanvasTool {
  public readonly id = 'bucket';
  public readonly label = 'Wypełnienie';
  public readonly shortcut = '0';

  private ctx: ToolContext | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.(
      'Wiadro: kliknij aby wypełnić (ponownie = zmień wzór, Shift+Klik = zmień wszystkie tego samego koloru)',
    );
  }

  deactivate(): void {
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const state = this.ctx.getAppState();
    const hit = findTopElementAt(
      this.ctx.getElements(),
      { x: event.worldX, y: event.worldY },
      state.camera.zoom,
    );
    if (!hit || hit.locked) return;

    const fillColor =
      state.currentStyle.backgroundColor !== 'transparent'
        ? state.currentStyle.backgroundColor
        : state.currentStyle.strokeColor !== '#1e1e1e'
          ? state.currentStyle.strokeColor
          : '#a5d8ff';

    const patternCycle: Array<'solid' | 'hachure' | 'cross-hatch'> = ['solid', 'hachure', 'cross-hatch'];
    let nextFillStyle =
      state.currentStyle.fillStyle === 'none' ? 'solid' : state.currentStyle.fillStyle;
    if (hit.backgroundColor.toLowerCase() === fillColor.toLowerCase()) {
      const idx = patternCycle.indexOf(hit.fillStyle as 'solid' | 'hachure' | 'cross-hatch');
      nextFillStyle = patternCycle[(idx + 1) % patternCycle.length];
    }

    if (event.shiftKey) {
      const targetBg = (hit.backgroundColor || '').toLowerCase();
      const matched = this.ctx
        .getElements()
        .filter(
          (e) =>
            !e.isDeleted &&
            !e.locked &&
            (e.backgroundColor || '').toLowerCase() === targetBg &&
            e.type !== 'line' &&
            e.type !== 'arrow',
        );
      if (matched.length === 0) {
        this.ctx.notifyStatus?.('Brak pasujących odblokowanych obiektów do przemalowania');
        return;
      }
      const matchedSet = new Set(matched.map((m) => m.id));
      const next = this.ctx
        .getElements()
        .map((el) =>
          matchedSet.has(el.id)
            ? bumpElementVersion({
                ...el,
                backgroundColor: fillColor,
                fillStyle: nextFillStyle,
                ...(el.type === 'bezier' ? { closed: true } : {}),
              })
            : el,
        );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: true,
      });
      this.ctx.setSelection(matched.map((m) => m.id));
      this.ctx.notifyStatus?.(`Przemalowano ${matched.length} obiektów na ${fillColor} (${nextFillStyle})`);
      return;
    }

    this.ctx.updateElement(
      hit.id,
      {
        backgroundColor: fillColor,
        fillStyle: nextFillStyle,
        ...(hit.type === 'bezier' ? { closed: true } : {}),
      },
      true,
    );
    this.ctx.setSelection([hit.id]);
    this.ctx.notifyStatus?.(`Wypełniono ${fillColor} (${nextFillStyle})`);
  }

  onPointerMove(): void {}
  onPointerUp(): void {}
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.ctx?.setAppState({ activeTool: 'select' });
    }
  }
  cancel(): void {}
}

export class KnifeTool implements CanvasTool {
  public readonly id = 'knife';
  public readonly label = 'Nożyczki';
  public readonly shortcut = 'X';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Nożyczki: przeciągnij linię cięcia przez linię lub kształt');
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.start = { x: event.worldX, y: event.worldY };
    this.ctx.setKnifeLine?.([this.start, this.start]);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const end = event.shiftKey
      ? snapAngle(this.start, { x: event.worldX, y: event.worldY }, 15)
      : { x: event.worldX, y: event.worldY };
    this.ctx.setKnifeLine?.([this.start, end]);
  }

  onPointerUp(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const cutA = this.start;
    const cutB = event.shiftKey
      ? snapAngle(cutA, { x: event.worldX, y: event.worldY }, 15)
      : { x: event.worldX, y: event.worldY };
    this.start = null;
    this.ctx.setKnifeLine?.(null);

    if (Math.hypot(cutB.x - cutA.x, cutB.y - cutA.y) < 8) return;

    const elements = this.ctx.getElements();
    let changed = false;
    const nextElements: BaseElement[] = [];

    for (const el of elements) {
      if (el.isDeleted || el.locked) {
        nextElements.push(el);
        continue;
      }

      if (el.points && el.points.length >= 2) {
        const abs = getAbsolutePoints(el);
        const split = splitPolylineByLine(abs, cutA, cutB);
        if (split) {
          changed = true;
          const [ptsA, ptsB] = split;
          const bA = getPointsBounds(ptsA);
          const bB = getPointsBounds(ptsB);
          const oA = ptsA[0];
          const oB = ptsB[0];
          nextElements.push({
            ...el,
            x: oA.x,
            y: oA.y,
            width: bA.width,
            height: bA.height,
            points: ptsA.map((p) => ({ x: p.x - oA.x, y: p.y - oA.y, pressure: p.pressure })),
            endBinding: null,
            endArrowhead: el.type === 'arrow' ? 'none' : el.endArrowhead,
            version: el.version + 1,
          });
          nextElements.push({
            ...el,
            id: generateElementId(),
            seed: generateSeed(),
            x: oB.x,
            y: oB.y,
            width: bB.width,
            height: bB.height,
            points: ptsB.map((p) => ({ x: p.x - oB.x, y: p.y - oB.y, pressure: p.pressure })),
            startBinding: null,
            startArrowhead: 'none',
            version: 1,
          });
          continue;
        }
      }

      if (el.type === 'bezier' && !el.closed && el.bezierNodes && el.bezierNodes.length >= 2) {
        const abs = sampleBezierSegments(el.x, el.y, el.bezierNodes, false, 12);
        const split = splitPolylineByLine(abs, cutA, cutB);
        if (split) {
          changed = true;
          const toOpenBezier = (pts: Point[], idOverride: string | null): BaseElement => {
            const origin = pts[0];
            const b = getPointsBounds(pts);
            return {
              ...el,
              id: idOverride ?? generateElementId(),
              seed: idOverride ? el.seed : generateSeed(),
              x: origin.x,
              y: origin.y,
              width: b.width,
              height: b.height,
              closed: false,
              bezierNodes: pts.map((v) => ({
                x: v.x - origin.x,
                y: v.y - origin.y,
                inX: 0,
                inY: 0,
                outX: 0,
                outY: 0,
              })),
              boundElements: [],
              version: 1,
            };
          };
          nextElements.push(toOpenBezier(split[0], el.id));
          nextElements.push(toOpenBezier(split[1], null));
          continue;
        }
      }

      if (
        el.type === 'rectangle' ||
        el.type === 'diamond' ||
        el.type === 'triangle' ||
        el.type === 'polygon' ||
        el.type === 'star' ||
        el.type === 'arc' ||
        el.type === 'custom' ||
        el.type === 'ellipse' ||
        el.type === 'callout' ||
        (el.type === 'bezier' && el.closed && el.bezierNodes)
      ) {
        const poly =
          el.type === 'bezier' && el.bezierNodes
            ? sampleBezierSegments(el.x, el.y, el.bezierNodes, true, 12)
            : getElementOutlinePolygon(el);
        const split = splitPolygonByLine(poly, cutA, cutB);
        if (split) {
          changed = true;
          const toPolygonBezier = (
            verts: Point[],
            idOverride: string | null,
            offsetX: number,
            offsetY: number,
          ): BaseElement => {
            const origin = verts[0];
            const b = getPointsBounds(verts);
            const nodes = verts.map((v) => ({
              x: v.x - origin.x,
              y: v.y - origin.y,
              inX: 0,
              inY: 0,
              outX: 0,
              outY: 0,
            }));
            return {
              ...el,
              id: idOverride ?? generateElementId(),
              type: 'bezier',
              seed: generateSeed(),
              x: origin.x + offsetX,
              y: origin.y + offsetY,
              width: b.width,
              height: b.height,
              angle: 0,
              closed: true,
              text: idOverride ? el.text : undefined,
              bezierNodes: nodes,
              boundElements: [],
              version: 1,
            };
          };

          const nx = cutB.x - cutA.x;
          const ny = cutB.y - cutA.y;
          const len = Math.max(1, Math.hypot(nx, ny));
          const sepX = (-ny / len) * 6;
          const sepY = (nx / len) * 6;

          nextElements.push(toPolygonBezier(split[0], el.id, sepX, sepY));
          nextElements.push(toPolygonBezier(split[1], null, -sepX, -sepY));
          continue;
        }
      }

      nextElements.push(el);
    }

    if (changed) {
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: validateAndRepairBindings(nextElements),
        recordHistory: true,
      });
      this.ctx.notifyStatus?.('Przecięto obiekty');
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.start = null;
    this.ctx?.setKnifeLine?.(null);
  }
}

export class MeasureTool implements CanvasTool {
  public readonly id = 'measure';
  public readonly label = 'Linijka';
  public readonly shortcut = 'W';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;
  private lastReadout: {
    start: Point;
    end: Point;
    dx: number;
    dy: number;
    distance: number;
    angleDeg: number;
  } | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Miarka: przeciągnij pomiar (Shift = co 15°, Enter/P = przypnij wymiar na tablicy)');
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.start = { x: event.worldX, y: event.worldY };
    this.lastReadout = {
      start: this.start,
      end: this.start,
      dx: 0,
      dy: 0,
      distance: 0,
      angleDeg: 0,
    };
    this.ctx.setMeasureOverlay?.(this.lastReadout);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const end = event.shiftKey
      ? snapAngle(this.start, { x: event.worldX, y: event.worldY }, 15)
      : { x: event.worldX, y: event.worldY };
    const dx = end.x - this.start.x;
    const dy = end.y - this.start.y;
    const distance = Math.hypot(dx, dy);
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    this.lastReadout = {
      start: this.start,
      end,
      dx,
      dy,
      distance,
      angleDeg,
    };
    this.ctx.setMeasureOverlay?.(this.lastReadout);
    const area = Math.round(Math.abs(dx * dy));
    this.ctx.notifyStatus?.(
      `Dł: ${distance.toFixed(1)} px · ΔX=${Math.round(dx)} ΔY=${Math.round(dy)} · ${angleDeg.toFixed(1)}° · Pole=${area} px² (Enter = przypnij)`,
    );
  }

  onPointerUp(): void {
    this.start = null;
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancel();
    } else if ((event.key === 'Enter' || event.key.toLowerCase() === 'p') && this.ctx && this.lastReadout && this.lastReadout.distance > 4) {
      event.preventDefault();
      const { start, end, distance } = this.lastReadout;
      const pinned = createLinearElement({
        type: 'arrow',
        x: start.x,
        y: start.y,
        width: end.x - start.x,
        height: end.y - start.y,
        points: [
          { x: 0, y: 0 },
          { x: end.x - start.x, y: end.y - start.y },
        ],
        startArrowhead: 'bar',
        endArrowhead: 'bar',
        strokeStyle: 'dashed',
        strokeColor: '#e11d48',
        strokeWidth: 2,
        text: `${Math.round(distance)} px`,
      });
      const id = this.ctx.createElement(pinned);
      this.ctx.setSelection([id]);
      this.ctx.notifyStatus?.(`Przypięto wymiar ${Math.round(distance)} px na tablicy`);
    }
  }

  cancel(): void {
    this.start = null;
    this.lastReadout = null;
    this.ctx?.setMeasureOverlay?.(null);
  }
}

export class ZoomTool implements CanvasTool {
  public readonly id = 'zoom';
  public readonly label = 'Lupa';
  public readonly shortcut = 'Z';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Lupa: klik = przybliż, Alt+klik = oddal, przeciągnij = zbliż obszar');
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    this.start = { x: event.worldX, y: event.worldY };
    this.ctx?.setMarqueeBox({ x: event.worldX, y: event.worldY, width: 0, height: 0 });
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const box = normalizeRect(
      this.start.x,
      this.start.y,
      event.worldX - this.start.x,
      event.worldY - this.start.y,
    );
    this.ctx.setMarqueeBox(box);
  }

  onPointerUp(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const box = normalizeRect(
      this.start.x,
      this.start.y,
      event.worldX - this.start.x,
      event.worldY - this.start.y,
    );
    this.start = null;
    this.ctx.setMarqueeBox(null);

    const cam = this.ctx.getAppState().camera;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

    if (box.width > 24 && box.height > 24) {
      const nextZoom = Math.min(
        4,
        Math.max(0.15, Math.min((vw * 0.8) / box.width, (vh * 0.8) / box.height)),
      );
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      this.ctx.setAppState({
        camera: {
          zoom: nextZoom,
          scrollX: vw / 2 - cx * nextZoom,
          scrollY: vh / 2 - cy * nextZoom,
        },
      });
      return;
    }

    const factor = event.altKey ? 0.68 : 1.45;
    const nextZoom = Math.min(5, Math.max(0.1, cam.zoom * factor));
    const sx = event.screenX;
    const sy = event.screenY;
    this.ctx.setAppState({
      camera: {
        zoom: nextZoom,
        scrollX: sx - event.worldX * nextZoom,
        scrollY: sy - event.worldY * nextZoom,
      },
    });
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancel();
      this.ctx?.setAppState({ activeTool: 'select' });
    }
  }

  cancel(): void {
    this.start = null;
    this.ctx?.setMarqueeBox(null);
  }
}

export class ScreenshotTool implements CanvasTool {
  public readonly id = 'screenshot';
  public readonly label = 'Wycinek PNG';
  public readonly shortcut = 'Shift+S';

  private ctx: ToolContext | null = null;
  private start: Point | null = null;

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.('Wycinek PNG: zaznacz prostokąt do skopiowania / pobrania');
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    this.start = { x: event.worldX, y: event.worldY };
    this.ctx.setMarqueeBox({ x: event.worldX, y: event.worldY, width: 0, height: 0 });
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    this.ctx.setMarqueeBox(
      normalizeRect(
        this.start.x,
        this.start.y,
        event.worldX - this.start.x,
        event.worldY - this.start.y,
      ),
    );
  }

  onPointerUp(event: ToolPointerEvent): void {
    if (!this.ctx || !this.start) return;
    const box: BoundingBox = normalizeRect(
      this.start.x,
      this.start.y,
      event.worldX - this.start.x,
      event.worldY - this.start.y,
    );
    this.start = null;
    this.ctx.setMarqueeBox(null);

    if (box.width < 12 || box.height < 12) return;
    void this.ctx.captureRegionPng?.(box);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.cancel();
  }

  cancel(): void {
    this.start = null;
    this.ctx?.setMarqueeBox(null);
  }
}
