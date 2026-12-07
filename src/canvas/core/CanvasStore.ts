import { createInitialAppState } from './AppState';
import { EventBus } from './EventBus';
import { Scene } from './Scene';
import type {
  AppStateData,
  BinaryFileData,
  SceneData,
  SceneListener,
} from './types';

export class CanvasStore {
  public readonly scene = new Scene();
  public readonly events = new EventBus();
  private files: Record<string, BinaryFileData> = {};
  private appState: AppStateData = createInitialAppState();
  private listeners = new Set<SceneListener>();

  getState(): { scene: SceneData; appState: AppStateData } {
    return {
      scene: {
        elements: this.scene.getElements(),
        files: this.files,
        appState: this.appState,
      },
      appState: this.appState,
    };
  }

  getAllElementsIncludingDeleted() {
    return this.scene.getElements(true);
  }

  getFiles(): Record<string, BinaryFileData> {
    return this.files;
  }

  addFile(file: BinaryFileData): void {
    this.files = { ...this.files, [file.id]: file };
    this.notify();
  }

  setFiles(files: Record<string, BinaryFileData>): void {
    this.files = { ...files };
    this.notify();
  }

  getAppState(): AppStateData {
    return this.appState;
  }

  setAppState(patch: Partial<AppStateData>): void {
    this.appState = {
      ...this.appState,
      ...patch,
      camera: patch.camera
        ? { ...this.appState.camera, ...patch.camera }
        : this.appState.camera,
      currentStyle: patch.currentStyle
        ? { ...this.appState.currentStyle, ...patch.currentStyle }
        : this.appState.currentStyle,
    };
    this.notify();
  }

  loadScene(data?: SceneData): void {
    this.scene.replaceAll(data?.elements ?? []);
    this.files = data?.files ? { ...data.files } : {};
    if (data?.appState) {
      this.appState = createInitialAppState({
        ...this.appState,
        ...data.appState,
      });
    }
    this.events.emit('scene:loaded', {
      elementCount: this.scene.getElements().length,
    });
    this.notify();
  }

  subscribe(listener: SceneListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notify(): void {
    const { scene, appState } = this.getState();
    for (const listener of this.listeners) {
      listener(scene, appState);
    }
  }
}
