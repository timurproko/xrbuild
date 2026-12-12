import assert from 'node:assert/strict';
import test from 'node:test';
import { runRegistryOf } from '../src/run-declarations.ts';
import { platformCapabilities } from '../ui/platform-declarations.js';

test('Debug overlay support is declared data: a packager declaration wins, else its build target decides', () => {
  const plugins = { platformCapabilities: { visor: { debugOverlay: true }, kiosk: {} } };
  const debug = (manifest: object) => platformCapabilities(manifest, plugins).debugOverlay === true;
  assert.equal(debug({}), true, 'Desktop (host target, no platform)');
  assert.equal(debug({ platform: 'station' }), true, 'a native platform that declares nothing has the host target\'s support');
  assert.equal(debug({ target: 'webxr' }), false, 'Browser');
  assert.equal(debug({ target: 'webxr', platform: 'headset' }), false, 'Headset declares nothing: no DEBUG tab');
  assert.equal(debug({ target: 'webxr', platform: 'visor' }), true, 'a fixture platform that declares the overlay gets it without renderer changes');
  assert.equal(debug({ platform: 'kiosk' }), false, 'a declaration replaces its target\'s');
  assert.equal(platformCapabilities({ target: 'webxr', platform: 'visor' }, undefined).debugOverlay, undefined, 'before plugins load, only targets count');
});

test('the panel serves only checked Run declarations and one normalized capability source', async () => {
  const { createServer } = await import('../src/server.ts');
  const { freePort } = await import('../src/host-runner.ts');
  const { once } = await import('node:events');
  const fs = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  const root = await fs.realpath(await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'run-decl-')));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const platform = async (name: string, body: string) => {
    const dir = path.join(workspace, 'plugins', name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: name, type: 'platform', version: '0.1.0' }));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ xrBuild: { packager: './p.mjs' } }));
    await fs.writeFile(path.join(dir, 'p.mjs'), `export const packager = { name: ${JSON.stringify(name)}, ${body} identityFields: [], validate: () => [], build: async () => ({}) };`);
  };
  const run = (name: string, extra: object) => JSON.stringify({ version: 1, platform: name, presets: { kind: name }, parameters: [{ id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] }], ...extra });
  await fs.mkdir(core, { recursive: true });
  await platform('visor', `target: 'webxr', run: ${run('visor', { capabilities: { debugOverlay: true } })},`);
  await platform('kiosk', `capabilities: { debugOverlay: false },`);
  await platform('mixed', `capabilities: { debugOverlay: true }, run: ${run('mixed', {})},`);
  await platform('broken', `run: { version: 2 },`);
  await platform('hostrun', `run: ${run('hostrun', {})},`);
  await platform('webrun', `target: 'webxr', run: ${run('webrun', {})},`);
  await platform('plain', '');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await app.panel.loadPackagers();
    const served = await fetch(`http://127.0.0.1:${port}/api/plugins`).then(r => r.json());
    assert.deepEqual(served.platformCapabilities, { visor: { debugOverlay: true }, kiosk: { debugOverlay: false }, mixed: { debugOverlay: true }, hostrun: { debugOverlay: true }, webrun: {} }, 'a declaration\'s capabilities, else the earlier metadata, else its target\'s');
    assert.deepEqual(Object.keys(served.platformRuns).sort(), ['hostrun', 'mixed', 'visor', 'webrun']);
    // Review B4: one answer. A declaration that omits capabilities takes the earlier metadata (else its target's) at
    // admission, so the served declaration, the registry and platformCapabilities agree.
    for (const name of ['mixed', 'hostrun', 'webrun', 'visor']) assert.deepEqual(served.platformRuns[name].capabilities, served.platformCapabilities[name], name);
    const registry = runRegistryOf(app.panel.packagers.found);
    for (const name of ['mixed', 'hostrun']) assert.deepEqual(registry.byPlatform(name)!.declaration.capabilities, { debugOverlay: true }, name);
    assert.deepEqual(served.platformRuns.visor.parameters[0], { id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'low', disabledWhen: [], preset: true, summary: true, placement: 'fields' });
    assert.ok(served.packagerProblems.some((p: string) => /broken/.test(p) && /version 2 is not supported/.test(p)));
    const debug = (manifest: object) => platformCapabilities(manifest, served).debugOverlay === true;
    assert.equal(debug({ platform: 'plain' }), true, 'an undeclared host platform keeps its target\'s overlay');
    assert.equal(debug({ platform: 'kiosk' }), false, 'earlier capability metadata is still honored');
    assert.equal(debug({ target: 'webxr', platform: 'visor' }), true);
  } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
});
