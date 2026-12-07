import {
  computeBoundEndpoint,
  createEndBinding,
  findBindableElementAt,
} from '../connectors/ArrowBinding';
import { routeElbowPoints, routeObstacleAvoidingElbow } from '../connectors/ElbowRouting';
import type {
  BaseElement,
  CanvasTool,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { createLinearElement } from '../elements/LinearElement';
import { getPointsBounds } from '../geometry/Bounds';
import { snapAngle } from '../geometry/LinearGeometry';
import { getSmartWorldPorts } from '../smart/coreRegistry';

export class LinearTool implements CanvasTool {
  public readonly id: 'line' | 'arrow' | 'connector';
  public readonly label: string;
  public readonly shortcut: string;

  private ctx: ToolContext | null = null;
  private anchors: Point[] = [];
  private draft: BaseElement | null = null;
  private startTargetId: string | null = null;
  private downWorld: Point | null = null;
  private lastClickAt = 0;
  public onBindHighlight?: (elementId: string | null) => void;

  constructor(
    id: 'line' | 'arrow' | 'connector',
    label: string,
    shortcut: string,
  ) {
    this.id = id;
    this.label = label;
    this.shortcut = shortcut;
  }

  activate(context: ToolContext): void {
    this.ctx = context;
    context.notifyStatus?.(
      `${this.label}: przeciągnij A→B lub klikaj punkty (2x klik / Enter kończy)`,
    );
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  private resolveTargetAndSnap(
    raw: Point,
    towards: Point,
    excludeId?: string,
  ): { point: Point; target: BaseElement | null } {
    if (!this.ctx) return { point: raw, target: null };
    const elements = this.ctx.getElements();
    const target = findBindableElementAt(elements, raw, excludeId);
    if (!target) {
      this.ctx.setSmartPortsHint?.(null);
      return { point: raw, target: null };
    }

    const ports = getSmartWorldPorts(target);
    if (ports.length > 0) {
      let best = ports[0];
      let bestDist = Infinity;
      for (const p of ports) {
        const d = Math.hypot(p.point.x - raw.x, p.point.y - raw.y);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      this.ctx.setSmartPortsHint?.(
        ports.map((p) => ({
          id: p.id,
          side: p.side,
          point: p.point,
          active: p.id === best.id,
        })),
      );
      if (bestDist <= 28) {
        return { point: best.point, target };
      }
    } else {
      this.ctx.setSmartPortsHint?.(null);
    }

    return { point: computeBoundEndpoint(target, towards), target };
  }

  private updateDraftWithEnd(endRaw: Point, shiftKey: boolean, endTarget: BaseElement | null): void {
    if (!this.ctx || !this.draft || this.anchors.length === 0) return;
    const prevAnchor = this.anchors[this.anchors.length - 1];
    const end = shiftKey ? snapAngle(prevAnchor, endRaw, 15) : endRaw;
    const elements = this.ctx.getElements();

    let absPoints: Point[];
    if (this.anchors.length === 1 && this.draft.elbowed) {
      const startTarget = this.startTargetId
        ? elements.find((e) => e.id === this.startTargetId)
        : undefined;
      absPoints =
        this.id === 'connector' || this.draft.customData?.smartRoute
          ? routeObstacleAvoidingElbow(
              this.anchors[0],
              end,
              startTarget,
              endTarget ?? undefined,
              elements,
            )
          : routeElbowPoints(this.anchors[0], end, startTarget, endTarget ?? undefined);
    } else {
      absPoints = [...this.anchors, end];
    }

    const origin = absPoints[0];
    const bounds = getPointsBounds(absPoints);
    this.draft = {
      ...this.draft,
      x: origin.x,
      y: origin.y,
      width: bounds.width,
      height: bounds.height,
      points: absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
      endBinding: endTarget ? createEndBinding(endTarget, end) : null,
    };
    this.ctx.setPreviewElement(this.draft);
  }

  private finalize(): void {
    if (!this.ctx || !this.draft) return;
    const finalized = this.draft;
    this.ctx.setPreviewElement(null);
    this.ctx.setSmartPortsHint?.(null);
    this.onBindHighlight?.(null);
    this.draft = null;
    this.anchors = [];
    this.startTargetId = null;
    this.downWorld = null;

    if (
      Math.hypot(finalized.width, finalized.height) < 6
      && (finalized.points?.length ?? 0) <= 2
    ) {
      return;
    }

    const id = this.ctx.createElement(finalized);
    this.ctx.setSelection([id]);
    if (!this.ctx.getAppState().toolLocked) {
      this.ctx.setAppState({ activeTool: 'select' });
    }
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const raw: Point = { x: event.worldX, y: event.worldY };
    const now = Date.now();
    this.downWorld = raw;

    if (this.draft && this.anchors.length >= 1) {
      if (this.anchors.length >= 2 && now - this.lastClickAt < 320) {
        this.finalize();
        return;
      }
      this.lastClickAt = now;
      const { point: pEnd, target } = this.resolveTargetAndSnap(
        raw,
        this.anchors[this.anchors.length - 1],
        this.draft.startBinding?.elementId,
      );
      const snappedEnd = event.shiftKey
        ? snapAngle(this.anchors[this.anchors.length - 1], pEnd, 15)
        : pEnd;
      if (target) {
        this.updateDraftWithEnd(snappedEnd, false, target);
        this.finalize();
        return;
      }
      this.anchors.push(snappedEnd);
      this.updateDraftWithEnd(snappedEnd, false, null);
      return;
    }

    this.lastClickAt = now;
    const { point: pStart, target } = this.resolveTargetAndSnap(raw, raw);
    this.anchors = [pStart];
    this.startTargetId = target?.id ?? null;
    const isSmart = this.id === 'connector';

    this.draft = createLinearElement(
      {
        type: this.id === 'line' ? 'line' : 'arrow',
        x: pStart.x,
        y: pStart.y,
        width: 0,
        height: 0,
        points: [{ x: 0, y: 0 }],
        elbowed: isSmart ? true : this.ctx.getAppState().currentStyle.elbowed,
        startBinding: target ? createEndBinding(target, pStart) : null,
        customData: isSmart ? { smartRoute: true } : undefined,
      },
      this.ctx.getAppState().currentStyle,
    );
    this.onBindHighlight?.(target?.id ?? null);
    this.ctx.setPreviewElement(this.draft);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const raw: Point = { x: event.worldX, y: event.worldY };

    if (!this.draft || this.anchors.length === 0) {
      const target = findBindableElementAt(this.ctx.getElements(), raw);
      this.resolveTargetAndSnap(raw, raw);
      this.onBindHighlight?.(target?.id ?? null);
      return;
    }

    const prev = this.anchors[this.anchors.length - 1];
    const { point: snappedPoint, target } = this.resolveTargetAndSnap(
      raw,
      prev,
      this.draft.startBinding?.elementId,
    );
    this.onBindHighlight?.(target?.id ?? null);
    this.updateDraftWithEnd(snappedPoint, event.shiftKey, target);
  }

  onPointerUp(event?: ToolPointerEvent): void {
    if (!this.ctx || !this.draft) return;
    const dragDist =
      event && this.downWorld
        ? Math.hypot(event.worldX - this.downWorld.x, event.worldY - this.downWorld.y)
        : Math.hypot(this.draft.width, this.draft.height);

    if (this.anchors.length === 1 && dragDist >= 14) {
      this.finalize();
    } else if (this.anchors.length === 1 && dragDist < 6) {
      this.ctx.notifyStatus?.(
        `${this.label}: tryb wielopunktowy — kliknij kolejny punkt lub 2x klik / Enter`,
      );
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancel();
    } else if (event.key === 'Enter' && this.draft) {
      event.preventDefault();
      this.finalize();
    } else if (event.key === 'Backspace' && this.anchors.length > 1) {
      event.preventDefault();
      this.anchors.pop();
      const tail = this.anchors[this.anchors.length - 1];
      this.updateDraftWithEnd(tail, false, null);
    }
  }

  cancel(): void {
    this.draft = null;
    this.anchors = [];
    this.startTargetId = null;
    this.downWorld = null;
    this.ctx?.setSmartPortsHint?.(null);
    this.onBindHighlight?.(null);
    this.ctx?.setPreviewElement(null);
  }
}
