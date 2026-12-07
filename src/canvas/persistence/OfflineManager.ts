export type OnlineStatusListener = (isOnline: boolean) => void;

export class OfflineManager {
  private online =
    typeof navigator !== 'undefined' ? navigator.onLine : true;
  private listeners = new Set<OnlineStatusListener>();
  private boundOnline = () => this.setOnline(true);
  private boundOffline = () => this.setOnline(false);

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.boundOnline);
      window.addEventListener('offline', this.boundOffline);
    }
  }

  private setOnline(status: boolean): void {
    this.online = status;
    for (const fn of this.listeners) {
      fn(status);
    }
  }

  isOnline(): boolean {
    return this.online;
  }

  subscribe(listener: OnlineStatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.boundOnline);
      window.removeEventListener('offline', this.boundOffline);
    }
    this.listeners.clear();
  }
}
