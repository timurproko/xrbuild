import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject } from '../src/projects.ts';
import { readHandsState, saveHandsState, saveHandAdjustments } from '../src/hands-state.ts';
import { readHandPreset, readHandPresetsState, mutateHandPresets, writeHandPresetState } from '../src/hands-presets-state.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { appLaunchUrl } from '@app/runtime/core';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { runSettingsClient } from './run-settings.client.ts';
import { hostSelection } from './host-selection.ts';

async function fixture(t: test.TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'preset-runtime' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert host; start intercepted');
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'inert' }], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); await app.close(); });
  const preset = async (name: string, provider: string, size: number) => {
    let list = await mutateHandPresets(core, workspace, 'add', undefined, { name, revision: (await readHandPresetsState(core, workspace)).revision });
    const id = list.selected;
    await writeHandPresetState(core, workspace, id, list.revision, () => ({ provider: { owner: 'core', id: provider }, sizeFactor: size }));
    return id;
  };
  const project = async (id: string, presetId: string, target = 'host') => {
    const dir = path.join(workspace, 'projects/unsorted', id);
    await write(path.join(dir, 'xrb-project.json'), { name: id, kind: 'app', entry: 'dist', inputs: ['hand'], handPreset: presetId, target });
    await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>Example</body></html>');
    return (await readProject(dir, id, 'unsorted'))!;
  };
  /** The app's own saved Hands choice. */
  const choose = (id: string, presetId: string) => runSettingsClient(`http://127.0.0.1:${port}`).choose(id, { hands: { presetId } });
  return { root, core, workspace, app, panel, write, preset, project, choose, base: `http://127.0.0.1:${port}` };
}

test('native runs freeze the app preset and Launcher children inherit it instead of resolving their own', async t => {
  const f = await fixture(t);
  await saveHandsState(f.core, f.workspace, { owner: 'core', id: 'webxr' }, (await readHandsState(f.core, f.workspace)).revision);
  const launcherId = await f.preset('Launcher', 'simulated', .8), childId = await f.preset('Child', 'simulated', 1.3);
  const launcher = await f.project('launcher', launcherId), child = await f.project('child', childId); await f.choose('launcher', launcherId); await f.choose('child', childId);
  await writeHandPresetState(f.core, f.workspace, launcherId, (await readHandPreset(f.core, f.workspace, launcherId)).state.revision, () => ({ postprocessing: { version: 1, selected: null, enabled: false, settings: {} } }));
  const applyMesh = f.panel.applyMeshChoice.bind(f.panel); let meshChoice: any;
  f.panel.applyMeshChoice = (state: any, ...rest: any[]) => { meshChoice = state.raw.postprocessing; return applyMesh(state, ...rest); };
  let config: any, nativeRoot = '';
  f.app.panel.runner.start = async request => {
    config = JSON.parse(await fs.readFile(request.hostArgs.find(a => a.startsWith('--config='))!.slice(9), 'utf8')); nativeRoot = request.builtUrl!;
    f.panel.runner.s = { ...f.panel.runner.s, phase: 'running', projectId: request.projectId };
  };
  await f.app.panel.run(launcher, 'built');
  assert.equal(meshChoice.enabled, false, 'managed mesh uses the launch preset snapshot');
  assert.equal(config.input, 'simulated'); assert.equal(config.handProfile.sizeFactor, .8); assert.equal(config.handProfileRun.profile.sizeFactor, .8);
  const html = await fetch(appLaunchUrl(`${f.base}/preview/child/`, { returnUrl: nativeRoot })).then(r => r.text());
  assert.match(html, /__APP_HAND_POLICY__="native"/); assert.match(html, /"sizeFactor":0.8/); assert.doesNotMatch(html, /"sizeFactor":1.3/);
  f.panel.runner.s.phase = 'idle'; f.panel.runner.emit('state', f.panel.runner.state());
  await f.app.panel.run(child, 'built'); assert.equal(config.handProfile.sizeFactor, 1.3);
  // A deleted preset refuses; the app's unset or Default id follows the first listed one and never rewrites the manifest.
  f.panel.runner.s.phase = 'idle'; f.panel.runner.emit('state', f.panel.runner.state());
  await saveHandsState(f.core, f.workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(f.core, f.workspace)).revision);
  await saveHandAdjustments(f.core, f.workspace, { sizeFactor: 1.1 }, (await readHandsState(f.core, f.workspace)).revision);
  const missing = await f.project('missing', 'default'); await f.choose('missing', 'p-gone');
  await assert.rejects(f.app.panel.run(missing, 'built'), /Hands preset \(not available\)/); assert.equal(config.handProfile.sizeFactor, 1.3);
  const legacy = await f.project('legacy', 'default'), file = path.join(legacy.dir, 'xrb-project.json'), bytes = await fs.readFile(file, 'utf8');
  await f.app.panel.run(legacy, 'built');
  assert.equal(config.handProfile.sizeFactor, .8);
  assert.equal(f.panel.runHands.context.presetId, launcherId);
  assert.equal(f.panel.runHands.context.presetName, 'Launcher', 'live tuning names the resolved real preset, not the legacy Default alias');
  assert.equal(await fs.readFile(file, 'utf8'), bytes);
});

test('native launch preserves capture input policy alongside ordered replay authority', async t => {
  const f = await fixture(t), p = await f.project('generic', 'default');
  p.manifest!.inputs = ['mouse', 'keyboard'];
  await f.write(path.join(p.dir, 'xrb-project.json'), p.manifest);
  let request: Parameters<typeof f.app.panel.runner.start>[0] | undefined;
  f.app.panel.runner.start = async value => { request = value; };
  await f.app.panel.run(p, 'built');
  assert.ok(request);
  assert.deepEqual(request.captureInputKinds, ['mouse', 'keyboard'], 'capture retains the complete effective enabled-kind inventory');
  assert.deepEqual(request.recordedInput?.enabledKinds, ['mouse', 'keyboard'], 'replay policy remains independently core-owned');
  const root = { url: request.builtUrl!, appId: p.id, surfaceId: 'native-main', label: p.manifest!.name, enabledKinds: request.recordedInput!.enabledKinds };
  assert.deepEqual(await request.recordedInput!.approveDocument(root.url, root), root);
  assert.equal(f.app.panel.runner.recordedInputs, f.app.panel.recordedInputs, 'native replay uses the existing common broker');
  assert.ok(f.app.panel.captureTargets, 'capture discovery is retained alongside replay wiring');
});

test('publication and staged packages embed one resolved snapshot and never carry panel mesh processing', async t => {
  const f = await fixture(t), id = await f.preset('Web', 'webxr', 1.2), p = await f.project('web', id, 'webxr');
  const childId = await f.preset('Web child', 'webxr', .7), child = await f.project('web-child', childId, 'webxr'); await f.choose('web', id); await f.choose('web-child', childId);
  f.panel.launchBrowser = async () => ({ close: async () => {} });
  f.app.panel.runner.startPreview = async (request, _mode, launch) => { await launch(null); f.panel.runner.s = { ...f.panel.runner.s, phase: 'running', projectId: request.projectId }; };
  const preview = await f.app.panel.preview(p, 'built', 'preview-token-1234567890', { clientPort: 0 });
  const inherited = await fetch(appLaunchUrl(`${f.base}/preview/web-child/`, { returnUrl: preview as string })).then(r => r.text());
  assert.match(inherited, /"sizeFactor":1.2/); assert.doesNotMatch(inherited, /"sizeFactor":0.7/);
  assert.equal((await f.app.panel.previewHandProfile(new URL(`${f.base}/preview/web-child/`), child)).sizeFactor, .7);
  f.panel.runner.s.phase = 'idle'; f.panel.runner.emit('state', f.panel.runner.state());
  const selection = await hostSelection(f.panel, p.manifest!, 'webxr');
  assert.equal(selection.handPolicy, 'webxr'); assert.equal(selection.handPresetId, id);
  await writeHandPresetState(f.core, f.workspace, id, (await readHandPreset(f.core, f.workspace, id)).state.revision, () => ({ sizeFactor: .6 }));
  // Publication stages a fresh copy for the job and disposes it afterwards: the copy is checked while it exists.
  const html = await f.panel.withPublicationInputs({ line() {}, async run() {} }, p, p.manifest, selection, undefined, undefined, (published: string) => fs.readFile(path.join(published, 'index.html'), 'utf8'));
  assert.match(html, /"sizeFactor":1.2/); assert.match(html, /__APP_HAND_PROFILE_FROZEN__=true/); assert.doesNotMatch(html, /handMeshRuntime/);
  const nativeId = await f.preset('Native', 'simulated', .9), native = await f.project('native', nativeId);
  const nativeSelection = await hostSelection(f.panel, native.manifest!);
  const staged = await stagePackagerInputs({ app: path.join(native.dir, 'dist'), runtimeDir: path.join(f.core, 'native/host/build/Release'), plugins: [], selection: nativeSelection, handPolicy: nativeSelection.handPolicy, config: { input: nativeSelection.input, inputs: nativeSelection.inputs, display: 'desktop', platform: '', plugins: {} },
    projectName: 'Native', identity: { id: 'native', title: 'Native', version: '1.0.0' }, out: path.join(f.root, 'out'), workDir: path.join(f.root, 'work'), log() {} }, path.join(f.root, 'staged'));
  assert.equal(staged.config!.input, 'simulated'); assert.equal((staged.config as any).handProfile.sizeFactor, .9); assert.equal(staged.handProfile!.sizeFactor, .9);
  await mutateHandPresets(f.core, f.workspace, 'delete', nativeId, { revision: (await readHandPresetsState(f.core, f.workspace)).revision });
  assert.equal((staged.config as any).handProfile.sizeFactor, .9);
  assert.equal((staged.config as any).handMeshRuntime, undefined);
  assert.match(await fs.readFile(path.join(staged.app, 'index.html'), 'utf8'), /__APP_HAND_PROFILE_FROZEN__=true/);
});
