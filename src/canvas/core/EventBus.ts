export type EventHandler<T = unknown> = (payload: T) => void;

export interface CanvasEvents {
  'element:created': { ids: string[] };
  'element:updated': { ids: string[] };
  'element:deleted': { ids: string[] };
  'selection:changed': { selectedIds: string[] };
  'scene:loaded': { elementCount: number };
  'history:changed': { canUndo: boolean; canRedo: boolean };
  'ai:transaction_committed': unknown;
  'ai:transaction_conflict': unknown;
  [customEvent: string]: unknown;
}

export class EventBus {
  private listeners = new Map<string, Set<EventHandler<unknown>>>();

  on<K extends keyof CanvasEvents>(
    event: K,
    handler: EventHandler<CanvasEvents[K]>,
  ): () => void {
    const key = String(event);
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => {
      set?.delete(handler as EventHandler<unknown>);
    };
  }

  emit<K extends keyof CanvasEvents>(event: K, payload: CanvasEvents[K]): void {
    const set = this.listeners.get(String(event));
    if (!set) return;
    for (const fn of set) {
      fn(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
