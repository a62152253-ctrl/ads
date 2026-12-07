import type { Collaborator } from '../core/types';

const PALETTE = [
  '#e03131',
  '#2f9e44',
  '#1971c2',
  '#f08c00',
  '#7950f2',
  '#0ca678',
];

export class PresenceManager {
  private collaborators = new Map<string, Collaborator>();

  pickColor(peerId: string): string {
    let hash = 0;
    for (let i = 0; i < peerId.length; i++) {
      hash = (hash * 31 + peerId.charCodeAt(i)) | 0;
    }
    return PALETTE[Math.abs(hash) % PALETTE.length];
  }

  upsert(collaborator: Collaborator): void {
    this.collaborators.set(collaborator.id, {
      ...collaborator,
      lastSeen: Date.now(),
    });
  }

  remove(id: string): void {
    this.collaborators.delete(id);
  }

  pruneStale(maxAgeMs = 15000): void {
    const now = Date.now();
    for (const [id, c] of this.collaborators.entries()) {
      if (now - c.lastSeen > maxAgeMs) {
        this.collaborators.delete(id);
      }
    }
  }

  getAll(): Collaborator[] {
    this.pruneStale();
    return Array.from(this.collaborators.values());
  }

  clear(): void {
    this.collaborators.clear();
  }
}
