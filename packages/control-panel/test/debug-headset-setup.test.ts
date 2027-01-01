import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createPackager } from '../../../embedded/plugins/platform-headset/packager/src/packager.mjs';
import { PLATFORM_TOOLS } from '../../../embedded/plugins/platform-headset/packager/src/install.mjs';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';

// Intent: the reproduced adb-only Setup must wait at preparation 1, before the test makes its disposable UI Kit copy.
test('Embedded Headset package waits for all Setup rows when adb already exists', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-headset-setup' });
  const config = path.join(workspace, 'config/plugins/platform-headset');
  const tools = path.join(config, 'tools', `platform-tools-${PLATFORM_TOOLS.version}`);
  await fs.mkdir(tools, { recursive: true });
  await fs.writeFile(path.join(tools, process.platform === 'win32' ? 'adb.exe' : 'adb'), 'Not executed by this check');
  await fs.writeFile(path.join(config, 'installed.json'), JSON.stringify({ platformTools: { version: PLATFORM_TOOLS.version, path: tools } }));
  const packager = await createPackager({ core: REPO, workspace,
    plugin: { id: 'platform-headset', sourceRoot: path.join(REPO, 'embedded/plugins/platform-headset') },
    config: { file: path.join(config, 'config.json'), values: { toolchainConfigured: false, toolchainFile: 'toolchain.json' } },
  });
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  app.panel.packagers = { found: [{ dir: REPO, packager }], problems: [] };
  t.after(() => app.close());
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  const originalFetch = globalThis.fetch;
  let copies = 0;
  t.mock.method(globalThis, 'fetch', (input: string | URL | Request, options?: RequestInit) => {
    if (options?.method === 'POST' && String(input) === `${app.url}api/projects/bundled%3Aui-kit/duplicate`) {
      copies++;
      return Promise.resolve(Response.json({ error: 'Do not create a disposable copy until Setup is ready.' }, { status: 409 }));
    }
    return originalFetch(input, options);
  });
  const post = (route: string, body: object) => fetch(`${app.url}api/debug/tests/${route}`, {
    method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const state = async () => (await (await fetch(app.url + 'api/debug/tests')).json()) as TestState;
  const selection = { check: 'headset-package', part: 'offline', platform: 'headset', app: 'bundled:ui-kit' };
  const started = await post('start', selection);
  assert.equal(started.status, 202);
  const { id } = await started.json() as CheckRun;
  const waiting = await until(async () => {
    const { active } = await state();
    return active?.headsetSetup || active?.prompt?.recovery ? active : undefined;
  });
  assert.equal(waiting.preparation?.current, 0, waiting.instruction);
  const rows = waiting.headsetSetup?.status.steps;
  assert.deepEqual(rows?.filter(row => row.state !== 'ready').map(row => row.label), [
    'Java JDK', 'Android SDK', 'Gradle', "Meta's Android Browser Helper", 'Packaging library',
  ]);
  assert.equal(rows?.find(row => row.id === 'platform-tools')?.state, 'ready');
  assert.equal(copies, 0);
  assert.equal(app.panel.jobs.list().length, 0);
  assert.equal((await post('stop', { run: id })).status, 200);
  await until(async () => (await state()).history.find(row => row.id === id));
  assert.equal((await post('headset-setup', { run: id, step: 'jdk', acceptTerms: true })).status, 409);
});

async function until<T>(read: () => Promise<T | undefined>): Promise<T> {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    const value = await read();
    if (value) return value;
    await pause(40);
  }
  assert.fail('The embedded package test did not reach the expected preparation state.');
}
