import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const isWindows = process.platform === 'win32';
const npmExecPath = process.env.npm_execpath;
const npmCommand = npmExecPath ? process.execPath : isWindows ? 'npm.cmd' : 'npm';
const npmPrefix = npmExecPath ? [npmExecPath] : [];
const useShell = !npmExecPath && isWindows;
const noOpen = process.env.NETPULSE_NO_OPEN === '1';

function npmArgs(args) {
  return [...npmPrefix, ...args];
}

function findFreePort(start = 3000, end = 3100) {
  return new Promise((resolve, reject) => {
    let port = start;
    const tryPort = () => {
      const tester = createServer();
      tester.unref();
      tester.once('error', () => {
        tester.close();
        port += 1;
        if (port > end) reject(new Error(`No free port between ${start}-${end}.`));
        else tryPort();
      });
      tester.once('listening', () => {
        tester.close(() => resolve(port));
      });
      tester.listen(port, '127.0.0.1');
    };
    tryPort();
  });
}

function waitForHttp(url, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      const request = http.get(url, (response) => {
        response.resume();
        if (response.statusCode !== undefined && response.statusCode >= 200 && response.statusCode < 500) {
          resolve(true);
          return;
        }
        retry();
      });
      request.once('error', retry);
      request.setTimeout(1500, () => request.destroy());
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) reject(new Error(`Timed out waiting for ${url}.`));
      else setTimeout(poll, 500);
    };
    poll();
  });
}

function openBrowser(url) {
  if (noOpen) {
    console.log(`Browser auto-open disabled. Open ${url}`);
    return;
  }
  if (isWindows) {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

async function main() {
  if (!existsSync(path.join(root, 'node_modules'))) {
    console.error('node_modules is missing. Run "npm install" first.');
    process.exit(1);
  }
  if (!existsSync(path.join(root, '.next', 'BUILD_ID'))) {
    console.log('No production build found — running npm run build first…');
    const build = spawnSync(npmCommand, npmArgs(['run', 'build']), { cwd: root, stdio: 'inherit', shell: useShell });
    if (build.status !== 0) {
      console.error('Build failed. Fix the errors above, then retry.');
      process.exit(build.status ?? 1);
    }
  }

  const port = await findFreePort(3000);
  const url = `http://127.0.0.1:${port}`;
  console.log(`Starting NetPulse Telemetry on ${url}`);

  const child = spawn(npmCommand, npmArgs(['run', 'start', '--', '-p', String(port)]), {
    cwd: root,
    stdio: 'inherit',
    shell: useShell,
    env: { ...process.env, PORT: String(port) },
  });

  const shutdown = () => {
    if (isWindows && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    }
    try {
      child.kill();
    } catch {
      // ignore
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  child.on('exit', (code) => process.exit(code ?? 0));

  try {
    await waitForHttp(url);
    console.log(`Ready: ${url}`);
    openBrowser(url);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    shutdown();
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
