/**
 * Verifies that test counts quoted in README.md and the landing page match the
 * real Vitest run. Run with: npm run check:docs
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const tempDir = mkdtempSync(path.join(os.tmpdir(), 'netpulse-docs-sync-'));
const jsonFile = path.join(tempDir, 'vitest-results.json');

try {
  const vitestEntry = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
  const run = spawnSync(
    process.execPath,
    [vitestEntry, 'run', '--reporter=json', `--outputFile=${jsonFile}`],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CI: '1' } },
  );
  if (run.status !== 0) {
    console.error(`\nVitest failed (exit ${run.status ?? 'unknown'}); fix tests before checking docs.`);
    process.exit(run.status ?? 1);
  }

  const result = JSON.parse(readFileSync(jsonFile, 'utf8'));
  const tests = Number(result.numTotalTests ?? 0);
  const files = Array.isArray(result.testResults)
    ? result.testResults.length
    : Number(result.numTotalTestSuites ?? 0);
  const failed = Number(result.numFailedTests ?? 0);
  if (failed > 0 || tests === 0) {
    console.error(`Vitest reported ${tests} tests with ${failed} failures.`);
    process.exit(1);
  }

  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  const landing = readFileSync(path.join(root, 'src', 'components', 'landing', 'LandingPage.tsx'), 'utf8');

  const checks = [];
  const addCheck = (label, pattern, expectedTests, expectedFiles) => {
    const match = readme.match(pattern) ?? landing.match(pattern);
    if (!match) {
      checks.push({ label, ok: false, message: `pattern not found (${pattern})` });
      return;
    }
    const ok = Number(match[1]) === expectedTests && (expectedFiles === undefined || Number(match[2]) === expectedFiles);
    checks.push({
      label,
      ok,
      message: ok
        ? `${match[1]}${match[2] ? ` / ${match[2]}` : ''}`
        : `found ${match[1]}${match[2] ? ` / ${match[2]}` : ''}, expected ${expectedTests}${expectedFiles ? ` / ${expectedFiles}` : ''}`,
    });
  };

  addCheck('README highlights (tests / files)', /(\d+)\s+passing Vitest unit\/integration tests\s*\((\d+)\s+files\)/, tests, files);
  addCheck('README Testing section (tests / files)', /Current suite:\s*\*\*(\d+)\s+tests\s*\/\s*(\d+)\s+files\*\*/, tests, files);
  addCheck('Landing hero chip (tests)', /'(\d+) Vitest tests'/, tests);
  addCheck('Landing credibility stat (tests)', /block">(\d+)<\/span>\s*<span[^>]*>\s*Vitest tests/, tests);
  addCheck('Landing credibility stat (files)', /block">(\d+)<\/span>\s*<span[^>]*>\s*Test files/, files);

  const mismatches = checks.filter((check) => !check.ok);
  console.log('');
  console.log(`Actual Vitest suite: ${tests} tests / ${files} files`);
  for (const check of checks) {
    console.log(`${check.ok ? 'OK  ' : 'FAIL'} ${check.label}: ${check.message}`);
  }
  if (mismatches.length > 0) {
    console.error(`\n${mismatches.length} doc count(s) out of sync. Update README.md and LandingPage.tsx, then re-run check:docs.`);
    process.exit(1);
  }
  console.log('\nDocs are in sync with the test suite.');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
