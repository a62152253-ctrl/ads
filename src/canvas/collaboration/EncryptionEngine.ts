function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export class EncryptionEngine {
  async generateRoomKey(): Promise<string> {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 128 },
      true,
      ['encrypt', 'decrypt'],
    );
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    return bytesToBase64Url(raw);
  }

  private async importKey(keyString: string): Promise<CryptoKey> {
    const raw = base64UrlToBytes(keyString);
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
  }

  async encryptJson(
    payload: unknown,
    keyString: string,
  ): Promise<{ iv: string; cipher: string }> {
    const key = await this.importKey(keyString);
    const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded,
    );
    return {
      iv: bytesToBase64Url(iv),
      cipher: bytesToBase64Url(new Uint8Array(cipherBuf)),
    };
  }

  async decryptJson<T>(
    encrypted: { iv: string; cipher: string },
    keyString: string,
  ): Promise<T> {
    const key = await this.importKey(keyString);
    const iv = base64UrlToBytes(encrypted.iv);
    const cipher = base64UrlToBytes(encrypted.cipher);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher,
    );
    return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
  }
}
