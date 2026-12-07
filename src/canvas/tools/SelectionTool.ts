import {
  computeBoundEndpoint,
  createEndBinding,
  findBindableElementAt,
} from '../connectors/ArrowBinding';
import {
  hitTestGhostMidpoint,
  hitTestLinearPoint,
  insertLinearMidpoint,
  removeLinearPoint,
  updateLinearPoint,
} from '../connectors/LinearEditor';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import type {
  BaseElement,
  BoundingBox,
  CanvasTool,
  Point,
  ToolContext,
  ToolPointerEvent,
} from '../core/types';
import { recordTransformDelta } from '../editing/DuplicateManager';
import {
  applyFrameAutoLayout,
  applyFrameConstraintsOnResize,
  computeAltRedlines,
  findClosestBezierSegment,
  insertBezierNodeAtSegment,
} from '../editing/FigmaDesignEngine';
import { computeObjectSnapping, type SnapGuide } from '../editing/SnappingEngine';
import { bumpElementVersion } from '../elements/BaseElement';
import {
  getElementBounds,
  getElementUnrotatedBounds,
  getGroupBounds,
  normalizeRect,
} from '../geometry/Bounds';
import { findTopElementAt } from '../geometry/HitTest';
import { getStarVertices } from '../geometry/ShapeGeometry';
import { rotatePoint } from '../geometry/Vector2';
import { MarqueeSelection } from '../selection/MarqueeSelection';
import { moveElementsWithRelations } from '../selection/MoveController';
import {
  resizeElementWithRelations,
  resizeGroupWithRelations,
} from '../selection/ResizeController';
import {
  computeAngleFromPointer,
  rotateElementInList,
  rotateGroupInList,
} from '../selection/RotateController';
import { SelectionManager } from '../selection/SelectionManager';
import {
  hitTestTransformHandle,
  type TransformHandleId,
} from '../selection/TransformHandles';

export class SelectionTool implements CanvasTool {
  public readonly id = 'select';
  public readonly label = 'Select';
  public readonly shortcut = 'V';

  private ctx: ToolContext | null = null;
  private selectionMgr = new SelectionManager();
  private marquee = new MarqueeSelection();

  private mode:
    | 'none'
    | 'move'
    | 'resize'
    | 'group-resize'
    | 'rotate'
    | 'group-rotate'
    | 'marquee'
    | 'linear-point'
    | 'callout-tail'
    | 'bezier-node'
    | 'smart-handle'
    | 'crop-handle' = 'none';
  private smartHandleKind: 'corner-radius' | 'star-inner' | 'arc-start' | 'arc-end' | null = null;
  private bezierEditKind: 'anchor' | 'in' | 'out' = 'anchor';
  private bezierNodeIndex = -1;
  private cropInitial: { x: number; y: number; width: number; height: number } | null = null;
  private startWorld: Point = { x: 0, y: 0 };
  private preElements: BaseElement[] = [];
  private moved = false;

  private activeHandle: TransformHandleId | null = null;
  private resizeTarget: BaseElement | null = null;
  private resizeInitialBounds: BoundingBox | null = null;
  private linearPointIndex = -1;
  private lastGroupAngle = 0;
  private lastMoveDelta: Point = { x: 0, y: 0 };

  public onSnapGuides?: (guides: SnapGuide[]) => void;
  public onCursorHint?: (cursor: string | null) => void;
  public onBindHighlight?: (elementId: string | null) => void;

  activate(context: ToolContext): void {
    this.ctx = context;
  }

  deactivate(): void {
    this.cancel();
    this.ctx = null;
  }

  onPointerDown(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const elements = this.ctx.getElements();
    const state = this.ctx.getAppState();
    const zoom = state.camera.zoom;
    const world = { x: event.worldX, y: event.worldY };
    this.startWorld = world;
    this.moved = false;

    const selected = elements.filter((e) => state.selectedIds.includes(e.id));

    // Interactive Image Crop mode handles
    if (state.croppingImageId) {
      const imgEl = elements.find((e) => e.id === state.croppingImageId);
      if (imgEl && !imgEl.locked) {
        const bounds = getElementUnrotatedBounds(imgEl);
        const h = hitTestTransformHandle(world, bounds, true, zoom);
        if (h && h.id !== 'rotation') {
          this.mode = 'crop-handle';
          this.resizeTarget = imgEl;
          this.resizeInitialBounds = bounds;
          this.activeHandle = h.id;
          this.preElements = elements;
          const file = imgEl.fileId ? this.ctx.getScene().files[imgEl.fileId] : undefined;
          this.cropInitial = imgEl.crop
            ? { ...imgEl.crop }
            : { x: 0, y: 0, width: file?.width ?? bounds.width, height: file?.height ?? bounds.height };
          return;
        }
        if (
          world.x < bounds.x - 16 ||
          world.x > bounds.x + bounds.width + 16 ||
          world.y < bounds.y - 16 ||
          world.y > bounds.y + bounds.height + 16
        ) {
          this.ctx.setAppState({ croppingImageId: null });
        }
      }
    }

    if (selected.length === 1) {
      const single = selected[0];
      if (single.type === 'callout' && !single.locked) {
        const relTail = single.tailPoint ?? { x: single.width * 0.22, y: single.height + 34 };
        const absTail = { x: single.x + relTail.x, y: single.y + relTail.y };
        const center = { x: single.x + single.width / 2, y: single.y + single.height / 2 };
        const rotatedTail = single.angle ? rotatePoint(absTail, center, single.angle) : absTail;
        if (Math.hypot(world.x - rotatedTail.x, world.y - rotatedTail.y) <= 12 / Math.max(0.4, zoom)) {
          this.mode = 'callout-tail';
          this.resizeTarget = single;
          this.preElements = elements;
          return;
        }
      }

      if (single.type === 'bezier' && single.bezierNodes && !single.locked) {
        const tol = 10 / Math.max(0.4, zoom);
        for (let i = 0; i < single.bezierNodes.length; i++) {
          const n = single.bezierNodes[i];
          const ax = single.x + n.x;
          const ay = single.y + n.y;
          if (Math.hypot(world.x - (ax + n.outX), world.y - (ay + n.outY)) <= tol && (n.outX !== 0 || n.outY !== 0)) {
            this.mode = 'bezier-node';
            this.bezierEditKind = 'out';
            this.bezierNodeIndex = i;
            this.resizeTarget = single;
            this.preElements = elements;
            return;
          }
          if (Math.hypot(world.x - (ax + n.inX), world.y - (ay + n.inY)) <= tol && (n.inX !== 0 || n.inY !== 0)) {
            this.mode = 'bezier-node';
            this.bezierEditKind = 'in';
            this.bezierNodeIndex = i;
            this.resizeTarget = single;
            this.preElements = elements;
            return;
          }
          if (Math.hypot(world.x - ax, world.y - ay) <= tol) {
            if (event.altKey && single.bezierNodes.length > 2) {
              const pruned = single.bezierNodes.filter((_, idx) => idx !== i);
              const next = elements.map((e) =>
                e.id === single.id
                  ? bumpElementVersion({ ...e, bezierNodes: pruned })
                  : e,
              );
              this.ctx.execute({ type: 'REPLACE_ELEMENTS', payload: next, recordHistory: true });
              return;
            }
            this.mode = 'bezier-node';
            this.bezierEditKind = event.shiftKey ? 'out' : 'anchor';
            this.bezierNodeIndex = i;
            this.resizeTarget = single;
            this.preElements = elements;
            return;
          }
        }

        const segHit = findClosestBezierSegment(single, world.x, world.y, tol);
        if (segHit) {
          const withInserted = insertBezierNodeAtSegment(single, segHit.segIndex, segHit.t);
          const insertedEl = bumpElementVersion({ ...single, bezierNodes: withInserted });
          this.mode = 'bezier-node';
          this.bezierEditKind = 'anchor';
          this.bezierNodeIndex = segHit.segIndex + 1;
          this.resizeTarget = insertedEl;
          this.preElements = elements;
          this.moved = true;
          this.ctx.execute({
            type: 'REPLACE_ELEMENTS',
            payload: elements.map((e) => (e.id === single.id ? insertedEl : e)),
            recordHistory: false,
          });
          return;
        }
      }

      // Figma Smart Handles (corner radius, star inner ratio, arc start/end angle)
      if (!single.locked) {
        const smartTol = 11 / Math.max(0.4, zoom);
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
            const pt = {
              x: rb.x + Math.min(rb.width * 0.42, inset),
              y: rb.y + Math.min(rb.height * 0.42, inset),
            };
            const rotPt = single.angle
              ? rotatePoint(pt, { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 }, single.angle)
              : pt;
            if (Math.hypot(world.x - rotPt.x, world.y - rotPt.y) <= smartTol) {
              this.mode = 'smart-handle';
              this.smartHandleKind = 'corner-radius';
              this.resizeTarget = single;
              this.resizeInitialBounds = rb;
              this.preElements = elements;
              return;
            }
          }
        } else if (single.type === 'star') {
          const rb = normalizeRect(single.x, single.y, single.width, single.height);
          const sv = getStarVertices(
            rb.x,
            rb.y,
            rb.width,
            rb.height,
            single.polygonSides ?? 5,
            single.starInnerRatio ?? 0.45,
          );
          if (sv.length > 1) {
            const rotInner = single.angle
              ? rotatePoint(sv[1], { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 }, single.angle)
              : sv[1];
            if (Math.hypot(world.x - rotInner.x, world.y - rotInner.y) <= smartTol) {
              this.mode = 'smart-handle';
              this.smartHandleKind = 'star-inner';
              this.resizeTarget = single;
              this.resizeInitialBounds = rb;
              this.preElements = elements;
              return;
            }
          }
        } else if (single.type === 'arc') {
          const rb = normalizeRect(single.x, single.y, single.width, single.height);
          const cxA = rb.x + rb.width / 2;
          const cyA = rb.y + rb.height / 2;
          const rx = Math.max(2, rb.width / 2);
          const ry = Math.max(2, rb.height / 2);
          const sRad = ((single.startAngle ?? -45) * Math.PI) / 180;
          const eRad = ((single.endAngle ?? 225) * Math.PI) / 180;
          const rawSPt = { x: cxA + Math.cos(sRad) * rx, y: cyA + Math.sin(sRad) * ry };
          const rawEPt = { x: cxA + Math.cos(eRad) * rx, y: cyA + Math.sin(eRad) * ry };
          const sPt = single.angle ? rotatePoint(rawSPt, { x: cxA, y: cyA }, single.angle) : rawSPt;
          const ePt = single.angle ? rotatePoint(rawEPt, { x: cxA, y: cyA }, single.angle) : rawEPt;
          if (Math.hypot(world.x - sPt.x, world.y - sPt.y) <= smartTol) {
            this.mode = 'smart-handle';
            this.smartHandleKind = 'arc-start';
            this.resizeTarget = single;
            this.resizeInitialBounds = rb;
            this.preElements = elements;
            return;
          }
          if (Math.hypot(world.x - ePt.x, world.y - ePt.y) <= smartTol) {
            this.mode = 'smart-handle';
            this.smartHandleKind = 'arc-end';
            this.resizeTarget = single;
            this.resizeInitialBounds = rb;
            this.preElements = elements;
            return;
          }
        }
      }

      if ((single.type === 'arrow' || single.type === 'line') && !single.locked) {
        const ptIdx = hitTestLinearPoint(single, world, zoom);
        if (ptIdx !== -1) {
          if (event.altKey) {
            const nextEl = removeLinearPoint(single, ptIdx);
            if (nextEl !== single) {
              this.ctx.execute({
                type: 'REPLACE_ELEMENTS',
                payload: elements.map((e) => (e.id === single.id ? nextEl : e)),
              });
              return;
            }
          }
          this.mode = 'linear-point';
          this.linearPointIndex = ptIdx;
          this.resizeTarget = single;
          this.preElements = elements;
          return;
        }

        const segIdx = hitTestGhostMidpoint(single, world, zoom);
        if (segIdx !== -1) {
          const bent = insertLinearMidpoint(single, segIdx, world);
          this.mode = 'linear-point';
          this.linearPointIndex = segIdx + 1;
          this.resizeTarget = bent;
          this.preElements = elements;
          this.moved = true;
          this.ctx.execute({
            type: 'REPLACE_ELEMENTS',
            payload: elements.map((e) => (e.id === single.id ? bent : e)),
            recordHistory: false,
          });
          return;
        }
      }

      const bounds = getElementUnrotatedBounds(single);
      const center = {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      };
      const localWorld = single.angle
        ? rotatePoint(world, center, -single.angle)
        : world;
      const handleHit = hitTestTransformHandle(
        localWorld,
        bounds,
        !single.locked,
        zoom,
      );
      if (handleHit) {
        this.preElements = elements;
        this.resizeTarget = single;
        this.resizeInitialBounds = bounds;
        this.activeHandle = handleHit.id;
        this.mode = handleHit.id === 'rotation' ? 'rotate' : 'resize';
        return;
      }
    } else if (selected.length > 1) {
      const groupBounds = getGroupBounds(selected);
      if (groupBounds) {
        const handleHit = hitTestTransformHandle(world, groupBounds, true, zoom);
        if (handleHit) {
          this.preElements = elements;
          this.resizeInitialBounds = groupBounds;
          this.activeHandle = handleHit.id;
          if (handleHit.id === 'rotation') {
            this.mode = 'group-rotate';
            const cx = groupBounds.x + groupBounds.width / 2;
            const cy = groupBounds.y + groupBounds.height / 2;
            this.lastGroupAngle = Math.atan2(world.y - cy, world.x - cx);
          } else {
            this.mode = 'group-resize';
          }
          return;
        }
      }
    }

    const hit = findTopElementAt(elements, world, zoom);
    if (hit) {
      if (event.shiftKey) {
        const toggled = this.selectionMgr.toggle(state.selectedIds, hit.id);
        this.ctx.setSelection(
          this.selectionMgr.expandWithGroups(elements, toggled),
        );
        this.mode = 'none';
        return;
      }

      if (!state.selectedIds.includes(hit.id)) {
        const expanded = this.selectionMgr.expandWithGroups(elements, [hit.id]);
        this.ctx.setSelection(expanded);
      }

      this.preElements = elements;
      this.mode = 'move';
      return;
    }

    if (!event.shiftKey) {
      this.ctx.setSelection([]);
    }
    this.mode = 'marquee';
    const box = this.marquee.begin(world);
    this.ctx.setMarqueeBox(box);
  }

  onPointerMove(event: ToolPointerEvent): void {
    if (!this.ctx) return;
    const world = { x: event.worldX, y: event.worldY };
    const state = this.ctx.getAppState();
    const elements = this.ctx.getElements();

    if (this.mode === 'none') {
      const selected = elements.filter((e) => state.selectedIds.includes(e.id));

      // Figma Alt-Hover spacing redline inspection
      if (event.altKey && selected.length >= 1) {
        const selBox = getGroupBounds(selected);
        if (selBox) {
          const nonSelected = elements.filter((e) => !state.selectedIds.includes(e.id) && !e.isDeleted);
          const hoveredOther = findTopElementAt(nonSelected, world, state.camera.zoom);
          const parentFrame =
            selected[0].frameId
              ? elements.find((e) => e.id === selected[0].frameId && e.type === 'frame' && !e.isDeleted) ?? null
              : null;
          const targetBox =
            hoveredOther && hoveredOther.id !== parentFrame?.id
              ? getElementBounds(hoveredOther)
              : null;
          const parentBox = parentFrame ? getElementBounds(parentFrame) : null;
          this.ctx.setRedlineOverlay?.(computeAltRedlines(selBox, targetBox, parentBox));
        }
      } else {
        this.ctx.setRedlineOverlay?.(null);
      }

      let nextCursor: string | null = null;
      if (selected.length === 1) {
        const single = selected[0];
        if (single.type === 'callout' && !single.locked) {
          const relTail = single.tailPoint ?? { x: single.width * 0.22, y: single.height + 34 };
          const absTail = { x: single.x + relTail.x, y: single.y + relTail.y };
          const center = { x: single.x + single.width / 2, y: single.y + single.height / 2 };
          const rotatedTail = single.angle ? rotatePoint(absTail, center, single.angle) : absTail;
          if (Math.hypot(world.x - rotatedTail.x, world.y - rotatedTail.y) <= 12 / Math.max(0.4, state.camera.zoom)) {
            this.onCursorHint?.('crosshair');
            return;
          }
        }
        if (single.type === 'bezier' && single.bezierNodes && !single.locked) {
          const tol = 10 / Math.max(0.4, state.camera.zoom);
          const hitNode = single.bezierNodes.some((n) => {
            const ax = single.x + n.x;
            const ay = single.y + n.y;
            return (
              Math.hypot(world.x - ax, world.y - ay) <= tol ||
              Math.hypot(world.x - (ax + n.inX), world.y - (ay + n.inY)) <= tol ||
              Math.hypot(world.x - (ax + n.outX), world.y - (ay + n.outY)) <= tol
            );
          });
          if (hitNode) {
            this.onCursorHint?.('pointer');
            return;
          }
        }
        if (
          (single.type === 'arrow' || single.type === 'line') &&
          !single.locked &&
          (hitTestLinearPoint(single, world, state.camera.zoom) !== -1 ||
            hitTestGhostMidpoint(single, world, state.camera.zoom) !== -1)
        ) {
          nextCursor = 'pointer';
        } else {
          const bounds = getElementUnrotatedBounds(single);
          const center = {
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height / 2,
          };
          const localWorld = single.angle
            ? rotatePoint(world, center, -single.angle)
            : world;
          const h = hitTestTransformHandle(
            localWorld,
            bounds,
            !single.locked,
            state.camera.zoom,
          );
          nextCursor = h ? h.cursor : null;
        }
      } else if (selected.length > 1) {
        const gb = getGroupBounds(selected);
        if (gb) {
          const h = hitTestTransformHandle(world, gb, true, state.camera.zoom);
          nextCursor = h ? h.cursor : null;
        }
      }

      const hovered = findTopElementAt(elements, world, state.camera.zoom);
      if ((hovered?.id ?? null) !== state.hoveredId) {
        this.ctx.setAppState({ hoveredId: hovered?.id ?? null });
      }
      this.onCursorHint?.(nextCursor ?? (hovered ? 'move' : null));
      return;
    }

    if (this.mode === 'callout-tail' && this.resizeTarget) {
      this.moved = true;
      const box = getElementUnrotatedBounds(this.resizeTarget);
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const localW = this.resizeTarget.angle
        ? rotatePoint(world, center, -this.resizeTarget.angle)
        : world;
      const nextTail = {
        x: localW.x - this.resizeTarget.x,
        y: localW.y - this.resizeTarget.y,
      };
      const next = this.preElements.map((e) =>
        e.id === this.resizeTarget?.id
          ? { ...e, tailPoint: nextTail, version: e.version + 1 }
          : e,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (
      this.mode === 'bezier-node' &&
      this.resizeTarget &&
      this.resizeTarget.bezierNodes &&
      this.bezierNodeIndex >= 0
    ) {
      this.moved = true;
      const nodes = this.resizeTarget.bezierNodes.map((n, idx) => {
        if (idx !== this.bezierNodeIndex) return n;
        const rx = world.x - this.resizeTarget!.x;
        const ry = world.y - this.resizeTarget!.y;
        if (this.bezierEditKind === 'anchor') {
          return { ...n, x: rx, y: ry };
        }
        if (this.bezierEditKind === 'out') {
          const ox = rx - n.x;
          const oy = ry - n.y;
          return {
            ...n,
            outX: ox,
            outY: oy,
            inX: event.altKey ? n.inX : -ox,
            inY: event.altKey ? n.inY : -oy,
          };
        }
        const ix = rx - n.x;
        const iy = ry - n.y;
        return {
          ...n,
          inX: ix,
          inY: iy,
          outX: event.altKey ? n.outX : -ix,
          outY: event.altKey ? n.outY : -iy,
        };
      });
      const next = this.preElements.map((e) =>
        e.id === this.resizeTarget?.id
          ? { ...e, bezierNodes: nodes, version: e.version + 1 }
          : e,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (
      this.mode === 'crop-handle' &&
      this.resizeTarget &&
      this.resizeInitialBounds &&
      this.activeHandle &&
      this.cropInitial
    ) {
      this.moved = true;
      const dx = world.x - this.startWorld.x;
      const dy = world.y - this.startWorld.y;
      const init = this.resizeInitialBounds;
      const file = this.resizeTarget.fileId
        ? this.ctx.getScene().files[this.resizeTarget.fileId]
        : undefined;
      const natW = file?.width ?? init.width;
      const natH = file?.height ?? init.height;
      const nextCrop = { ...this.cropInitial };
      const stepX = (dx / Math.max(10, init.width)) * this.cropInitial.width;
      const stepY = (dy / Math.max(10, init.height)) * this.cropInitial.height;
      if (this.activeHandle.includes('e')) {
        nextCrop.width = Math.max(20, Math.min(natW - nextCrop.x, this.cropInitial.width + stepX));
      }
      if (this.activeHandle.includes('w')) {
        const shift = Math.max(-this.cropInitial.x, Math.min(this.cropInitial.width - 20, stepX));
        nextCrop.x = Math.max(0, this.cropInitial.x + shift);
        nextCrop.width = Math.max(20, this.cropInitial.width - shift);
      }
      if (this.activeHandle.includes('s')) {
        nextCrop.height = Math.max(20, Math.min(natH - nextCrop.y, this.cropInitial.height + stepY));
      }
      if (this.activeHandle.includes('n')) {
        const shift = Math.max(-this.cropInitial.y, Math.min(this.cropInitial.height - 20, stepY));
        nextCrop.y = Math.max(0, this.cropInitial.y + shift);
        nextCrop.height = Math.max(20, this.cropInitial.height - shift);
      }
      const next = resizeElementWithRelations(
        this.preElements,
        this.resizeTarget.id,
        this.resizeTarget,
        init,
        this.activeHandle,
        dx,
        dy,
        false,
      ).map((e) => (e.id === this.resizeTarget?.id ? { ...e, crop: nextCrop } : e));
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (this.mode === 'linear-point' && this.resizeTarget) {
      this.moved = true;
      const absPts = getAbsolutePoints(this.resizeTarget);
      const isStart = this.linearPointIndex === 0;
      const isEnd = this.linearPointIndex === absPts.length - 1;
      let targetPt = world;
      let bindTarget: BaseElement | null = null;

      if (isStart || isEnd) {
        const otherBoundId = isStart
          ? this.resizeTarget.endBinding?.elementId
          : this.resizeTarget.startBinding?.elementId;
        bindTarget = findBindableElementAt(
          this.preElements,
          world,
          otherBoundId ?? this.resizeTarget.id,
        );
        this.onBindHighlight?.(bindTarget?.id ?? null);
        if (bindTarget) {
          const refPt = isStart
            ? absPts[absPts.length - 1]
            : absPts[0];
          targetPt = computeBoundEndpoint(bindTarget, refPt);
        }
      } else {
        this.onBindHighlight?.(null);
      }

      let updated = updateLinearPoint(
        this.resizeTarget,
        this.linearPointIndex,
        targetPt,
      );
      if (isStart) {
        updated = {
          ...updated,
          startBinding: bindTarget ? createEndBinding(bindTarget, targetPt) : null,
        };
      } else if (isEnd) {
        updated = {
          ...updated,
          endBinding: bindTarget ? createEndBinding(bindTarget, targetPt) : null,
        };
      }

      const next = this.preElements.map((e) =>
        e.id === updated.id ? updated : e,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (
      this.mode === 'smart-handle' &&
      this.resizeTarget &&
      this.resizeInitialBounds &&
      this.smartHandleKind
    ) {
      this.moved = true;
      const rb = this.resizeInitialBounds;
      const center = { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 };
      const localW = this.resizeTarget.angle
        ? rotatePoint(world, center, -this.resizeTarget.angle)
        : world;

      let patch: Partial<BaseElement> = {};
      if (this.smartHandleKind === 'corner-radius') {
        const rawInset = Math.max(0, Math.min(localW.x - rb.x, localW.y - rb.y));
        const maxR = Math.floor(Math.min(rb.width / 2, rb.height / 2));
        const r = Math.min(maxR, Math.round(rawInset));
        patch = { cornerRadius: r, roundness: r > 0 };
      } else if (this.smartHandleKind === 'star-inner') {
        const dx = localW.x - center.x;
        const dy = localW.y - center.y;
        const outerR = Math.max(4, Math.min(rb.width, rb.height) / 2);
        const ratio = Math.max(0.15, Math.min(0.85, Math.hypot(dx, dy) / outerR));
        patch = { starInnerRatio: Number(ratio.toFixed(2)) };
      } else if (this.smartHandleKind === 'arc-start' || this.smartHandleKind === 'arc-end') {
        const deg = Math.round((Math.atan2(localW.y - center.y, localW.x - center.x) * 180) / Math.PI);
        patch =
          this.smartHandleKind === 'arc-start'
            ? { startAngle: deg }
            : { endAngle: deg };
      }

      const next = this.preElements.map((e) =>
        e.id === this.resizeTarget?.id
          ? bumpElementVersion({ ...e, ...patch })
          : e,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (
      this.mode === 'resize' &&
      this.resizeTarget &&
      this.resizeInitialBounds &&
      this.activeHandle
    ) {
      this.moved = true;
      const dx = world.x - this.startWorld.x;
      const dy = world.y - this.startWorld.y;
      let next = resizeElementWithRelations(
        this.preElements,
        this.resizeTarget.id,
        this.resizeTarget,
        this.resizeInitialBounds,
        this.activeHandle,
        dx,
        dy,
        event.shiftKey,
      );
      if (this.resizeTarget.type === 'frame') {
        const nextFrame = next.find((e) => e.id === this.resizeTarget?.id);
        if (nextFrame) {
          next = applyFrameConstraintsOnResize(next, this.resizeTarget, nextFrame);
        }
      }
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (
      this.mode === 'group-resize' &&
      this.resizeInitialBounds &&
      this.activeHandle
    ) {
      this.moved = true;
      const dx = world.x - this.startWorld.x;
      const dy = world.y - this.startWorld.y;
      const next = resizeGroupWithRelations(
        this.preElements,
        state.selectedIds,
        this.resizeInitialBounds,
        this.activeHandle,
        dx,
        dy,
        event.shiftKey,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (this.mode === 'rotate' && this.resizeTarget) {
      this.moved = true;
      const angle = computeAngleFromPointer(
        this.resizeTarget,
        world,
        event.shiftKey,
      );
      const next = rotateElementInList(
        this.preElements,
        this.resizeTarget.id,
        angle,
      );
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (this.mode === 'group-rotate' && this.resizeInitialBounds) {
      this.moved = true;
      const cx = this.resizeInitialBounds.x + this.resizeInitialBounds.width / 2;
      const cy = this.resizeInitialBounds.y + this.resizeInitialBounds.height / 2;
      const angleNow = Math.atan2(world.y - cy, world.x - cx);
      const delta = angleNow - this.lastGroupAngle;
      const next = rotateGroupInList(this.preElements, state.selectedIds, delta);
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (this.mode === 'move') {
      let dx = world.x - this.startWorld.x;
      let dy = world.y - this.startWorld.y;
      if (state.gridEnabled) {
        dx = Math.round(dx / state.gridSize) * state.gridSize;
        dy = Math.round(dy / state.gridSize) * state.gridSize;
      }

      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.moved = true;
      }

      const selectedPre = this.preElements.filter((e) =>
        state.selectedIds.includes(e.id),
      );
      const groupBox = getGroupBounds(selectedPre);

      if (state.snapToObjects && groupBox) {
        const shiftedBox: BoundingBox = {
          x: groupBox.x + dx,
          y: groupBox.y + dy,
          width: groupBox.width,
          height: groupBox.height,
        };
        const others = this.preElements.filter(
          (e) => !state.selectedIds.includes(e.id),
        );
        const snap = computeObjectSnapping(shiftedBox, others);
        dx += snap.dx;
        dy += snap.dy;
        this.onSnapGuides?.(snap.guides);
      } else {
        this.onSnapGuides?.([]);
      }

      const next = moveElementsWithRelations(
        this.preElements,
        state.selectedIds,
        dx,
        dy,
      );
      this.lastMoveDelta = { x: dx, y: dy };
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: next,
        recordHistory: false,
      });
      return;
    }

    if (this.mode === 'marquee') {
      const box = this.marquee.update(world);
      this.ctx.setMarqueeBox(box);
      if (box) {
        const ids = this.marquee.selectIntersecting(elements, box);
        this.ctx.setSelection(this.selectionMgr.expandWithGroups(elements, ids));
      }
    }
  }

  onPointerUp(): void {
    if (!this.ctx) return;

    if (
      (this.mode === 'move' ||
        this.mode === 'resize' ||
        this.mode === 'group-resize' ||
        this.mode === 'rotate' ||
        this.mode === 'group-rotate' ||
        this.mode === 'linear-point' ||
        this.mode === 'callout-tail' ||
        this.mode === 'bezier-node' ||
        this.mode === 'smart-handle' ||
        this.mode === 'crop-handle') &&
      this.moved
    ) {
      let current = this.ctx.getElements();
      // Reflow any Auto-Layout parent frame affected by child move/resize
      if (this.mode === 'move' || this.mode === 'resize') {
        const selectedSet = new Set(this.ctx.getAppState().selectedIds);
        const touchedFrames = new Set<string>();
        for (const el of current) {
          if (!selectedSet.has(el.id)) continue;
          if (el.type === 'frame' && el.autoLayout && el.autoLayout.direction !== 'none') {
            touchedFrames.add(el.id);
          } else if (el.frameId) {
            touchedFrames.add(el.frameId);
          }
        }
        for (const fid of touchedFrames) {
          current = applyFrameAutoLayout(current, fid);
        }
      }
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: this.preElements,
        recordHistory: false,
      });
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: current,
        recordHistory: true,
      });
      if (this.mode === 'move') {
        recordTransformDelta(
          current,
          this.ctx.getAppState().selectedIds,
          this.lastMoveDelta.x,
          this.lastMoveDelta.y,
        );
      }
    }

    this.onSnapGuides?.([]);
    this.ctx.setRedlineOverlay?.(null);
    this.lastMoveDelta = { x: 0, y: 0 };
    this.onBindHighlight?.(null);
    this.ctx.setMarqueeBox(null);
    this.marquee.end();
    this.mode = 'none';
    this.smartHandleKind = null;
    this.preElements = [];
    this.resizeTarget = null;
    this.resizeInitialBounds = null;
    this.activeHandle = null;
    this.moved = false;
  }

  onKeyDown(): void {}

  cancel(): void {
    if (this.moved && this.ctx && this.preElements.length > 0) {
      this.ctx.execute({
        type: 'REPLACE_ELEMENTS',
        payload: this.preElements,
        recordHistory: false,
      });
    }
    this.onSnapGuides?.([]);
    this.ctx?.setRedlineOverlay?.(null);
    this.onCursorHint?.(null);
    this.onBindHighlight?.(null);
    this.ctx?.setMarqueeBox(null);
    this.marquee.end();
    this.mode = 'none';
    this.smartHandleKind = null;
    this.moved = false;
  }
}
