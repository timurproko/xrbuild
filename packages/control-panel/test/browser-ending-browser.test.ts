import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { endProfileProcesses } from '@xr-build/test-runner/browser';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Intent: after a browser test file ends, passed, failed or stopped, no Chrome process it started still runs and its
// profile is removed (XR2-1038). Each file runs on its own, so its end is a test file's real end.
const file = fileURLToPath(new URL('./fixtures/browser-ending-file.ts', import.meta.url));
const FILE_LIMIT_MS = BROWSER_STARTUP_MS + 60_000;

for (const [mode, expectedCode] of [['passes', 0], ['fails', 1], ['stops', 0]] as const) {
  test(`a browser test file whose test ${mode} leaves no browser process and no profile`, { skip: !process.env.XRB_TEST_BROWSER, timeout: FILE_LIMIT_MS + 60_000 }, async t => {
    const root = await temporaryDirectory(t, { prefix: 'browser-ending' });
    // The file is a test runner of its own, not a worker of this one, and its failure is not this file's to report.
    const env: NodeJS.ProcessEnv = { ...process.env, XRB_TEST_ROOT: root, XRB_BROWSER_ENDING_MODE: mode };
    for (const name of ['NODE_TEST_CONTEXT', 'XRB_TEST_RUN', 'XRB_TEST_BROWSER_FAILURE_DIR', 'XRB_FAILED_TESTS_FILE']) delete env[name];
    const child = spawn(process.execPath, ['--test', '--test-reporter=spec', file], { cwd: path.dirname(file), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    // Whatever this test finds, nothing the file started outlives it.
    onTeardown(t, async () => {
      if (child.exitCode === null && child.signalCode === null) {
        if (process.platform === 'win32') spawnSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
        else child.kill('SIGKILL');
      }
      child.stdout.destroy(); child.stderr.destroy();
      await endProfileProcesses({ within: root });
    });
    const [code] = await once(child, 'exit', { signal: AbortSignal.timeout(FILE_LIMIT_MS) });
    // The runner reads this marker in its own output as a list of its failing tests.
    const shown = () => `\n${output.replaceAll('✖ failing tests:', 'failing tests:').slice(-4000)}`;
    assert.equal(code, expectedCode, `the file's exit code${shown()}`);
    const opened: string[] = JSON.parse(await readFile(path.join(root, 'opened.json'), 'utf8'));
    assert.equal(opened.length, 1, `the file's browser had its own profile${shown()}`);
    assert.deepEqual(await endProfileProcesses({ within: root }), [], 'no process still uses a profile the file created');
    assert.deepEqual((await readdir(root)).filter(name => name.startsWith('shell-browser-')), [], 'the file removed its browser profile');
  });
}
