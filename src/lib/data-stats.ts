import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { dataDirPath } from './store';

export interface DataDirStats {
  path: string;
  bytes: number;
  files: number;
  directories: number;
  checkedAt: string;
}

interface CacheEntry {
  expiresAt: number;
  value: DataDirStats;
}

let cache: CacheEntry | null = null;
const CACHE_MS = 2500;

async function walk(dir: string): Promise<{ bytes: number; files: number; directories: number }> {
  let bytes = 0;
  let files = 0;
  let directories = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { bytes: 0, files: 0, directories: 0 };
  }
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      directories += 1;
      const nested = await walk(target);
      bytes += nested.bytes;
      files += nested.files;
      directories += nested.directories;
      continue;
    }
    if (!entry.isFile()) continue;
    files += 1;
    try {
      bytes += (await stat(target)).size;
    } catch {
      // File disappeared during the walk.
    }
  }
  return { bytes, files, directories };
}

/** Disk usage of the local .data store (includes router screenshots). */
export async function getDataDirStats(force = false): Promise<DataDirStats> {
  if (!force && cache && cache.expiresAt > Date.now()) return cache.value;
  const dir = dataDirPath();
  const counts = await walk(dir);
  const value: DataDirStats = {
    path: dir,
    bytes: counts.bytes,
    files: counts.files,
    directories: counts.directories,
    checkedAt: new Date().toISOString(),
  };
  cache = { expiresAt: Date.now() + CACHE_MS, value };
  return value;
}
