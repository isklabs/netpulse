import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt, type KeyObject } from 'node:crypto';
import type { EncryptedCredentialPayload } from './types';
import type { RouterCredentialInput } from './router-crypto';

interface KeyBundle {
  publicKeyPem: string;
  privateKey: KeyObject;
  createdAt: number;
}

interface CredentialGlobals {
  __netpulseRouterKey?: KeyBundle;
}

const globals = globalThis as typeof globalThis & CredentialGlobals;
const MAX_USERNAME = 128;
const MAX_PASSWORD = 256;

function getKeyBundle(): KeyBundle {
  if (globals.__netpulseRouterKey) return globals.__netpulseRouterKey;
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  globals.__netpulseRouterKey = { publicKeyPem, privateKey, createdAt: Date.now() };
  return globals.__netpulseRouterKey;
}

/** Ephemeral in-process RSA key; rotates whenever the server restarts. */
export function getRouterEncryptionPublicKey(): { publicKey: string; algorithm: string } {
  return {
    publicKey: getKeyBundle().publicKeyPem,
    algorithm: 'RSA-OAEP-SHA256 + AES-256-GCM',
  };
}

function decodeBase64(value: string, expected: { min: number; max: number }, label: string): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error(`Invalid ${label} payload.`);
  }
  const buffer = Buffer.from(value, 'base64');
  if (buffer.length < expected.min || buffer.length > expected.max) throw new Error(`Invalid ${label} length.`);
  return buffer;
}

/**
 * Decrypt a hybrid credential payload entirely in memory. Never logs, caches or
 * persists plaintext credentials. Errors intentionally remain generic.
 */
export function decryptRouterCredentials(payload: EncryptedCredentialPayload): RouterCredentialInput {
  if (!getKeyBundle()) throw new Error('Router credential key is not ready.');
  const encryptedKey = decodeBase64(payload.encryptedKey, { min: 256, max: 256 }, 'encrypted key');
  const iv = decodeBase64(payload.iv, { min: 12, max: 12 }, 'IV');
  const ciphertext = decodeBase64(payload.ciphertext, { min: 17, max: 16_384 }, 'ciphertext');

  let rawAesKey: Buffer;
  try {
    rawAesKey = privateDecrypt(
      {
        key: getKeyBundle().privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      encryptedKey,
    );
  } catch {
    throw new Error('Could not decrypt router credentials.');
  }
  if (rawAesKey.length !== 32) throw new Error('Invalid credential key material.');

  let plaintext: string;
  try {
    const authTag = ciphertext.subarray(ciphertext.length - 16);
    const encrypted = ciphertext.subarray(0, ciphertext.length - 16);
    const decipher = createDecipheriv('aes-256-gcm', rawAesKey, iv);
    decipher.setAuthTag(authTag);
    plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Could not decrypt router credentials.');
  } finally {
    rawAesKey.fill(0);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(plaintext);
  } catch {
    throw new Error('Invalid router credential payload.');
  }
  const record = parsed as Partial<RouterCredentialInput>;
  if (typeof record.username !== 'string' || typeof record.password !== 'string') {
    throw new Error('Missing router username or password.');
  }
  const username = record.username.trim();
  const password = record.password;
  if (username.length === 0 || password.length === 0) {
    throw new Error('Router username and password are required.');
  }
  if (username.length > MAX_USERNAME || password.length > MAX_PASSWORD) {
    throw new Error('Router credentials exceed the allowed length.');
  }
  if (/[\u0000-\u001f]/.test(username) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(password)) {
    throw new Error('Router credentials contain unsupported control characters.');
  }
  return { username, password };
}
