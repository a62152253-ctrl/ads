export interface CachedElementBitmap {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export class RenderCache {
  private entries = new Map<string, { signature: string; bitmap: CachedElementBitmap }>();
  private readonly maxEntries = 400;

  get(id: string, signature: string): CachedElementBitmap | null {
    const entry = this.entries.get(id);
    if (!entry || entry.signature !== signature) return null;
    return entry.bitmap;
  }

  set(id: string, signature: string, bitmap: CachedElementBitmap): void {
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }
    this.entries.set(id, { signature, bitmap });
  }

  invalidate(id: string): void {
    this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
  }
}
