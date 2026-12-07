import { computeBoundEndpoint, createEndBinding, syncBoundArrows } from '../../connectors/ArrowBinding';
import { validateAndRepairBindings } from '../../connectors/BindingValidator';
import { routeElbowPoints, routeObstacleAvoidingElbow } from '../../connectors/ElbowRouting';
import { CanvasEngine } from '../../core/CanvasEngine';
import type {
  BaseElement,
  BinaryFileData,
  BoundingBox,
  CameraState,
  ElementInput,
  ElementPatch,
  Point,
  ThemeMode,
  ToolId,
} from '../../core/types';
import { bumpElementVersion, deepCloneElement } from '../../elements/BaseElement';
import { createElement } from '../../elements/ElementFactory';
import { createLinearElement } from '../../elements/LinearElement';
import { boundsCenter, getElementBounds, getGroupBounds } from '../../geometry/Bounds';
import { translateElement } from '../../geometry/TransformGeometry';
import { groupElements } from '../../selection/GroupManager';
import {
  createSmartElement,
  getSmartShapeManifest,
  getSmartWorldPorts,
  updateSmartElementProps,
} from '../../smart/coreRegistry';
import { updateElementFrontendCode } from '../../smart/codeBridge';
import { computeFitToContentCamera } from '../../viewport/FitToContent';
import type {
  CanvasSnapshotWatermark,
  ConcurrentChangeReport,
  VisibleCanvasStateInput,
} from '../pipeline/types';

export interface StagingCheckpoint {
  id: string;
  label: string;
  elements: BaseElement[];
  generatedIds: string[];
  modifiedPreservedIds: string[];
  removedIds: string[];
  refToElementId: Array<[string, string]>;
  sectionToFrameId: Array<[string, string]>;
  createdAt: number;
}

export interface StagingConnectorOptions {
  fromId: string;
  toId: string;
  label?: string;
  type?: 'arrow' | 'line';
  elbowed?: boolean;
  dashed?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  startArrowhead?: BaseElement['startArrowhead'];
  endArrowhead?: BaseElement['endArrowhead'];
  frameId?: string | null;
  ref?: string;
}

export function computeElementsWatermark(
  elements: BaseElement[],
  revision = 0,
): CanvasSnapshotWatermark {
  const active = elements.filter((e) => !e.isDeleted);
  const versionMap: Record<string, number> = {};
  const sigParts: string[] = [];
  for (const el of elements) {
    versionMap[el.id] = el.version;
    sigParts.push(
      `${el.id}:${el.version}:${el.versionNonce}:${el.isDeleted ? 1 : 0}:${Math.round(el.x)},${Math.round(el.y)},${Math.round(el.width)}x${Math.round(el.height)}`,
    );
  }
  const snapshotId = `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    snapshotId,
    capturedAt: Date.now(),
    revision,
    fingerprint: `rev=${revision}|n=${elements.length}|${sigParts.join(';')}`,
    activeElementIds: active.map((e) => e.id),
    elementVersionMap: versionMap,
  };
}

/**
 * Completely isolated Invisible Staging Canvas environment.
 * Uses a private CanvasEngine instance never attached to the visible UI or user Undo/Redo history.
 */
export class InvisibleStagingCanvas {
  private readonly engine: CanvasEngine;
  private readonly initialVisibleSnapshot: BaseElement[];
  private readonly watermark: CanvasSnapshotWatermark;
  private readonly preservedIds: Set<string>;
  private readonly allowedEditablePreservedIds: Set<string>;
  private readonly initialSelectedIds: string[];
  private readonly initialCamera: CameraState;
  private readonly initialTheme: ThemeMode;

  getInitialTheme(): ThemeMode {
    return this.initialTheme;
  }
  private readonly initialViewport: { width: number; height: number };

  private generatedIds = new Set<string>();
  private modifiedPreservedIds = new Set<string>();
  private removedIds = new Set<string>();
  private refToElementId = new Map<string, string>();
  private elementIdToRef = new Map<string, string>();
  private sectionToFrameId = new Map<string, string>();
  private checkpoints: StagingCheckpoint[] = [];
  private disposed = false;
  private operationCount = 0;

  private targetTheme: ThemeMode;
  private targetTool?: ToolId;
  private targetCamera?: CameraState;
  private targetSelectedIds?: string[];

  constructor(
    visibleState: VisibleCanvasStateInput,
    options?: { allowedEditablePreservedIds?: string[] },
  ) {
    this.engine = new CanvasEngine();
    this.initialVisibleSnapshot = visibleState.elements.map((el) => deepCloneElement(el));
    this.watermark = computeElementsWatermark(
      this.initialVisibleSnapshot,
      visibleState.revision ?? 0,
    );
    this.preservedIds = new Set(
      this.initialVisibleSnapshot.filter((e) => !e.isDeleted).map((e) => e.id),
    );
    this.allowedEditablePreservedIds = new Set(options?.allowedEditablePreservedIds ?? []);
    this.initialSelectedIds = [...visibleState.selectedIds];
    this.initialCamera = { ...visibleState.camera };
    this.initialTheme = visibleState.theme;
    this.targetTheme = visibleState.theme;
    this.targetTool = visibleState.activeTool;
    this.initialViewport = {
      width: Math.max(320, visibleState.viewportWidth || 1280),
      height: Math.max(240, visibleState.viewportHeight || 720),
    };

    const clonedFiles: Record<string, BinaryFileData> = {};
    for (const [k, v] of Object.entries(visibleState.files ?? {})) {
      clonedFiles[k] = { ...v };
    }

    this.engine.initialize({
      elements: this.initialVisibleSnapshot.map((el) => deepCloneElement(el)),
      files: clonedFiles,
      appState: {
        theme: visibleState.theme,
        camera: { ...visibleState.camera },
        selectedIds: [...visibleState.selectedIds],
        activeTool: visibleState.activeTool ?? 'select',
      },
    });
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('InvisibleStagingCanvas has already been disposed.');
    }
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public getWatermark(): CanvasSnapshotWatermark {
    return this.watermark;
  }

  public getViewport(): { width: number; height: number } {
    return { ...this.initialViewport };
  }

  public getInitialCamera(): CameraState {
    return { ...this.initialCamera };
  }

  public getInitialSelectedIds(): string[] {
    return [...this.initialSelectedIds];
  }

  public getTheme(): ThemeMode {
    return this.targetTheme;
  }

  public setTargetTheme(theme: ThemeMode): void {
    this.assertNotDisposed();
    this.targetTheme = theme;
    this.engine.setAppState({ theme });
  }

  public setTargetTool(tool: ToolId): void {
    this.assertNotDisposed();
    this.targetTool = tool;
    this.engine.setAppState({ activeTool: tool });
  }

  public getTargetTool(): ToolId | undefined {
    return this.targetTool;
  }

  public setTargetCamera(camera: CameraState): void {
    this.assertNotDisposed();
    this.targetCamera = { ...camera };
    this.engine.setAppState({ camera: { ...camera } });
  }

  public getTargetCamera(): CameraState | undefined {
    return this.targetCamera ? { ...this.targetCamera } : undefined;
  }

  public setTargetSelectedIds(ids: string[]): void {
    this.assertNotDisposed();
    this.targetSelectedIds = [...ids];
    this.engine.setAppState({ selectedIds: [...ids] });
  }

  public getTargetSelectedIds(): string[] | undefined {
    return this.targetSelectedIds ? [...this.targetSelectedIds] : undefined;
  }

  public getOperationCount(): number {
    return this.operationCount;
  }

  public getFiles(): Record<string, BinaryFileData> {
    this.assertNotDisposed();
    return this.engine.getScene().files;
  }

  public getAllElements(includeDeleted = false): BaseElement[] {
    this.assertNotDisposed();
    const list = includeDeleted
      ? this.engine.getAllElementsIncludingDeleted()
      : this.engine.getScene().elements;
    return list.map((e) => deepCloneElement(e));
  }

  public getGeneratedElements(): BaseElement[] {
    this.assertNotDisposed();
    return this.engine
      .getScene()
      .elements.filter((e) => !e.isDeleted && this.generatedIds.has(e.id))
      .map((e) => deepCloneElement(e));
  }

  public getPreservedElements(): BaseElement[] {
    this.assertNotDisposed();
    return this.engine
      .getScene()
      .elements.filter((e) => !e.isDeleted && this.preservedIds.has(e.id))
      .map((e) => deepCloneElement(e));
  }

  public getElementById(id: string): BaseElement | null {
    this.assertNotDisposed();
    const found = this.engine.store.scene.getElementById(id);
    return found ? deepCloneElement(found) : null;
  }

  public resolveRef(refOrId: string): string | null {
    const mapped = this.refToElementId.get(refOrId);
    if (mapped) return mapped;
    const direct = this.engine.store.scene.getElementById(refOrId);
    return direct ? direct.id : null;
  }

  public getElementIdForRef(ref: string): string | undefined {
    return this.refToElementId.get(ref);
  }

  public getRefForElementId(elementId: string): string | undefined {
    return this.elementIdToRef.get(elementId);
  }

  public getSectionFrameId(sectionId: string): string | undefined {
    return this.sectionToFrameId.get(sectionId);
  }

  public setSectionFrameId(sectionId: string, frameId: string): void {
    this.sectionToFrameId.set(sectionId, frameId);
  }

  public getGeneratedIds(): string[] {
    return Array.from(this.generatedIds);
  }

  public getPreservedIds(): string[] {
    return Array.from(this.preservedIds);
  }

  public isGeneratedId(id: string): boolean {
    return this.generatedIds.has(id);
  }

  public allowEditablePreservedIds(ids: string[]): void {
    for (const id of ids) {
      if (this.preservedIds.has(id)) {
        this.allowedEditablePreservedIds.add(id);
      }
    }
  }

  public createCheckpoint(label: string): string {
    this.assertNotDisposed();
    const id = `chk_${this.checkpoints.length + 1}_${Date.now().toString(36)}`;
    this.checkpoints.push({
      id,
      label,
      elements: this.getAllElements(true),
      generatedIds: Array.from(this.generatedIds),
      modifiedPreservedIds: Array.from(this.modifiedPreservedIds),
      removedIds: Array.from(this.removedIds),
      refToElementId: Array.from(this.refToElementId.entries()),
      sectionToFrameId: Array.from(this.sectionToFrameId.entries()),
      createdAt: Date.now(),
    });
    return id;
  }

  public restoreCheckpoint(checkpointId?: string): boolean {
    this.assertNotDisposed();
    const idx = checkpointId
      ? this.checkpoints.findIndex((c) => c.id === checkpointId)
      : this.checkpoints.length - 1;
    if (idx === -1) return false;
    const chk = this.checkpoints[idx];
    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: chk.elements.map((e) => deepCloneElement(e)),
      recordHistory: false,
    });
    this.generatedIds = new Set(chk.generatedIds);
    this.modifiedPreservedIds = new Set(chk.modifiedPreservedIds);
    this.removedIds = new Set(chk.removedIds);
    this.refToElementId = new Map(chk.refToElementId);
    this.elementIdToRef = new Map(chk.refToElementId.map(([r, id]) => [id, r]));
    this.sectionToFrameId = new Map(chk.sectionToFrameId);
    return true;
  }

  /**
   * Batch-inserts new elements into staging without affecting the visible canvas.
   */
  public batchAddElements(
    items: Array<{ element: BaseElement; ref?: string }>,
  ): string[] {
    this.assertNotDisposed();
    if (items.length === 0) return [];
    const current = this.engine.getAllElementsIncludingDeleted();
    const added: BaseElement[] = [];
    const createdIds: string[] = [];

    for (const item of items) {
      const cloned = deepCloneElement(item.element);
      added.push(cloned);
      createdIds.push(cloned.id);
      this.generatedIds.add(cloned.id);
      if (item.ref && item.ref.trim()) {
        this.refToElementId.set(item.ref.trim(), cloned.id);
        this.elementIdToRef.set(cloned.id, item.ref.trim());
      }
    }

    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: [...current, ...added],
      recordHistory: false,
    });
    this.operationCount += 1;
    return createdIds;
  }

  public addSmartBlock(options: {
    shapeId: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    props?: Record<string, unknown>;
    strokeColor?: string;
    backgroundColor?: string;
    frameId?: string | null;
    groupIds?: string[];
    ref?: string;
  }): BaseElement {
    this.assertNotDisposed();
    const manifest = getSmartShapeManifest(options.shapeId);
    let el = createSmartElement(options.shapeId, options.x, options.y, {
      width: options.width ?? manifest?.defaultSize.width,
      height: options.height ?? manifest?.defaultSize.height,
      props: options.props,
      groupIds: options.groupIds,
      style: {
        ...(manifest?.defaultStyle ?? {}),
        ...(options.strokeColor ? { strokeColor: options.strokeColor } : {}),
        ...(options.backgroundColor ? { backgroundColor: options.backgroundColor } : {}),
      },
    });
    if (options.frameId) {
      el = { ...el, frameId: options.frameId };
    }
    this.batchAddElements([{ element: el, ref: options.ref }]);
    return el;
  }

  public addNativeElement(input: ElementInput, ref?: string): BaseElement {
    this.assertNotDisposed();
    const el = createElement(input, this.engine.getAppState().currentStyle);
    this.batchAddElements([{ element: el, ref }]);
    return el;
  }

  public batchUpdateElements(
    updates: Array<{
      id: string;
      dx?: number;
      dy?: number;
      patch?: ElementPatch;
      smartProps?: Record<string, unknown>;
      frontendCode?: { html?: string; css?: string; enabled?: boolean };
    }>,
  ): string[] {
    this.assertNotDisposed();
    if (updates.length === 0) return [];
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const movedIds = new Set<string>();
    const updatedIds: string[] = [];

    let next = this.engine.getAllElementsIncludingDeleted().map((el) => {
      const upd = updateMap.get(el.id);
      if (!upd || el.isDeleted) return el;

      if (this.preservedIds.has(el.id) && !this.allowedEditablePreservedIds.has(el.id)) {
        // Protect unrelated user-created elements from accidental mutation
        return el;
      }
      if (this.preservedIds.has(el.id)) {
        this.modifiedPreservedIds.add(el.id);
      }

      let cur = deepCloneElement(el);
      const dx = upd.dx ?? 0;
      const dy = upd.dy ?? 0;
      if (dx !== 0 || dy !== 0) {
        cur = translateElement(cur, dx, dy);
        movedIds.add(cur.id);
      }
      if (upd.patch && Object.keys(upd.patch).length > 0) {
        const nextX = typeof upd.patch.x === 'number' ? upd.patch.x : cur.x;
        const nextY = typeof upd.patch.y === 'number' ? upd.patch.y : cur.y;
        if (nextX !== cur.x || nextY !== cur.y) {
          movedIds.add(cur.id);
        }
        if (
          (typeof upd.patch.width === 'number' && upd.patch.width !== cur.width) ||
          (typeof upd.patch.height === 'number' && upd.patch.height !== cur.height)
        ) {
          movedIds.add(cur.id);
        }
        cur = bumpElementVersion({ ...cur, ...upd.patch, id: cur.id });
      }
      if (upd.smartProps) {
        cur = updateSmartElementProps(cur, upd.smartProps);
      }
      if (upd.frontendCode) {
        cur = updateElementFrontendCode(cur, upd.frontendCode);
      }
      updatedIds.push(cur.id);
      return cur;
    });

    if (movedIds.size > 0) {
      next = syncBoundArrows(next, movedIds);
    }

    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: next,
      recordHistory: false,
    });
    this.operationCount += 1;
    return updatedIds;
  }

  public batchDeleteElements(ids: string[], allowPreserved = false): string[] {
    this.assertNotDisposed();
    const targetSet = new Set(ids);
    const deleted: string[] = [];
    const next = this.engine.getAllElementsIncludingDeleted().map((el) => {
      if (el.isDeleted || !targetSet.has(el.id)) return el;
      if (this.preservedIds.has(el.id) && !allowPreserved && !this.allowedEditablePreservedIds.has(el.id)) {
        return el;
      }
      deleted.push(el.id);
      this.removedIds.add(el.id);
      this.generatedIds.delete(el.id);
      return bumpElementVersion({ ...el, isDeleted: true });
    });

    if (deleted.length > 0) {
      this.engine.execute({
        type: 'REPLACE_ELEMENTS',
        payload: validateAndRepairBindings(next),
        recordHistory: false,
      });
      this.operationCount += 1;
    }
    return deleted;
  }

  public createBoundConnectors(specs: StagingConnectorOptions[]): string[] {
    this.assertNotDisposed();
    if (specs.length === 0) return [];
    const allActive = this.engine.getScene().elements;
    const byId = new Map(allActive.map((e) => [e.id, e]));
    const batch: Array<{ element: BaseElement; ref?: string }> = [];

    const faceBuckets = new Map<string, number[]>();
    const faceInfo = specs.map((spec, idx) => {
      const fromEl = byId.get(spec.fromId);
      const toEl = byId.get(spec.toId);
      if (!fromEl || !toEl) return null;
      const fromCenter = boundsCenter(getElementBounds(fromEl));
      const toCenter = boundsCenter(getElementBounds(toEl));
      const startSide = inferFaceSide(fromEl, toCenter);
      const endSide = inferFaceSide(toEl, fromCenter);
      const sKey = `${fromEl.id}:${startSide}`;
      const eKey = `${toEl.id}:${endSide}`;
      faceBuckets.set(sKey, [...(faceBuckets.get(sKey) ?? []), idx]);
      faceBuckets.set(eKey, [...(faceBuckets.get(eKey) ?? []), idx]);
      return { fromEl, toEl, fromCenter, toCenter, startSide, endSide, sKey, eKey };
    });

    // Sort each face bucket by perpendicular coordinate of the opposite endpoint to prevent local crossings
    for (const [key, list] of faceBuckets) {
      if (list.length < 2) continue;
      const [nodeId, side] = key.split(':');
      const verticalSpread = side === 'left' || side === 'right';
      list.sort((ia, ib) => {
        const infoA = faceInfo[ia]!;
        const infoB = faceInfo[ib]!;
        const oppA = infoA.fromEl.id === nodeId ? infoA.toCenter : infoA.fromCenter;
        const oppB = infoB.fromEl.id === nodeId ? infoB.toCenter : infoB.fromCenter;
        return verticalSpread ? oppA.y - oppB.y : oppA.x - oppB.x;
      });
    }

    for (let idx = 0; idx < specs.length; idx++) {
      const spec = specs[idx];
      const info = faceInfo[idx];
      if (!info) continue;
      const { fromEl, toEl, fromCenter, toCenter, startSide, endSide, sKey, eKey } = info;
      const sGroup = faceBuckets.get(sKey) ?? [idx];
      const eGroup = faceBuckets.get(eKey) ?? [idx];
      const sRank = Math.max(0, sGroup.indexOf(idx));
      const eRank = Math.max(0, eGroup.indexOf(idx));

      const pStart =
        sGroup.length > 1
          ? computeDistributedFacePoint(fromEl, startSide, sRank, sGroup.length)
          : chooseClosestWorldPoint(fromEl, toCenter);
      const pEnd =
        eGroup.length > 1
          ? computeDistributedFacePoint(toEl, endSide, eRank, eGroup.length)
          : chooseClosestWorldPoint(toEl, fromCenter);

      const elbowed = spec.elbowed ?? true;
      const stubDist = 24 + (Math.max(sRank, eRank) % 4) * 14;
      const absPoints = elbowed
        ? routeObstacleAvoidingElbow(pStart, pEnd, fromEl, toEl, allActive, stubDist)
        : [pStart, pEnd];
      const origin = absPoints[0];

      const connector = createLinearElement({
        type: spec.type === 'line' ? 'line' : 'arrow',
        x: origin.x,
        y: origin.y,
        width: Math.abs(pEnd.x - origin.x),
        height: Math.abs(pEnd.y - origin.y),
        points: absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
        startBinding: createEndBinding(fromEl, pStart),
        endBinding: createEndBinding(toEl, pEnd),
        elbowed,
        strokeStyle: spec.dashed ? 'dashed' : 'solid',
        strokeColor: spec.strokeColor ?? (this.targetTheme === 'dark' ? '#94a3b8' : '#334155'),
        strokeWidth: spec.strokeWidth ?? 1.75,
        startArrowhead: spec.startArrowhead ?? 'none',
        endArrowhead:
          spec.type === 'line' ? 'none' : (spec.endArrowhead ?? 'arrow'),
        text: spec.label,
        frameId: spec.frameId ?? null,
        customData: elbowed ? { smartRoute: true } : undefined,
      });

      batch.push({ element: connector, ref: spec.ref });
    }

    const createdIds = this.batchAddElements(batch);
    this.repairBindings();
    return createdIds;
  }

  public replaceStagingElements(nextElements: BaseElement[]): void {
    this.assertNotDisposed();
    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: nextElements.map((e) => deepCloneElement(e)),
      recordHistory: false,
    });
    this.operationCount += 1;
  }

  /**
   * Synchronizes the result of sequential AI canvas tool execution back into isolated staging,
   * accurately classifying created elements, modified preserved elements, and tombstoned deletions.
   */
  public syncToolExecutionResult(result: {
    elements: BaseElement[];
    selectedIds?: string[];
    theme?: ThemeMode;
    activeTool?: ToolId;
    camera?: CameraState;
    changedTheme?: boolean;
    changedTool?: boolean;
    changedCamera?: boolean;
    changedSelection?: boolean;
  }): { createdIds: string[]; updatedIds: string[]; deletedIds: string[] } {
    this.assertNotDisposed();
    const beforeAll = this.engine.getAllElementsIncludingDeleted();
    const beforeById = new Map(beforeAll.map((e) => [e.id, e]));
    const afterById = new Map(result.elements.map((e) => [e.id, e]));

    const createdIds: string[] = [];
    const updatedIds: string[] = [];
    const deletedIds: string[] = [];
    const nextElements: BaseElement[] = [];

    for (const rawEl of result.elements) {
      const cloned = deepCloneElement(rawEl);
      const prev = beforeById.get(cloned.id);
      if (!prev) {
        if (!cloned.isDeleted) {
          this.generatedIds.add(cloned.id);
          createdIds.push(cloned.id);
        }
        nextElements.push(cloned);
        continue;
      }

      if (cloned.isDeleted && !prev.isDeleted) {
        if (this.preservedIds.has(cloned.id)) {
          this.allowedEditablePreservedIds.add(cloned.id);
          this.removedIds.add(cloned.id);
        } else {
          this.generatedIds.delete(cloned.id);
        }
        deletedIds.push(cloned.id);
      } else if (
        cloned.version !== prev.version ||
        cloned.versionNonce !== prev.versionNonce ||
        cloned.updated !== prev.updated ||
        cloned.x !== prev.x ||
        cloned.y !== prev.y ||
        cloned.width !== prev.width ||
        cloned.height !== prev.height ||
        cloned.text !== prev.text ||
        cloned.name !== prev.name ||
        cloned.backgroundColor !== prev.backgroundColor ||
        cloned.strokeColor !== prev.strokeColor ||
        cloned.fillStyle !== prev.fillStyle ||
        cloned.strokeStyle !== prev.strokeStyle ||
        cloned.strokeWidth !== prev.strokeWidth ||
        cloned.opacity !== prev.opacity ||
        cloned.fontSize !== prev.fontSize ||
        cloned.cornerRadius !== prev.cornerRadius ||
        cloned.angle !== prev.angle ||
        cloned.locked !== prev.locked ||
        cloned.link !== prev.link ||
        cloned.revealed !== prev.revealed ||
        cloned.cropShape !== prev.cropShape ||
        cloned.frameId !== prev.frameId ||
        JSON.stringify(cloned.customData ?? null) !== JSON.stringify(prev.customData ?? null) ||
        JSON.stringify(cloned.effects ?? null) !== JSON.stringify(prev.effects ?? null)
      ) {
        if (this.preservedIds.has(cloned.id)) {
          this.allowedEditablePreservedIds.add(cloned.id);
          this.modifiedPreservedIds.add(cloned.id);
        }
        updatedIds.push(cloned.id);
      }
      nextElements.push(cloned);
    }

    for (const prev of beforeAll) {
      if (afterById.has(prev.id)) continue;
      if (!prev.isDeleted) {
        const tombstone: BaseElement = {
          ...deepCloneElement(prev),
          isDeleted: true,
          version: (prev.version ?? 0) + 1,
          versionNonce: Math.floor(Math.random() * 2_147_483_647) + 1,
          updated: Date.now(),
        };
        nextElements.push(tombstone);
        deletedIds.push(prev.id);
        if (this.preservedIds.has(prev.id)) {
          this.allowedEditablePreservedIds.add(prev.id);
          this.removedIds.add(prev.id);
        } else {
          this.generatedIds.delete(prev.id);
        }
      } else {
        nextElements.push(deepCloneElement(prev));
      }
    }

    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: validateAndRepairBindings(nextElements),
      recordHistory: false,
    });
    if (result.changedTheme && result.theme) {
      this.setTargetTheme(result.theme);
    }
    if (result.changedTool && result.activeTool) {
      this.setTargetTool(result.activeTool);
    }
    if (result.changedCamera && result.camera) {
      this.setTargetCamera(result.camera);
    }
    if (result.changedSelection && result.selectedIds) {
      this.setTargetSelectedIds(result.selectedIds);
    }
    this.operationCount += 1;
    return { createdIds, updatedIds, deletedIds };
  }

  public repairBindings(): void {
    this.assertNotDisposed();
    const repaired = validateAndRepairBindings(
      this.engine.getAllElementsIncludingDeleted(),
    );
    this.engine.execute({
      type: 'REPLACE_ELEMENTS',
      payload: repaired,
      recordHistory: false,
    });
  }

  public groupElementIds(ids: string[]): void {
    this.assertNotDisposed();
    const safeIds = ids.filter(
      (id) => this.generatedIds.has(id) || this.allowedEditablePreservedIds.has(id),
    );
    if (safeIds.length < 2) return;
    const grouped = groupElements(this.engine.getAllElementsIncludingDeleted(), safeIds);
    this.replaceStagingElements(grouped);
  }

  public wrapGeneratedInFrame(
    ids: string[],
    title: string,
    style?: { strokeColor?: string; backgroundColor?: string; padding?: number },
    sectionId?: string,
  ): BaseElement | null {
    this.assertNotDisposed();
    const targets = this.engine
      .getScene()
      .elements.filter((e) => !e.isDeleted && ids.includes(e.id));
    const box = getGroupBounds(targets);
    if (!box) return null;

    const pad = style?.padding ?? 32;
    const headerPad = 24;
    const frame = createElement({
      type: 'frame',
      x: Math.round(box.x - pad),
      y: Math.round(box.y - pad - headerPad),
      width: Math.round(box.width + pad * 2),
      height: Math.round(box.height + pad * 2 + headerPad),
      name: title,
      text: title,
      strokeColor: style?.strokeColor ?? '#6965db',
      backgroundColor: style?.backgroundColor ?? 'rgba(105, 101, 219, 0.05)',
    });

    this.generatedIds.add(frame.id);
    if (sectionId) {
      this.sectionToFrameId.set(sectionId, frame.id);
    }

    const idSet = new Set(ids);
    const all = this.engine.getAllElementsIncludingDeleted();
    const updated = [
      frame,
      ...all.map((el) =>
        idSet.has(el.id) && (this.generatedIds.has(el.id) || this.allowedEditablePreservedIds.has(el.id))
          ? bumpElementVersion({ ...el, frameId: frame.id })
          : el,
      ),
    ];
    this.replaceStagingElements(updated);
    return frame;
  }

  /**
   * Verifies that unrelated user-created elements have not been mutated or deleted.
   */
  public verifyPreservedIntegrity(): { ok: boolean; violatedIds: string[] } {
    this.assertNotDisposed();
    const currentById = new Map(
      this.engine.getAllElementsIncludingDeleted().map((e) => [e.id, e]),
    );
    const violatedIds: string[] = [];

    for (const orig of this.initialVisibleSnapshot) {
      if (orig.isDeleted) continue;
      if (this.allowedEditablePreservedIds.has(orig.id)) continue;
      const cur = currentById.get(orig.id);
      if (!cur || cur.isDeleted || cur.version !== orig.version || cur.versionNonce !== orig.versionNonce) {
        violatedIds.push(orig.id);
      }
    }
    return { ok: violatedIds.length === 0, violatedIds };
  }

  /**
   * Detects concurrent modifications made on the visible canvas while staging ran.
   */
  public detectConcurrentChanges(liveVisible: VisibleCanvasStateInput): ConcurrentChangeReport {
    const initialById = new Map(this.initialVisibleSnapshot.map((e) => [e.id, e]));
    const liveById = new Map(liveVisible.elements.map((e) => [e.id, e]));

    const addedByUserIds: string[] = [];
    const modifiedByUserIds: string[] = [];
    const deletedByUserIds: string[] = [];
    const conflictingIds: string[] = [];

    for (const [id, liveEl] of liveById.entries()) {
      const initEl = initialById.get(id);
      if (!initEl && !liveEl.isDeleted) {
        addedByUserIds.push(id);
        continue;
      }
      if (initEl) {
        if (!initEl.isDeleted && liveEl.isDeleted) {
          deletedByUserIds.push(id);
          if (this.modifiedPreservedIds.has(id)) {
            conflictingIds.push(id);
          }
        } else if (
          liveEl.version !== initEl.version ||
          liveEl.versionNonce !== initEl.versionNonce
        ) {
          modifiedByUserIds.push(id);
          if (this.modifiedPreservedIds.has(id)) {
            conflictingIds.push(id);
          }
        }
      }
    }

    for (const [id, initEl] of initialById.entries()) {
      if (!initEl.isDeleted && !liveById.has(id)) {
        deletedByUserIds.push(id);
        if (this.modifiedPreservedIds.has(id)) {
          conflictingIds.push(id);
        }
      }
    }

    const hasChanges =
      addedByUserIds.length > 0 ||
      modifiedByUserIds.length > 0 ||
      deletedByUserIds.length > 0;

    const summary = !hasChanges
      ? 'Brak równoległych zmian na widocznym płótnie.'
      : `Wykryto zmiany użytkownika podczas generacji: +${addedByUserIds.length} dod., ~${modifiedByUserIds.length} zm., -${deletedByUserIds.length} usun. (konflikty: ${conflictingIds.length}).`;

    return {
      hasChanges,
      hasConflict: conflictingIds.length > 0,
      addedByUserIds,
      modifiedByUserIds,
      deletedByUserIds,
      conflictingIds,
      summary,
    };
  }

  /**
   * Builds the final atomic merged element array preserving concurrent non-conflicting user edits
   * plus all generated/validated staging elements, preserving IDs, bindings, groups, styles, and custom HTML/CSS.
   */
  public buildAtomicDeliveryElements(liveVisible: VisibleCanvasStateInput): BaseElement[] {
    this.assertNotDisposed();
    const stagedAll = this.engine.getAllElementsIncludingDeleted();
    const stagedGenerated = stagedAll.filter(
      (e) => !e.isDeleted && this.generatedIds.has(e.id),
    );
    const stagedModifiedPreserved = new Map(
      stagedAll
        .filter((e) => this.modifiedPreservedIds.has(e.id) || this.removedIds.has(e.id))
        .map((e) => [e.id, e]),
    );

    const liveElements = liveVisible.elements.map((el) => {
      const stagedOverride = stagedModifiedPreserved.get(el.id);
      if (stagedOverride) {
        return deepCloneElement(stagedOverride);
      }
      return deepCloneElement(el);
    });

    const isBackLayer = (e: BaseElement) =>
      Boolean(e.customData && typeof e.customData === 'object' && (e.customData as { renderBehind?: unknown }).renderBehind);
    const stagedBack = stagedGenerated.filter(isBackLayer);
    const stagedFront = stagedGenerated.filter((e) => !isBackLayer(e));

    const combined = [
      ...stagedBack.map((e) => deepCloneElement(e)),
      ...liveElements,
      ...stagedFront.map((e) => deepCloneElement(e)),
    ];

    return validateAndRepairBindings(combined);
  }

  public computeDeliveryCamera(finalElements: BaseElement[]): CameraState {
    const genEls = finalElements.filter(
      (e) => !e.isDeleted && this.generatedIds.has(e.id),
    );
    const focusPool =
      genEls.length > 0
        ? genEls
        : finalElements.filter((e) => !e.isDeleted);

    return computeFitToContentCamera(
      focusPool,
      this.initialViewport.width,
      this.initialViewport.height,
      72,
    );
  }

  public getGeneratedBoundingBox(): BoundingBox | null {
    const genEls = this.getGeneratedElements();
    return getGroupBounds(genEls);
  }

  public getStagingStats(): {
    totalActive: number;
    generatedActive: number;
    preservedActive: number;
    modifiedPreserved: number;
    operationCount: number;
  } {
    const active = this.engine.getScene().elements;
    return {
      totalActive: active.length,
      generatedActive: active.filter((e) => this.generatedIds.has(e.id)).length,
      preservedActive: active.filter((e) => this.preservedIds.has(e.id)).length,
      modifiedPreserved: this.modifiedPreservedIds.size,
      operationCount: this.operationCount,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.checkpoints = [];
    this.refToElementId.clear();
    this.elementIdToRef.clear();
    this.sectionToFrameId.clear();
    this.generatedIds.clear();
    this.modifiedPreservedIds.clear();
    this.removedIds.clear();
    this.engine.destroy();
    this.disposed = true;
  }
}

function inferFaceSide(
  el: BaseElement,
  towardsPoint: Point,
): 'top' | 'right' | 'bottom' | 'left' {
  const b = getElementBounds(el);
  const c = boundsCenter(b);
  const dx = (towardsPoint.x - c.x) / Math.max(1, b.width / 2);
  const dy = (towardsPoint.y - c.y) / Math.max(1, b.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

function computeDistributedFacePoint(
  el: BaseElement,
  side: 'top' | 'right' | 'bottom' | 'left',
  rank: number,
  total: number,
): Point {
  const b = getElementBounds(el);
  const ratio = total <= 1 ? 0.5 : 0.22 + ((rank + 0.5) / total) * 0.56;
  if (side === 'left') return { x: b.x, y: b.y + b.height * ratio };
  if (side === 'right') return { x: b.x + b.width, y: b.y + b.height * ratio };
  if (side === 'top') return { x: b.x + b.width * ratio, y: b.y };
  return { x: b.x + b.width * ratio, y: b.y + b.height };
}

function chooseClosestWorldPoint(el: BaseElement, towardsPoint: Point): Point {
  const ports = getSmartWorldPorts(el);
  if (ports.length > 0) {
    let best = ports[0];
    let bestDist = Infinity;
    for (const port of ports) {
      const d = Math.hypot(port.point.x - towardsPoint.x, port.point.y - towardsPoint.y);
      if (d < bestDist) {
        bestDist = d;
        best = port;
      }
    }
    return best.point;
  }
  return computeBoundEndpoint(el, towardsPoint);
}

export function rerouteElbowConnector(
  connector: BaseElement,
  allElements: BaseElement[],
): BaseElement {
  if (connector.type !== 'arrow' && connector.type !== 'line') return connector;
  const byId = new Map(allElements.map((e) => [e.id, e]));
  const startTarget = connector.startBinding?.elementId
    ? byId.get(connector.startBinding.elementId)
    : undefined;
  const endTarget = connector.endBinding?.elementId
    ? byId.get(connector.endBinding.elementId)
    : undefined;

  if (!startTarget || !endTarget || startTarget.isDeleted || endTarget.isDeleted) {
    return connector;
  }

  const fromCenter = boundsCenter(getElementBounds(startTarget));
  const toCenter = boundsCenter(getElementBounds(endTarget));
  const startSide = inferFaceSide(startTarget, toCenter);
  const endSide = inferFaceSide(endTarget, fromCenter);

  // Check sibling connectors attached to the same faces so rerouting preserves clean multi-port spread
  const startSiblings = allElements
    .filter(
      (e) =>
        !e.isDeleted &&
        (e.type === 'arrow' || e.type === 'line') &&
        ((e.startBinding?.elementId === startTarget.id &&
          e.endBinding?.elementId &&
          byId.has(e.endBinding.elementId) &&
          inferFaceSide(startTarget, boundsCenter(getElementBounds(byId.get(e.endBinding.elementId)!))) === startSide) ||
          (e.endBinding?.elementId === startTarget.id &&
            e.startBinding?.elementId &&
            byId.has(e.startBinding.elementId) &&
            inferFaceSide(startTarget, boundsCenter(getElementBounds(byId.get(e.startBinding.elementId)!))) === startSide)),
    )
    .sort((a, b) => {
      const oppAId = a.startBinding?.elementId === startTarget.id ? a.endBinding?.elementId : a.startBinding?.elementId;
      const oppBId = b.startBinding?.elementId === startTarget.id ? b.endBinding?.elementId : b.startBinding?.elementId;
      const oppA = oppAId && byId.has(oppAId) ? boundsCenter(getElementBounds(byId.get(oppAId)!)) : fromCenter;
      const oppB = oppBId && byId.has(oppBId) ? boundsCenter(getElementBounds(byId.get(oppBId)!)) : fromCenter;
      return startSide === 'left' || startSide === 'right' ? oppA.y - oppB.y : oppA.x - oppB.x;
    });

  const endSiblings = allElements
    .filter(
      (e) =>
        !e.isDeleted &&
        (e.type === 'arrow' || e.type === 'line') &&
        ((e.endBinding?.elementId === endTarget.id &&
          e.startBinding?.elementId &&
          byId.has(e.startBinding.elementId) &&
          inferFaceSide(endTarget, boundsCenter(getElementBounds(byId.get(e.startBinding.elementId)!))) === endSide) ||
          (e.startBinding?.elementId === endTarget.id &&
            e.endBinding?.elementId &&
            byId.has(e.endBinding.elementId) &&
            inferFaceSide(endTarget, boundsCenter(getElementBounds(byId.get(e.endBinding.elementId)!))) === endSide)),
    )
    .sort((a, b) => {
      const oppAId = a.endBinding?.elementId === endTarget.id ? a.startBinding?.elementId : a.endBinding?.elementId;
      const oppBId = b.endBinding?.elementId === endTarget.id ? b.startBinding?.elementId : b.endBinding?.elementId;
      const oppA = oppAId && byId.has(oppAId) ? boundsCenter(getElementBounds(byId.get(oppAId)!)) : toCenter;
      const oppB = oppBId && byId.has(oppBId) ? boundsCenter(getElementBounds(byId.get(oppBId)!)) : toCenter;
      return endSide === 'left' || endSide === 'right' ? oppA.y - oppB.y : oppA.x - oppB.x;
    });

  const sRank = Math.max(0, startSiblings.findIndex((s) => s.id === connector.id));
  const eRank = Math.max(0, endSiblings.findIndex((s) => s.id === connector.id));

  const pStart =
    startSiblings.length > 1
      ? computeDistributedFacePoint(startTarget, startSide, sRank, startSiblings.length)
      : chooseClosestWorldPoint(startTarget, toCenter);
  const pEnd =
    endSiblings.length > 1
      ? computeDistributedFacePoint(endTarget, endSide, eRank, endSiblings.length)
      : chooseClosestWorldPoint(endTarget, fromCenter);

  const stubDist = 24 + (Math.max(sRank, eRank) % 4) * 14;
  const absPoints = connector.elbowed
    ? routeObstacleAvoidingElbow(pStart, pEnd, startTarget, endTarget, allElements, stubDist)
    : routeElbowPoints(pStart, pEnd, startTarget, endTarget);
  const origin = absPoints[0];

  return bumpElementVersion({
    ...connector,
    x: origin.x,
    y: origin.y,
    width: Math.abs(pEnd.x - origin.x),
    height: Math.abs(pEnd.y - origin.y),
    points: absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })),
    startBinding: createEndBinding(startTarget, pStart),
    endBinding: createEndBinding(endTarget, pEnd),
  });
}
