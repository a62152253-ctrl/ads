import {
  UnifiedCommandEngine,
  captureSceneWatermark,
  type ConflictResolutionPolicy,
  type EngineHostAdapter,
  type SceneWatermark,
  type UnifiedCommitOptions,
  type UnifiedCommitResult,
} from '../../core/commands/UnifiedCommandEngine';
import { createElement } from '../elements/ElementFactory';
import { deepCloneElement } from '../elements/BaseElement';
import { CanvasStore } from './CanvasStore';
import { CommandBus } from './CommandBus';
import { ElementRegistry } from './ElementRegistry';
import { HistoryManager } from './HistoryManager';
import { TransactionManager } from './TransactionManager';
import type {
  AppStateData,
  BaseElement,
  BinaryFileData,
  CameraState,
  CanvasCommand,
  CommandResult,
  CommandSource,
  ElementInput,
  ElementPatch,
  SceneData,
  SceneListener,
  ThemeMode,
  ToolId,
} from './types';

export type { SceneWatermark, UnifiedCommitOptions, UnifiedCommitResult, ConflictResolutionPolicy };

export interface ICanvasEngine {
  initialize(scene?: SceneData): void;
  getScene(): SceneData;
  getSelection(): string[];

  createElement(input: ElementInput): string;
  updateElement(id: string, patch: ElementPatch, recordHistory?: boolean): void;
  deleteElements(ids: string[]): void;

  execute(command: CanvasCommand): CommandResult;

  undo(): void;
  redo(): void;

  subscribe(listener: SceneListener): () => void;
  destroy(): void;
}

export class CanvasEngine implements ICanvasEngine {
  public readonly store = new CanvasStore();
  public readonly commands = new CommandBus();
  public readonly history = new HistoryManager();
  public readonly transactions = new TransactionManager();
  public readonly registry = new ElementRegistry();
  public readonly unified = new UnifiedCommandEngine();

  private readonly hostAdapter: EngineHostAdapter = {
    getElements: (includeDeleted = false) => this.store.scene.getElements(includeDeleted),
    getElementById: (id) => this.store.scene.getElementById(id),
    getSelection: () => this.getSelection(),
    getRevision: () => this.getSceneRevision(),
    getFingerprint: () => this.getSceneFingerprint(),
    beginTransaction: (label) => this.beginTransaction(label),
    commitTransaction: () => this.commitTransaction(),
    rollbackTransaction: () => this.rollbackTransaction(),
    replaceAll: (elements) => this.store.scene.replaceAll(elements),
    setAppState: (patch) => this.store.setAppState(patch),
    notify: () => this.store.notify(),
    emit: (event, payload) => this.store.events.emit(event, payload),
  };

  constructor() {
    this.commands.use((cmd, next) => {
      const normalized = this.unified.createCommand(cmd);
      const revBefore = this.getSceneRevision();
      const check = this.unified.validateBeforeExecute(normalized, {
        getElementById: (id) => this.store.scene.getElementById(id),
        getRevision: () => revBefore,
      });
      if (!check.ok) {
        this.unified.recordAudit({
          commandId: normalized.id,
          type: normalized.type,
          source: normalized.source,
          actorId: normalized.actorId,
          transactionId: normalized.transactionId,
          revisionBefore: revBefore,
          revisionAfter: revBefore,
          affectedIds: check.result.affectedIds ?? [],
          success: false,
          error: check.result.error,
          timestamp: normalized.timestamp,
          durationMs: 0,
        });
        return check.result;
      }
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const res = next(normalized);
      const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.unified.recordAudit({
        commandId: normalized.id,
        type: normalized.type,
        source: normalized.source,
        actorId: normalized.actorId,
        transactionId: normalized.transactionId,
        revisionBefore: revBefore,
        revisionAfter: this.getSceneRevision(),
        affectedIds: res.affectedIds ?? [],
        success: res.success,
        error: res.error,
        timestamp: normalized.timestamp,
        durationMs: Number((t1 - t0).toFixed(3)),
      });
      return res;
    });
    this.registerBuiltInCommands();
  }

  private registerBuiltInCommands(): void {
    this.commands.registerCommand('CREATE_ELEMENT', (cmd) => {
      const payload = cmd.payload as ElementInput;
      const id = this.createElement(payload, cmd.recordHistory ?? true);
      return { success: true, affectedIds: [id], data: { id } };
    });

    this.commands.registerCommand('CREATE_ELEMENTS_BATCH', (cmd) => {
      const inputs = (cmd.payload as ElementInput[]) ?? [];
      if (inputs.length === 0) return { success: true, affectedIds: [] };
      if (cmd.recordHistory !== false) {
        this.recordHistorySnapshot('Batch create');
      }
      const ids: string[] = [];
      const style = this.store.getAppState().currentStyle;
      for (const input of inputs) {
        const el = createElement(input, style);
        this.store.scene.addElement(el);
        ids.push(el.id);
      }
      this.store.events.emit('element:created', { ids });
      this.store.notify();
      return { success: true, affectedIds: ids };
    });

    this.commands.registerCommand('UPDATE_ELEMENT', (cmd) => {
      const { id, patch } = cmd.payload as { id: string; patch: ElementPatch };
      this.updateElement(id, patch, cmd.recordHistory ?? true);
      return { success: true, affectedIds: [id] };
    });

    this.commands.registerCommand('REPLACE_ELEMENTS', (cmd) => {
      const elements = (cmd.payload as BaseElement[]) ?? [];
      if (cmd.recordHistory !== false && !this.transactions.isActive()) {
        this.recordHistorySnapshot('Replace elements');
      }
      this.store.scene.replaceAll(elements);
      this.store.notify();
      return { success: true, affectedIds: elements.map((e) => e.id) };
    });

    this.commands.registerCommand('DELETE_ELEMENTS', (cmd) => {
      const ids = (cmd.payload as string[]) ?? [];
      this.deleteElements(ids);
      return { success: true, affectedIds: ids };
    });

    this.commands.registerCommand('SET_SELECTION', (cmd) => {
      const selectedIds = (cmd.payload as string[]) ?? [];
      this.store.setAppState({ selectedIds });
      this.store.events.emit('selection:changed', { selectedIds });
      return { success: true, affectedIds: selectedIds };
    });
  }

  initialize(scene?: SceneData): void {
    this.history.clear();
    this.store.loadScene(scene);
  }

  getScene(): SceneData {
    return this.store.getState().scene;
  }

  getAllElementsIncludingDeleted(): BaseElement[] {
    return this.store.getAllElementsIncludingDeleted();
  }

  getAppState(): AppStateData {
    return this.store.getAppState();
  }

  setAppState(patch: Partial<AppStateData>): void {
    this.store.setAppState(patch);
  }

  getSelection(): string[] {
    return this.store.getAppState().selectedIds;
  }

  addFile(file: BinaryFileData): void {
    this.store.addFile(file);
  }

  recordHistorySnapshot(label?: string): void {
    this.history.push({
      elements: this.store.scene.getElements(true),
      selectedIds: this.getSelection(),
      label,
    });
    this.emitHistoryState();
  }

  beginTransaction(label?: string): string {
    return this.transactions.begin(
      this.store.scene.getElements(true),
      this.getSelection(),
      label,
    );
  }

  commitTransaction(): void {
    const tx = this.transactions.commit();
    if (!tx) return;
    this.history.push({
      elements: tx.initialElements,
      selectedIds: tx.initialSelectedIds,
      label: tx.label,
    });
    this.emitHistoryState();
  }

  rollbackTransaction(): void {
    const tx = this.transactions.rollback();
    if (!tx) return;
    this.store.scene.replaceAll(tx.initialElements);
    this.store.setAppState({ selectedIds: tx.initialSelectedIds });
  }

  getSceneRevision(): number {
    return this.store.scene.getRevision();
  }

  getSceneFingerprint(): string {
    return this.store.scene.computeFingerprint();
  }

  captureWatermark(): SceneWatermark {
    return captureSceneWatermark(
      this.store.scene.getElements(true),
      this.getSceneRevision(),
      this.getSceneFingerprint(),
    );
  }

  commitProposal(options: UnifiedCommitOptions): UnifiedCommitResult {
    return this.unified.commitProposal(this.hostAdapter, options);
  }

  runInTransaction<T>(
    label: string,
    fn: () => T,
    _source: CommandSource = 'user',
  ): T {
    this.beginTransaction(label);
    try {
      const result = fn();
      this.commitTransaction();
      return result;
    } catch (err) {
      this.rollbackTransaction();
      throw err;
    }
  }

  /**
   * Commits a full multi-element mutation (such as an AI staging delivery)
   * as ONE single atomic transaction & ONE Undo/Redo history entry,
   * optionally preserving concurrent user edits when a watermark is supplied.
   */
  commitAtomicScene(options: {
    elements: BaseElement[];
    selectedIds?: string[];
    camera?: CameraState;
    theme?: ThemeMode;
    activeTool?: ToolId;
    label?: string;
    source?: CommandSource;
    actorId?: string;
    watermark?: SceneWatermark;
    allowLocked?: boolean;
    conflictPolicy?: ConflictResolutionPolicy;
  }): UnifiedCommitResult {
    if (options.watermark || (options.source && options.source !== 'user')) {
      return this.commitProposal({
        source: options.source ?? 'ai',
        actorId: options.actorId,
        label: options.label ?? 'Atomic commit',
        watermark: options.watermark,
        proposedElements: options.elements,
        selectedIds: options.selectedIds,
        camera: options.camera,
        theme: options.theme,
        activeTool: options.activeTool,
        allowLocked: options.allowLocked,
        conflictPolicy: options.conflictPolicy,
      });
    }

    const revBefore = this.getSceneRevision();
    this.beginTransaction(options.label ?? 'Atomic commit');
    try {
      const cloned = options.elements.map((e) => deepCloneElement(e));
      this.store.scene.replaceAll(cloned);
      const appPatch: Partial<AppStateData> = {};
      if (options.selectedIds !== undefined) {
        appPatch.selectedIds = [...options.selectedIds];
      }
      if (options.camera !== undefined) {
        appPatch.camera = { ...options.camera };
      }
      if (options.theme !== undefined) {
        appPatch.theme = options.theme;
      }
      if (options.activeTool !== undefined) {
        appPatch.activeTool = options.activeTool;
      }
      if (Object.keys(appPatch).length > 0) {
        this.store.setAppState(appPatch);
      } else {
        this.store.notify();
      }
      this.commitTransaction();
      const revAfter = this.getSceneRevision();
      return {
        success: true,
        committed: true,
        conflictDetected: false,
        revisionBefore: revBefore,
        revisionAfter: revAfter,
        mergedElements: cloned,
        conflicts: [],
        lockedBlockedIds: [],
        concurrentPreservedAddedIds: [],
        concurrentPreservedModifiedIds: [],
        aiAddedIds: [],
        aiModifiedIds: [],
        aiDeletedIds: [],
      };
    } catch (err) {
      this.rollbackTransaction();
      throw err;
    }
  }

  createElement(input: ElementInput, recordHistory = true): string {
    if (recordHistory && !this.transactions.isActive()) {
      this.recordHistorySnapshot('Create element');
    }
    const el = createElement(input, this.store.getAppState().currentStyle);
    this.store.scene.addElement(el);
    this.store.events.emit('element:created', { ids: [el.id] });
    this.store.notify();
    return el.id;
  }

  updateElement(
    id: string,
    patch: ElementPatch,
    recordHistory = true,
  ): void {
    if (recordHistory && !this.transactions.isActive()) {
      this.recordHistorySnapshot('Update element');
    }
    const updated = this.store.scene.updateElement(id, patch);
    if (updated) {
      this.store.events.emit('element:updated', { ids: [id] });
      this.store.notify();
    }
  }

  deleteElements(ids: string[]): void {
    if (ids.length === 0) return;
    if (!this.transactions.isActive()) {
      this.recordHistorySnapshot('Delete elements');
    }
    const deleted = this.store.scene.softDelete(ids);
    if (deleted.length > 0) {
      const deletedSet = new Set(deleted);
      const nextSelection = this.getSelection().filter(
        (id) => !deletedSet.has(id),
      );
      this.store.setAppState({ selectedIds: nextSelection });
      this.store.events.emit('element:deleted', { ids: deleted });
      this.store.notify();
    }
  }

  execute(command: CanvasCommand): CommandResult {
    return this.commands.execute(command);
  }

  undo(): void {
    const prev = this.history.undo({
      elements: this.store.scene.getElements(true),
      selectedIds: this.getSelection(),
    });
    if (!prev) return;
    this.store.scene.replaceAll(prev.elements);
    this.store.setAppState({ selectedIds: prev.selectedIds });
    this.emitHistoryState();
  }

  redo(): void {
    const next = this.history.redo({
      elements: this.store.scene.getElements(true),
      selectedIds: this.getSelection(),
    });
    if (!next) return;
    this.store.scene.replaceAll(next.elements);
    this.store.setAppState({ selectedIds: next.selectedIds });
    this.emitHistoryState();
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }

  canRedo(): boolean {
    return this.history.canRedo();
  }

  private emitHistoryState(): void {
    this.store.events.emit('history:changed', {
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
    });
  }

  subscribe(listener: SceneListener): () => void {
    return this.store.subscribe(listener);
  }

  destroy(): void {
    this.store.events.clear();
    this.history.clear();
  }
}
