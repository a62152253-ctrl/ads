export interface TransportEnvelope {
  senderId: string;
  kind: 'scene' | 'ops' | 'files' | 'cursor' | 'leave' | 'hello' | 'ping';
  iv: string;
  cipher: string;
}

export type TransportMessageHandler = (msg: TransportEnvelope) => void;

/**
 * Dual transport: works cross-tab via BroadcastChannel out-of-the-box without an
 * external WS server, and optionally bridges to a WebSocket server if configured.
 */
export class SocketTransport {
  private channel: BroadcastChannel | null = null;
  private socket: WebSocket | null = null;
  private handlers = new Set<TransportMessageHandler>();

  connect(roomId: string, wsUrl?: string): void {
    this.disconnect();

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`excalicanvas_room_${roomId}`);
      this.channel.onmessage = (event) => {
        this.emit(event.data as TransportEnvelope);
      };
    }

    if (wsUrl) {
      try {
        this.socket = new WebSocket(`${wsUrl}?room=${encodeURIComponent(roomId)}`);
        this.socket.onmessage = (event) => {
          try {
            const parsed = JSON.parse(String(event.data)) as TransportEnvelope;
            this.emit(parsed);
          } catch {
            // Ignore malformed socket frames
          }
        };
      } catch {
        this.socket = null;
      }
    }
  }

  hasWebSocket(): boolean {
    return this.socket !== null;
  }

  send(envelope: TransportEnvelope): void {
    this.channel?.postMessage(envelope);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(envelope));
    }
  }

  onMessage(handler: TransportMessageHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private emit(msg: TransportEnvelope): void {
    for (const fn of this.handlers) {
      fn(msg);
    }
  }

  disconnect(): void {
    this.channel?.close();
    this.channel = null;
    this.socket?.close();
    this.socket = null;
  }
}
