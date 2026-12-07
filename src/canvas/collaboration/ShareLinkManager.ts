export function buildShareLink(roomId: string, key: string): string {
  const url = new URL(window.location.href);
  url.hash = `room=${encodeURIComponent(roomId)}&key=${encodeURIComponent(key)}`;
  return url.toString();
}

export function parseShareLinkFromLocation(): {
  roomId: string;
  key: string;
} | null {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const roomId = params.get('room');
  const key = params.get('key');
  if (!roomId || !key) return null;
  return { roomId, key };
}
