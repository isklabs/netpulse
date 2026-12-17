import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { StorageBackendStatus } from './types';

const DEFAULT_DATA_DIR = path.join(process.cwd(), '.data');
const STORE_FILE = /^[A-Za-z0-9._-]+\.json$/;
const STALE_TMP_MAX_AGE_MS = 5 * 60_000;
const FALLBACK_FS_ERROR_CODES = new Set(['EROFS', 'EACCES', 'EPERM']);
export const MAX_MEMORY_FALLBACK_FILES = 32;
export const MAX_MEMORY_FALLBACK_BYTES = 2 * 1024 * 1024;

type DiskBackendStatus = Exclude<StorageBackendStatus, 'demo'>;

interface StorageGlobals {
  __netpulseMemoryFiles?: Map<string, string>;
  __netpulseStorageBackend?: DiskBackendStatus;
  __netpulseStorageFallbackReason?: string | null;
}

const storageGlobals = globalThis as typeof globalThis & StorageGlobals;

/** Read the directory lazily so tests and launchers can override it. */
function dataDir(): string {
  return process.env.NETPULSE_DATA_DIR?.trim() || DEFAULT_DATA_DIR;
}

function assertSafeFileName(fileName: string): void {
  if (!STORE_FILE.test(fileName) || fileName.includes('..')) throw new Error('Unsafe store file name.');
}

/** True for read-only/permission filesystem errors that should switch to memory fallback. */
export function isFilesystemFallbackError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && FALLBACK_FS_ERROR_CODES.has(code);
}

function memoryFiles(): Map<string, string> {
  storageGlobals.__netpulseMemoryFiles ??= new Map<string, string>();
  return storageGlobals.__netpulseMemoryFiles;
}

function envPositiveInt(name: string, fallback: number): number {
  const raw = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export function memoryFallbackMaxFiles(): number {
  return envPositiveInt('NETPULSE_MEMORY_FALLBACK_MAX_FILES', MAX_MEMORY_FALLBACK_FILES);
}

export function memoryFallbackMaxBytes(): number {
  return envPositiveInt('NETPULSE_MEMORY_FALLBACK_MAX_BYTES', MAX_MEMORY_FALLBACK_BYTES);
}

/**
 * FIFO-evict oldest entries from an insertion-ordered Map until both the entry
 * count and total byte budget are respected. Returns the number of evictions.
 */
export function pruneMemoryFallbackEntries<T>(
  entries: Map<string, T>,
  sizeOf: (value: T) => number,
  maxEntries: number,
  maxBytes: number,
): number {
  const entryLimit = Math.max(0, Math.floor(maxEntries));
  const byteLimit = Math.max(0, Math.floor(maxBytes));
  let evicted = 0;
  while (entries.size > entryLimit) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    entries.delete(oldest.value);
    evicted += 1;
  }
  let totalBytes = 0;
  for (const value of entries.values()) totalBytes += Math.max(0, sizeOf(value));
  while (totalBytes > byteLimit && entries.size > 0) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    const value = entries.get(oldest.value);
    entries.delete(oldest.value);
    if (value !== undefined) totalBytes -= Math.max(0, sizeOf(value));
    evicted += 1;
  }
  return evicted;
}

function setMemoryFile(target: string, payload: string): void {
  const files = memoryFiles();
  files.delete(target);
  files.set(target, payload);
  pruneMemoryFallbackEntries(
    files,
    (value) => Buffer.byteLength(value, 'utf8'),
    memoryFallbackMaxFiles(),
    memoryFallbackMaxBytes(),
  );
}

export function getMemoryFallbackStats(): { files: number; bytes: number } {
  let bytes = 0;
  for (const payload of memoryFiles().values()) bytes += Buffer.byteLength(payload, 'utf8');
  return { files: memoryFiles().size, bytes };
}

function markMemoryFallback(error: unknown): void {
  storageGlobals.__netpulseStorageBackend = 'memory-fallback';
  storageGlobals.__netpulseStorageFallbackReason =
    error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? 'filesystem error')
      : String(error);
}

export function getStorageBackendStatus(): DiskBackendStatus {
  return storageGlobals.__netpulseStorageBackend ?? 'local-disk';
}

export function getStorageFallbackReason(): string | null {
  return storageGlobals.__netpulseStorageFallbackReason ?? null;
}

const sweepByDir = new Map<string, Promise<void>>();

/**
 * Remove leftover atomic-write temp files older than maxAgeMs inside dir.
 * Fresh .tmp files are preserved because another writer may still be using them.
 */
export async function cleanupStaleTempFilesInDir(
  dir: string,
  maxAgeMs = STALE_TMP_MAX_AGE_MS,
  now = Date.now(),
): Promise<number> {
  let entries: Array<{ name: string; isFile: boolean }>;
  try {
    const dirents = await readdir(dir, { withFileTypes: true });
    entries = dirents.map((entry) => ({ name: entry.name, isFile: entry.isFile() }));
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile || !entry.name.endsWith('.tmp')) continue;
    const target = path.join(dir, entry.name);
    try {
      const info = await stat(target);
      if (now - info.mtimeMs < maxAgeMs) continue;
      await unlink(target);
      removed += 1;
    } catch {
      // Another writer may have renamed/removed the temp file concurrently.
    }
  }
  return removed;
}

/** Startup/initialization sweep for the active data directory. */
export async function cleanupStaleTempFiles(
  maxAgeMs = STALE_TMP_MAX_AGE_MS,
  now = Date.now(),
): Promise<number> {
  return cleanupStaleTempFilesInDir(dataDir(), maxAgeMs, now);
}

function sweepStaleTempFilesOnce(dir: string): Promise<void> {
  const existing = sweepByDir.get(dir);
  if (existing) return existing;
  const sweep = cleanupStaleTempFilesInDir(dir)
    .then(() => undefined)
    .catch(() => undefined);
  sweepByDir.set(dir, sweep);
  return sweep;
}

export async function ensureDataDir(): Promise<string> {
  const dir = dataDir();
  if (getStorageBackendStatus() === 'memory-fallback') return dir;
  try {
    await mkdir(dir, { recursive: true });
  } catch (error) {
    if (isFilesystemFallbackError(error)) {
      markMemoryFallback(error);
      return dir;
    }
    throw error;
  }
  await sweepStaleTempFilesOnce(dir);
  return dir;
}

/** Quarantine malformed JSON instead of repeatedly failing every read. */
async function quarantine(target: string): Promise<void> {
  try {
    const targetDir = path.dirname(target);
    const base = path.basename(target);
    const backup = path.join(targetDir, `${base}.corrupt.${Date.now()}.bak`);
    await rename(target, backup);
  } catch {
    // Quarantine is best-effort; recovery with the fallback must still succeed.
  }
}

/** Read a JSON document; malformed files are quarantined and fallback is used. */
export async function readStore<T>(fileName: string, fallback: T): Promise<T> {
  assertSafeFileName(fileName);
  const dir = dataDir();
  const target = path.join(dir, fileName);
  const memoryPayload = memoryFiles().get(target);
  if (memoryPayload !== undefined) {
    try {
      return JSON.parse(memoryPayload) as T;
    } catch {
      return fallback;
    }
  }
  if (getStorageBackendStatus() !== 'memory-fallback') await sweepStaleTempFilesOnce(dir);
  let raw: string;
  try {
    raw = await readFile(target, 'utf8');
  } catch (error) {
    if (isFilesystemFallbackError(error)) markMemoryFallback(error);
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    if (error instanceof SyntaxError && getStorageBackendStatus() !== 'memory-fallback') {
      await quarantine(target);
    }
    return fallback;
  }
}

async function atomicWriteFileRaw<T>(fileName: string, value: T): Promise<void> {
  assertSafeFileName(fileName);
  const target = path.join(dataDir(), fileName);
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  if (getStorageBackendStatus() === 'memory-fallback') {
    setMemoryFile(target, payload);
    return;
  }
  const dir = await ensureDataDir();
  if (getStorageBackendStatus() === 'memory-fallback') {
    setMemoryFile(target, payload);
    return;
  }
  const tmp = path.join(dir, `.${fileName}.${process.pid}.${randomUUID()}.tmp`);
  try {
    const handle = await open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(payload, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmp, target);
  } catch (error) {
    await unlink(tmp).catch(() => undefined);
    if (isFilesystemFallbackError(error)) {
      markMemoryFallback(error);
      setMemoryFile(target, payload);
      return;
    }
    throw error;
  }
}

const fileQueues = new Map<string, Promise<unknown>>();

/** Serialize every read-modify-write or overwrite for a file behind one queue. */
function enqueueFile<T>(fileName: string, task: () => Promise<T>): Promise<T> {
  const previous = fileQueues.get(fileName) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tracked = next.then(
    () => undefined,
    () => undefined,
  );
  fileQueues.set(fileName, tracked);
  const cleanup = (): void => {
    if (fileQueues.get(fileName) === tracked) fileQueues.delete(fileName);
  };
  void next.then(cleanup, cleanup);
  return next;
}

/**
 * Atomically write one JSON store file. Every call for the same file path is
 * serialized through the in-memory promise queue so concurrent diagnostics
 * requests cannot interleave temp files or clobber a newer rename.
 */
export async function atomicWriteFile<T>(fileName: string, value: T): Promise<void> {
  await enqueueFile(fileName, () => atomicWriteFileRaw(fileName, value));
}

/** Queue an atomic write per file. Concurrent SSE/trend writers cannot interleave. */
export async function writeStore<T>(fileName: string, value: T): Promise<void> {
  await atomicWriteFile(fileName, value);
}

/**
 * Atomic read-modify-write transaction per file. Use this for append/prune
 * operations so concurrent writers cannot lose samples.
 */
export function mutateStore<T>(fileName: string, fallback: T, mutate: (current: T) => T | Promise<T>): Promise<T> {
  return enqueueFile(fileName, async () => {
    const current = await readStore<T>(fileName, fallback);
    const updated = await mutate(current);
    await atomicWriteFileRaw(fileName, updated);
    return updated;
  });
}

export function dataDirPath(): string {
  return dataDir();
}

