export interface RoomDescriptor {
  roomId: string;
  key: string;
}

export class RoomManager {
  private current: RoomDescriptor | null = null;

  createRoomId(): string {
    return `room_${Math.random().toString(36).slice(2, 10)}`;
  }

  join(roomId: string, key: string): RoomDescriptor {
    this.current = { roomId, key };
    return this.current;
  }

  leave(): void {
    this.current = null;
  }

  getCurrent(): RoomDescriptor | null {
    return this.current;
  }
}
