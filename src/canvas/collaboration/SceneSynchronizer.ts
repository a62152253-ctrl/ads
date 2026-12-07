import type { BaseElement, BinaryFileData } from '../core/types';
import { deepCloneElement } from '../elements/BaseElement';
import {
  PropertyClockRegistry,
  applyPropertyOps,
  diffElementsToPropertyOps,
  reconcileElements,
  type PropertyMutationOp,
} from './ConflictResolver';

export class SceneSynchronizer {
  private lastSyncedSignature = '';
  private lastSyncedSnapshot: BaseElement[] = [];
  private knownFileIds = new Set<string>();
  public readonly clockRegistry = new PropertyClockRegistry();

  computeSignature(elements: BaseElement[]): string {
    return elements.map((e) => `${e.id}:${e.version}:${e.versionNonce}`).join('|');
  }

  shouldBroadcast(elements: BaseElement[]): boolean {
    const sig = this.computeSignature(elements);
    if (sig === this.lastSyncedSignature) return false;
    this.lastSyncedSignature = sig;
    return true;
  }

  seedInitialState(elements: BaseElement[], peerId: string, files?: Record<string, BinaryFileData>): void {
    this.lastSyncedSnapshot = elements.map((e) => deepCloneElement(e));
    this.lastSyncedSignature = this.computeSignature(elements);
    this.clockRegistry.seedFromElements(elements, peerId);
    this.knownFileIds.clear();
    if (files) {
      for (const fileId of Object.keys(files)) {
        this.knownFileIds.add(fileId);
      }
    }
  }

  extractDeltaOps(elements: BaseElement[], peerId: string): PropertyMutationOp[] {
    const ops = diffElementsToPropertyOps(
      this.lastSyncedSnapshot,
      elements,
      peerId,
      this.clockRegistry,
    );
    if (ops.length > 0) {
      this.lastSyncedSnapshot = elements.map((e) => deepCloneElement(e));
      this.lastSyncedSignature = this.computeSignature(elements);
    }
    return ops;
  }

  extractUnsentFiles(
    files?: Record<string, BinaryFileData>,
  ): Record<string, BinaryFileData> {
    if (!files) return {};
    const delta: Record<string, BinaryFileData> = {};
    for (const [id, file] of Object.entries(files)) {
      if (!this.knownFileIds.has(id)) {
        delta[id] = file;
        this.knownFileIds.add(id);
      }
    }
    return delta;
  }

  markFilesKnown(files?: Record<string, BinaryFileData>): void {
    if (!files) return;
    for (const id of Object.keys(files)) {
      this.knownFileIds.add(id);
    }
  }

  mergeIncomingOps(local: BaseElement[], ops: PropertyMutationOp[]): BaseElement[] {
    this.clockRegistry.seedFromElements(local, 'local');
    const merged = applyPropertyOps(local, ops, this.clockRegistry);
    this.lastSyncedSnapshot = merged.map((e) => deepCloneElement(e));
    this.lastSyncedSignature = this.computeSignature(merged);
    return merged;
  }

  mergeIncoming(
    local: BaseElement[],
    incoming: BaseElement[],
  ): BaseElement[] {
    const merged = reconcileElements(local, incoming);
    this.lastSyncedSnapshot = merged.map((e) => deepCloneElement(e));
    this.lastSyncedSignature = this.computeSignature(merged);
    return merged;
  }

  reset(): void {
    this.lastSyncedSignature = '';
    this.lastSyncedSnapshot = [];
    this.knownFileIds.clear();
    this.clockRegistry.clear();
  }
}
