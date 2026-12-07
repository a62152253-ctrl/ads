import type { Collaborator, Point } from '../core/types';
import { PresenceManager } from './PresenceManager';

export class RemoteCursorManager {
  constructor(private readonly presence: PresenceManager) {}

  updateCursor(
    peerId: string,
    name: string,
    cursor: Point,
    selectedIds: string[],
  ): void {
    this.presence.upsert({
      id: peerId,
      name,
      color: this.presence.pickColor(peerId),
      cursor,
      selectedIds,
      lastSeen: Date.now(),
    });
  }

  getActiveCursors(): Collaborator[] {
    return this.presence.getAll();
  }
}
