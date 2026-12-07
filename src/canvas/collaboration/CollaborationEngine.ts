import type { BaseElement, BinaryFileData, Collaborator, Point } from '../core/types';
import type { PropertyMutationOp } from './ConflictResolver';
import { EncryptionEngine } from './EncryptionEngine';
import { PresenceManager } from './PresenceManager';
import { ReconnectManager } from './ReconnectManager';
import { RemoteCursorManager } from './RemoteCursorManager';
import { RoomManager } from './RoomManager';
import { SceneSynchronizer } from './SceneSynchronizer';
import { buildShareLink } from './ShareLinkManager';
import { SocketTransport } from './SocketTransport';

export interface CollabPingNotification {
  id: string;
  fromId: string;
  fromName: string;
  targetName: string;
  message: string;
  elementId?: string;
  x?: number;
  y?: number;
  timestamp: number;
}

export function extractMentionedCollaborators(
  text: string,
  collaborators: Collaborator[],
): string[] {
  if (!text) return [];
  const matches = text.match(/@([a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ_.-]+)/g) ?? [];
  const names = matches.map((m) => m.slice(1).toLowerCase());
  if (names.length === 0) return [];
  const matched = new Set<string>();
  for (const raw of names) {
    const collab = collaborators.find((c) => c.name.toLowerCase().startsWith(raw));
    matched.add(collab ? collab.name : raw);
  }
  return Array.from(matched);
}

export class CollaborationEngine {
  public readonly encryption = new EncryptionEngine();
  public readonly rooms = new RoomManager();
  public readonly presence = new PresenceManager();
  public readonly cursors = new RemoteCursorManager(this.presence);
  public readonly transport = new SocketTransport();
  public readonly synchronizer = new SceneSynchronizer();
  public readonly reconnect = new ReconnectManager();

  private readonly peerId = `peer_${Math.random().toString(36).slice(2, 9)}`;
  private peerName = 'Użytkownik';
  private unsubTransport: (() => void) | null = null;
  private onRemoteScene: ((elements: BaseElement[], files?: Record<string, BinaryFileData>) => void) | null = null;
  private onPresenceChange: ((collabs: Collaborator[]) => void) | null = null;
  private onPingReceived: ((ping: CollabPingNotification) => void) | null = null;
  private getLocalElements: (() => BaseElement[]) | null = null;
  private getLocalFiles: (() => Record<string, BinaryFileData>) | null = null;

  isActive(): boolean {
    return this.rooms.getCurrent() !== null;
  }

  getTransportMode(): 'websocket' | 'broadcast' {
    return this.transport.hasWebSocket() ? 'websocket' : 'broadcast';
  }

  getShareUrl(): string | null {
    const room = this.rooms.getCurrent();
    return room ? buildShareLink(room.roomId, room.key) : null;
  }

  async startSession(options: {
    userName: string;
    roomId?: string;
    key?: string;
    wsUrl?: string;
    getLocalElements: () => BaseElement[];
    getLocalFiles?: () => Record<string, BinaryFileData>;
    onRemoteScene: (elements: BaseElement[], files?: Record<string, BinaryFileData>) => void;
    onPresenceChange: (collabs: Collaborator[]) => void;
    onPing?: (ping: CollabPingNotification) => void;
  }): Promise<{ roomId: string; key: string; shareUrl: string }> {
    this.stopSession();
    this.peerName = options.userName || 'Użytkownik';
    this.getLocalElements = options.getLocalElements;
    this.getLocalFiles = options.getLocalFiles ?? null;
    this.onRemoteScene = options.onRemoteScene;
    this.onPresenceChange = options.onPresenceChange;
    this.onPingReceived = options.onPing ?? null;

    const roomId = options.roomId || this.rooms.createRoomId();
    const key = options.key || (await this.encryption.generateRoomKey());
    // Validate key eagerly so invalid share links fail immediately
    await this.encryption.encryptJson({ ping: 1 }, key);

    const configuredWs =
      options.wsUrl?.trim() ||
      (typeof window !== 'undefined'
        ? (window as Window & { __COLLAB_WS_URL__?: string }).__COLLAB_WS_URL__?.trim() ||
          localStorage.getItem('excalicanvas_ws_url')?.trim() ||
          undefined
        : undefined);

    this.rooms.join(roomId, key);
    this.transport.connect(roomId, configuredWs);
    this.reconnect.reset();
    this.synchronizer.reset();
    this.synchronizer.seedInitialState(
      options.getLocalElements(),
      this.peerId,
      options.getLocalFiles?.(),
    );

    this.unsubTransport = this.transport.onMessage((env) => {
      if (env.senderId === this.peerId) return;
      const activeRoom = this.rooms.getCurrent();
      if (!activeRoom) return;

      void (async () => {
        try {
          if (env.kind === 'leave') {
            this.presence.remove(env.senderId);
            this.onPresenceChange?.(this.presence.getAll());
            return;
          }

          if (env.kind === 'hello') {
            const data = await this.encryption.decryptJson<{ name: string }>(
              { iv: env.iv, cipher: env.cipher },
              activeRoom.key,
            );
            this.cursors.updateCursor(env.senderId, data.name, { x: 0, y: 0 }, []);
            this.onPresenceChange?.(this.presence.getAll());
            if (this.getLocalElements) {
              const localElems = this.getLocalElements();
              if (localElems.length > 0) {
                const enc = await this.encryption.encryptJson(
                  { elements: localElems, files: this.getLocalFiles?.() ?? {} },
                  activeRoom.key,
                );
                this.transport.send({
                  senderId: this.peerId,
                  kind: 'scene',
                  iv: enc.iv,
                  cipher: enc.cipher,
                });
              }
            }
            return;
          }

          if (env.kind === 'cursor') {
            const data = await this.encryption.decryptJson<{
              name: string;
              cursor: Point;
              selectedIds: string[];
            }>({ iv: env.iv, cipher: env.cipher }, activeRoom.key);
            this.cursors.updateCursor(
              env.senderId,
              data.name,
              data.cursor,
              data.selectedIds,
            );
            this.onPresenceChange?.(this.presence.getAll());
            return;
          }

          if (env.kind === 'scene' && this.getLocalElements) {
            const data = await this.encryption.decryptJson<{
              elements: BaseElement[];
              files?: Record<string, BinaryFileData>;
            }>({ iv: env.iv, cipher: env.cipher }, activeRoom.key);
            this.synchronizer.markFilesKnown(data.files);
            const merged = this.synchronizer.mergeIncoming(
              this.getLocalElements(),
              data.elements,
            );
            const mergedFiles = data.files
              ? { ...(this.getLocalFiles?.() ?? {}), ...data.files }
              : undefined;
            this.onRemoteScene?.(merged, mergedFiles);
            return;
          }

          if (env.kind === 'ping') {
            const data = await this.encryption.decryptJson<CollabPingNotification>(
              { iv: env.iv, cipher: env.cipher },
              activeRoom.key,
            );
            this.onPingReceived?.(data);
            return;
          }

          if (env.kind === 'ops' && this.getLocalElements) {
            const data = await this.encryption.decryptJson<{
              ops: PropertyMutationOp[];
              files?: Record<string, BinaryFileData>;
            }>({ iv: env.iv, cipher: env.cipher }, activeRoom.key);
            this.synchronizer.markFilesKnown(data.files);
            const merged = this.synchronizer.mergeIncomingOps(
              this.getLocalElements(),
              data.ops ?? [],
            );
            const mergedFiles =
              data.files && Object.keys(data.files).length > 0
                ? { ...(this.getLocalFiles?.() ?? {}), ...data.files }
                : undefined;
            this.onRemoteScene?.(merged, mergedFiles);
          }
        } catch {
          // Ignore frames that fail AES-GCM decryption
        }
      })();
    });

    const helloEnc = await this.encryption.encryptJson(
      { name: this.peerName },
      key,
    );
    this.transport.send({
      senderId: this.peerId,
      kind: 'hello',
      iv: helloEnc.iv,
      cipher: helloEnc.cipher,
    });

    const shareUrl = buildShareLink(roomId, key);
    return { roomId, key, shareUrl };
  }

  async broadcastScene(
    elements: BaseElement[],
    files?: Record<string, BinaryFileData>,
  ): Promise<void> {
    const room = this.rooms.getCurrent();
    if (!room) return;

    const unsentFiles = this.synchronizer.extractUnsentFiles(files);
    const hasNewFiles = Object.keys(unsentFiles).length > 0;
    const ops = this.synchronizer.extractDeltaOps(elements, this.peerId);
    if (ops.length === 0 && !hasNewFiles) return;

    const enc = await this.encryption.encryptJson(
      { ops, files: hasNewFiles ? unsentFiles : undefined },
      room.key,
    );
    this.transport.send({
      senderId: this.peerId,
      kind: 'ops',
      iv: enc.iv,
      cipher: enc.cipher,
    });
  }

  async broadcastCursor(cursor: Point, selectedIds: string[]): Promise<void> {
    const room = this.rooms.getCurrent();
    if (!room) return;
    const enc = await this.encryption.encryptJson(
      { name: this.peerName, cursor, selectedIds },
      room.key,
    );
    this.transport.send({
      senderId: this.peerId,
      kind: 'cursor',
      iv: enc.iv,
      cipher: enc.cipher,
    });
  }

  async sendPing(options: {
    targetName: string;
    message: string;
    elementId?: string;
    x?: number;
    y?: number;
  }): Promise<CollabPingNotification> {
    const ping: CollabPingNotification = {
      id: `ping_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      fromId: this.peerId,
      fromName: this.peerName,
      targetName: options.targetName.trim() || 'Wszyscy',
      message: options.message.trim(),
      elementId: options.elementId,
      x: options.x,
      y: options.y,
      timestamp: Date.now(),
    };
    const room = this.rooms.getCurrent();
    if (room) {
      const enc = await this.encryption.encryptJson(ping, room.key);
      this.transport.send({
        senderId: this.peerId,
        kind: 'ping',
        iv: enc.iv,
        cipher: enc.cipher,
      });
    }
    return ping;
  }

  stopSession(): void {
    const room = this.rooms.getCurrent();
    if (room) {
      this.transport.send({
        senderId: this.peerId,
        kind: 'leave',
        iv: '',
        cipher: '',
      });
    }
    this.unsubTransport?.();
    this.unsubTransport = null;
    this.transport.disconnect();
    this.rooms.leave();
    this.presence.clear();
    this.onPresenceChange?.([]);
  }
}
