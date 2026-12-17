import { execFile } from 'node:child_process';

export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  durationMs: number;
}

const DEFAULT_TIMEOUT = 12_000;

/**
 * Execute a native OS binary without a shell (no injection surface) and capture
 * stdout/stderr with a hard timeout. Supports an external AbortSignal so
 * cancelled diagnostics stop child processes promptly.
 */
export function runCommand(
  command: string,
  args: string[],
  options: { timeoutMs?: number; encoding?: 'utf8' | 'buffer'; signal?: AbortSignal } = {},
): Promise<CommandResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    if (options.signal?.aborted) {
      resolve({ ok: false, stdout: '', stderr: 'Command cancelled.', code: null, durationMs: 0 });
      return;
    }
    execFile(
      command,
      args,
      {
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
        signal: options.signal,
      },
      (error, stdout, stderr) => {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'number' ? error.code : error ? 1 : 0;
        resolve({
          ok: !error,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          code,
          durationMs: Date.now() - started,
        });
      },
    );
  });
}

/** Locate a binary on the current PATH (`where` on Windows, `which` elsewhere). */
export async function commandExists(command: string): Promise<boolean> {
  const locator = process.platform === 'win32' ? 'where' : 'which';
  const result = await runCommand(locator, [command], { timeoutMs: 4000 });
  return result.ok && result.stdout.trim().length > 0;
}

/** Cheap elevated-privilege check (best effort, never prompts). */
export async function isElevated(): Promise<boolean | null> {
  try {
    if (process.platform === 'win32') {
      const result = await runCommand('net', ['session'], { timeoutMs: 4000 });
      return result.ok;
    }
    return typeof process.getuid === 'function' ? process.getuid() === 0 : null;
  } catch {
    return null;
  }
}

/** Is a TCP port reachable? Resolves false on timeout/refusal/cancellation. */
export function probeTcp(
  host: string,
  port: number,
  timeoutMs = 1800,
  signal?: AbortSignal,
): Promise<{ open: boolean; latencyMs: number | null; detail: string }> {
  return new Promise((resolve) => {
    const started = Date.now();
    if (signal?.aborted) {
      resolve({ open: false, latencyMs: null, detail: 'TCP probe cancelled.' });
      return;
    }
    const effectiveTimeout = Math.min(Math.max(1, timeoutMs), 15_000);
    // Imported lazily so the pure client-side bundles never pull in node:net.
    import('node:net')
      .then(({ Socket }) => {
        const socket = new Socket();
        let settled = false;
        const onAbort = (): void => finish(false, 'TCP probe cancelled or timed out.');
        const finish = (open: boolean, detail: string): void => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          socket.destroy();
          resolve({ open, latencyMs: open ? Date.now() - started : null, detail });
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) {
          finish(false, 'TCP probe cancelled.');
          return;
        }
        socket.setTimeout(effectiveTimeout);
        socket.once('connect', () => finish(true, `TCP ${port} accepted the connection.`));
        socket.once('timeout', () => finish(false, `TCP ${port} timed out after ${effectiveTimeout} ms.`));
        socket.once('error', (error: NodeJS.ErrnoException) => {
          const code = error.code ?? 'ERROR';
          const detail =
            code === 'ECONNREFUSED'
              ? `Host responded but refused TCP ${port} (filtered or closed).`
              : `TCP ${port} failed (${code}).`;
          finish(false, detail);
        });
        socket.connect(port, host);
      })
      .catch(() => resolve({ open: false, latencyMs: null, detail: 'TCP probe unavailable in this runtime.' }));
  });
}
