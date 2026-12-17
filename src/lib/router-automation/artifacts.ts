import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { dataDirPath } from '../store';
import type { RouterAutomationResult, RouterAutomationScreenshot } from '../types';

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_NAME = /^[a-z0-9][a-z0-9-]{0,63}\.png$/;
const RUN_TTL_MS = 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

interface ArtifactGlobals {
  __netpulseArtifactTimer?: NodeJS.Timeout;
  __netpulseArtifactCleanupStarted?: boolean;
}

const globals = globalThis as typeof globalThis & ArtifactGlobals;

export function isValidRunId(runId: string): boolean {
  return RUN_ID.test(runId);
}

export function isValidArtifactName(name: string): boolean {
  return ARTIFACT_NAME.test(name);
}

function routerRunsRoot(): string {
  return path.join(dataDirPath(), 'router-runs');
}

export function routerRunDir(runId: string): string {
  if (!isValidRunId(runId)) throw new Error('Invalid automation run id.');
  return path.join(routerRunsRoot(), runId);
}

export async function ensureRunDir(runId: string): Promise<string> {
  const dir = routerRunDir(runId);
  await mkdir(dir, { recursive: true });
  return dir;
}

export function artifactUrl(runId: string, name: string): string {
  return `/api/router-apply?action=artifact&runId=${encodeURIComponent(runId)}&name=${encodeURIComponent(name)}`;
}

/** Save a Playwright screenshot to the local artifact directory. */
export async function captureScreenshot(
  page: Page,
  runId: string,
  name: string,
  label: string,
): Promise<RouterAutomationScreenshot> {
  if (!isValidArtifactName(name)) throw new Error('Invalid screenshot name.');
  const dir = await ensureRunDir(runId);
  const buffer = await page.screenshot({ fullPage: true, type: 'png' });
  await writeFile(path.join(dir, name), buffer, { mode: 0o600 });
  return { label, url: artifactUrl(runId, name) };
}

export async function readRouterArtifact(runId: string, name: string): Promise<Buffer | null> {
  if (!isValidRunId(runId) || !isValidArtifactName(name)) return null;
  try {
    return await readFile(path.join(routerRunDir(runId), name));
  } catch {
    return null;
  }
}

/** Persist a credential-free run record beside the screenshots (for auditing). */
export async function saveRouterRunRecord(result: RouterAutomationResult): Promise<void> {
  const dir = await ensureRunDir(result.runId);
  const safe = {
    ...result,
    previewToken: null,
    previewExpiresAt: null,
    steps: result.steps.map((step) => ({ ...step, screenshotUrl: null })),
  };
  await writeFile(path.join(dir, 'run.json'), `${JSON.stringify(safe, null, 2)}\n`, { mode: 0o600, encoding: 'utf8' });
}



export interface ArtifactCleanupResult {
  deletedRuns: number;
  keptRuns: number;
  freedBytes: number;
}

async function directoryBytes(dir: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += await directoryBytes(target);
    } else {
      try {
        total += (await stat(target)).size;
      } catch {
        // disappeared
      }
    }
  }
  return total;
}

/**
 * Delete screenshot run folders older than one hour. Screenshots can expose
 * serial numbers/WAN details, so they must not accumulate indefinitely.
 */
export async function cleanupRouterArtifacts(
  options: { maxAgeMs?: number; now?: number; rootDir?: string } = {},
): Promise<ArtifactCleanupResult> {
  const maxAgeMs = options.maxAgeMs ?? RUN_TTL_MS;
  const now = options.now ?? Date.now();
  const root = options.rootDir ?? routerRunsRoot();
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return { deletedRuns: 0, keptRuns: 0, freedBytes: 0 };
  }
  let deletedRuns = 0;
  let keptRuns = 0;
  let freedBytes = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidRunId(entry.name)) continue;
    const dir = path.join(root, entry.name);
    try {
      const info = await stat(dir);
      if (now - info.mtimeMs > maxAgeMs) {
        freedBytes += await directoryBytes(dir);
        await rm(dir, { recursive: true, force: true });
        deletedRuns += 1;
      } else {
        keptRuns += 1;
      }
    } catch {
      // Skip races.
    }
  }
  return { deletedRuns, keptRuns, freedBytes };
}

export async function purgeRouterRun(runId: string): Promise<ArtifactCleanupResult> {
  if (!isValidRunId(runId)) throw new Error('Invalid automation run id.');
  const dir = routerRunDir(runId);
  const freedBytes = await directoryBytes(dir);
  let deletedRuns = 0;
  try {
    await rm(dir, { recursive: true, force: true });
    deletedRuns = 1;
  } catch {
    deletedRuns = 0;
  }
  return { deletedRuns, keptRuns: 0, freedBytes };
}

export async function purgeAllRouterArtifacts(): Promise<ArtifactCleanupResult> {
  let entries;
  try {
    entries = await readdir(routerRunsRoot(), { withFileTypes: true });
  } catch {
    return { deletedRuns: 0, keptRuns: 0, freedBytes: 0 };
  }
  let deletedRuns = 0;
  let freedBytes = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidRunId(entry.name)) continue;
    const dir = path.join(routerRunsRoot(), entry.name);
    freedBytes += await directoryBytes(dir);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    deletedRuns += 1;
  }
  return { deletedRuns, keptRuns: 0, freedBytes };
}

/** Schedule the 1-hour TTL cleanup at startup and every 15 minutes. */
export function startRouterArtifactCleanup(): void {
  if (globals.__netpulseArtifactCleanupStarted) return;
  globals.__netpulseArtifactCleanupStarted = true;
  void cleanupRouterArtifacts().catch(() => undefined);
  const timer = setInterval(() => {
    void cleanupRouterArtifacts().catch(() => undefined);
  }, CLEANUP_INTERVAL_MS);
  timer.unref?.();
  globals.__netpulseArtifactTimer = timer;
}


