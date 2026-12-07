import type { CameraState, Collaborator, Point } from '../core/types';

export interface InterpolatedCursorState {
  id: string;
  name: string;
  color: string;
  current: Point;
  target: Point;
  lastUpdatedAt: number;
  selectedElementIds: string[];
  followingPresenter?: boolean;
}

export interface CollaboratorViewportBeacon {
  userId: string;
  name: string;
  color: string;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface PresenceSummary {
  onlineCount: number;
  activeDrawerCount: number;
  staleIds: string[];
  presenterId: string | null;
}

const PRESENCE_STALE_MS = 35_000;
const COLLAB_PALETTE = [
  '#4f46e5',
  '#059669',
  '#d97706',
  '#e11d48',
  '#0284c7',
  '#7c3aed',
  '#0d9488',
  '#c026d3',
];

export function pickDeterministicCollaboratorColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return COLLAB_PALETTE[Math.abs(hash) % COLLAB_PALETTE.length];
}

export class PresenceInterpolationManager {
  private readonly cursors = new Map<string, InterpolatedCursorState>();
  private presenterId: string | null = null;
  private readonly sharedCameras = new Map<string, CameraState>();

  public updateRemoteCollaborators(collaborators: Collaborator[], now = Date.now()): void {
    const incomingIds = new Set<string>();
    for (const c of collaborators) {
      incomingIds.add(c.id);
      const prev = this.cursors.get(c.id);
      const targetPt = c.cursor ?? prev?.target ?? { x: 0, y: 0 };
      if (!prev) {
        this.cursors.set(c.id, {
          id: c.id,
          name: c.name || 'Uczestnik',
          color: c.color || pickDeterministicCollaboratorColor(c.id),
          current: { ...targetPt },
          target: { ...targetPt },
          lastUpdatedAt: c.cursor ? now : now - 5000,
          selectedElementIds: c.selectedElementIds ?? c.selectedIds ?? [],
        });
      } else {
        prev.name = c.name || prev.name;
        prev.color = c.color || prev.color;
        if (c.cursor) {
          prev.target = { ...c.cursor };
          prev.lastUpdatedAt = now;
        }
        prev.selectedElementIds = c.selectedElementIds ?? c.selectedIds ?? prev.selectedElementIds;
      }
    }

    for (const key of this.cursors.keys()) {
      if (!incomingIds.has(key)) {
        this.cursors.delete(key);
        this.sharedCameras.delete(key);
        if (this.presenterId === key) this.presenterId = null;
      }
    }
  }

  public stepAnimation(alpha = 0.28): InterpolatedCursorState[] {
    const out: InterpolatedCursorState[] = [];
    for (const state of this.cursors.values()) {
      const dx = state.target.x - state.current.x;
      const dy = state.target.y - state.current.y;
      if (Math.hypot(dx, dy) < 0.6) {
        state.current = { ...state.target };
      } else {
        state.current = {
          x: state.current.x + dx * alpha,
          y: state.current.y + dy * alpha,
        };
      }
      out.push({ ...state, current: { ...state.current }, target: { ...state.target } });
    }
    return out;
  }

  public setPresenter(userId: string | null): void {
    this.presenterId = userId;
  }

  public getPresenterId(): string | null {
    return this.presenterId;
  }

  public recordRemoteCamera(userId: string, camera: CameraState): void {
    this.sharedCameras.set(userId, { ...camera });
  }

  public getFollowedCamera(): CameraState | null {
    if (!this.presenterId) return null;
    const cam = this.sharedCameras.get(this.presenterId);
    return cam ? { ...cam } : null;
  }

  public getPresenceSummary(now = Date.now()): PresenceSummary {
    const staleIds: string[] = [];
    let activeDrawerCount = 0;
    for (const c of this.cursors.values()) {
      if (now - c.lastUpdatedAt > PRESENCE_STALE_MS) {
        staleIds.push(c.id);
      } else {
        activeDrawerCount++;
      }
    }
    return {
      onlineCount: this.cursors.size,
      activeDrawerCount,
      staleIds,
      presenterId: this.presenterId,
    };
  }

  public buildViewportBeacons(
    viewportWidth: number,
    viewportHeight: number,
  ): CollaboratorViewportBeacon[] {
    const beacons: CollaboratorViewportBeacon[] = [];
    for (const [uid, cam] of this.sharedCameras.entries()) {
      const state = this.cursors.get(uid);
      if (!state) continue;
      const z = Math.max(0.1, cam.zoom);
      beacons.push({
        userId: uid,
        name: state.name,
        color: state.color,
        bounds: {
          x: -cam.scrollX,
          y: -cam.scrollY,
          width: viewportWidth / z,
          height: viewportHeight / z,
        },
      });
    }
    return beacons;
  }
}
