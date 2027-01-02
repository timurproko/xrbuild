import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { launchPreviewBrowser } from '../src/preview-browser.ts';
import { createServer } from '../src/server.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';
import { prepareDebugTest } from './helpers/debug-test-preparation.ts';

// Source: a reported run of Debug Tests > App launch on Browser, where every launch on both monitors ended with "the
// browser exited before its window appeared (exit code 9 after 0.0 s)". The panel starts the program that holds the
// requesting connection as the browser; the test's requests come from XR Build's own Node.js process, and Node.js exits
// with code 9 on a browser's arguments.
const refusal = (program: string) => `${program} asked for the Browser preview, but it is not a browser, so nothing was started.`;

test('a Browser launch asked for by a program that is not a browser starts nothing and says so', async t => {
  const profileRoot = await temporaryDirectory(t, { prefix: 'not-a-browser' });
  const started: string[] = [];
  const start = ((file: string, args: string[], options: object) => { started.push(file); return spawn(file, args, options); }) as typeof spawn;
  let outcome!: Promise<unknown>;
  // This process asks over its own connection, as a Debug test's check does, and the real lookup reads who holds it.
  const server = http.createServer((request, response) => {
    outcome = launchPreviewBrowser('http://127.0.0.1:1/', request.socket.remotePort!, { kind: 'primary' }, false, { started() {}, monitors: async () => [], start, profileRoot })
      .then(() => null, (error: unknown) => error);
    void outcome.finally(() => response.end());
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  await (await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)).text();
  const error = await outcome as { status?: number; message?: string; details?: { reason?: string } } | null;
  assert.deepEqual(started, [], 'no program was started');
  assert.equal(error?.status, 409);
  assert.equal(error?.details?.reason, 'preview-not-browser');
  assert.equal(error?.message, refusal(path.basename(process.execPath)));
});

test('a Debug test\'s Browser launch opens in the program the test was started from, not in XR Build\'s own', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'test-requester' });
  const source = path.join(workspace, 'projects', 'Apps', 'preview-source');
  await fs.mkdir(path.join(source, 'dist'), { recursive: true });
  await fs.writeFile(path.join(source, 'xrb-project.json'), JSON.stringify({ name: 'Preview source', kind: 'app', target: 'host', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(source, 'dist', 'index.html'), '<!doctype html><title>Preview source</title>');
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  // Recycle only the generated copy inside this fixture, not through the system Recycle Bin.
  app.panel.deleteProject = async project => { await fs.rm(project.dir, { recursive: true }); };
  await prepareDebugTest(app.url, { check: 'launch', part: 'open', platform: 'browser', app: 'preview-source' });
  // curl, which is part of Windows, starts the test: a program that is neither a browser nor the panel's own.
  const curl = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'curl.exe');
  const { stdout } = await promisify(execFile)(curl, ['-s', '-X', 'POST', '-H', `origin: ${new URL(app.url).origin}`, '-H', 'content-type: application/json',
    '--data-raw', JSON.stringify({ check: 'launch', part: 'open', platform: 'browser', app: 'preview-source' }), `${app.url}api/debug/tests/start`], { windowsHide: true });
  const { id } = JSON.parse(stdout) as CheckRun;
  let run: CheckRun | undefined;
  for (const deadline = Date.now() + 90_000; !run && Date.now() < deadline; await delay(200)) {
    const state = await (await fetch(`${app.url}api/debug/tests`)).json() as { active: CheckRun | null; history: CheckRun[] };
    run = state.active ? undefined : state.history.find(item => item.id === id);
  }
  assert.ok(run, 'the test ended');
  assert.equal(run.outcome, 'failed');
  assert.equal(run.instruction, `App launch on browser failed: Open app: ${refusal(path.basename(curl))}`);
});
