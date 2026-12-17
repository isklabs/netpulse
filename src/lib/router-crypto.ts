import type { EncryptedCredentialPayload } from './types';

export interface RouterCredentialInput {
  username: string;
  password: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index] ?? 0);
  }
  return btoa(binary);
}

function pemToDer(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/**
 * Hybrid encryption for router credentials:
 *  - AES-256-GCM encrypts the JSON credential payload with a one-time key + IV.
 *  - RSA-OAEP(SHA-256) encrypts that AES key with the server's ephemeral key.
 *
 * The browser never sends plaintext credentials and the server never persists
 * the ciphertext or plaintext. Works in browsers and Node's WebCrypto (tests).
 */
export async function encryptRouterCredentials(
  publicKeyPem: string,
  credentials: RouterCredentialInput,
): Promise<EncryptedCredentialPayload> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto is unavailable in this runtime.');
  const publicKey = await subtle.importKey(
    'spki',
    pemToDer(publicKeyPem) as BufferSource,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  );
  const aesKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(credentials));
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plaintext));
  const rawAesKey = new Uint8Array(await subtle.exportKey('raw', aesKey));
  const encryptedKey = new Uint8Array(await subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawAesKey));

  return {
    encryptedKey: bytesToBase64(encryptedKey),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}
