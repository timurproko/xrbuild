import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { runSettingsClient } from './run-settings.client.ts';

// Intent: the Sync render with tracking (frame-rate governor) switch and its steppers saved in a desktop app's Run settings are what the managed launch gives the host.
test('the Sync render with tracking switch and steppers saved in Run settings reach the host config of a managed launch', async t => {
  const root = await temporaryDirectory(t, { prefix: 'governor-run' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, data: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert fixture');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  await write(path.join(workspace, 'projects/unsorted/example/xrb-project.json'), JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', inputs: [], scripts: { dev: 'dev' } }));
  await write(path.join(workspace, 'projects/unsorted/example/dist/index.html'), '<html><head></head><body>Example</body></html>');
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  panel.preparationNeeded = async () => false; panel.ensureDevInstalled = async () => {};
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  let config: any;
  app.panel.runner.start = async r => { config = JSON.parse(await fs.readFile(r.hostArgs.find(a => a.startsWith('--config='))!.slice(9), 'utf8')); };
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, () => app.close());
  const client = runSettingsClient(`http://127.0.0.1:${port}`);
  const launch = async () => { config = undefined; const r = await client.act('example', 'run', { mode: 'dev' }); assert.equal(r.status, 200, JSON.stringify(r.json)); return config; };
  assert.equal((await launch()).plugins?.desktop?.frameGovernor, undefined, 'unset: the host default (on) applies');
  await client.choose('example', { general: { frameGovernor: false } });
  assert.equal((await client.view('example')).values.general.frameGovernor, false, 'the saved value reads back');
  assert.equal((await launch()).plugins.desktop.frameGovernor, false, 'saved off reaches the host');
  await client.choose('example', { general: { frameGovernor: true } });
  assert.equal((await launch()).plugins.desktop.frameGovernor, true, 'saved on reaches the host');
  await client.choose('example', { general: { frameGovernor: true, frameGovernorMinFps: 45, frameGovernorTargetHz: 35, frameGovernorStepFps: 5 } });
  const tuned = (await launch()).plugins.desktop;
  assert.deepEqual([tuned.frameGovernorMinFps, tuned.frameGovernorTargetHz, tuned.frameGovernorStepFps], [45, 35, 5], 'saved stepper values reach the host');
});
