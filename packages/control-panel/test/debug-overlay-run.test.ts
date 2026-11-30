import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort, HostRunner } from '../src/host-runner.ts';
import { debugScratchRoot } from './helpers/debug-scratch.ts';

/** The built-in Cameras preset: the cameras card, then a second one showing the IR stream. */
const CAMERAS_CARDS = ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }];

test('Run carries debugPreset through launch preparation into host config and the runner request', async t => {
  const parent = debugScratchRoot(); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'overlay-run-')), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, data: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); };
  await write(path.join(core, 'native/host/build/Release/xrb-host.exe'), 'inert fixture');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  await write(path.join(workspace, 'projects/unsorted/example/xrb-project.json'), JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', inputs: [], scripts: { dev: 'dev' } }));
  await write(path.join(workspace, 'projects/unsorted/example/dist/index.html'), '<html><head></head><body>Example</body></html>');
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  panel.preparationNeeded = async () => false; panel.ensureDevInstalled = async () => {};
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  let request: any, config: any;
  app.panel.runner.start = async r => { request = r; config = JSON.parse(await fs.readFile(r.hostArgs.find(a => a.startsWith('--config='))!.slice(9), 'utf8')); };
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(async () => { await app.close(); await fs.rm(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  await write(path.join(root, 'index.html'), '<html></html>');
  await write(path.join(root, 'fake-host.mjs'), 'setTimeout(() => process.exit(0), 100);');
  const runner = new HostRunner(async () => [], async () => {});
  const exited = once(runner, 'exit');
  await runner.start({ projectId: 'example', debugPreset: 'none', mode: 'built', hostExe: process.execPath, projectDir: root, entryDir: root, hostArgs: [path.join(root, 'fake-host.mjs')] });
  assert.equal(runner.state().debugPreset, 'none');
  await exited;
  for (const choice of ['cameras', 'none']) {
    const result = await fetch(base + '/api/projects/example/run', { method: 'POST', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'dev', debugPreset: choice }) });
    assert.equal(result.status, 200, await result.text());
    assert.equal(request.debugPreset, choice);
    if (choice === 'none') {
      assert.equal(config.debug.available, false, 'managed Off retains only inactive shortcut registration');
      assert.equal(config.debug.shortcut, 'Ctrl+KeyD');
      assert.deepEqual(config.debug.preset.cards, [], 'Off never enables widget subscriptions');
      assert.equal(config.debug.module, base + '/debug/tools/cards.mjs');
      assert.equal(config.debug.charts, base + '/charts/index.js');
    }
    else { assert.deepEqual(config.debug.preset.cards, CAMERAS_CARDS); assert.equal(config.debug.shortcut, 'Ctrl+KeyD'); }
  }
});
