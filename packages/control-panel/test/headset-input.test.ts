import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Panel } from '../src/panel.ts';
import { readHandsState, resolveHeadsetInput, saveHandsState } from '../src/hands-state.ts';
import { headsetInputsOf, isHeadsetBuild, validateManifest, type Manifest } from '../src/projects.ts';
import type { HandProvider, HandRegistry } from '../src/hand-providers.ts';
import type { ProviderList } from '../src/host-build.ts';

const webxr: HandProvider = { owner: 'core', id: 'webxr', label: 'WebXR hands', transport: 'webxr', purpose: 'tracked', available: true, reason: '', aliases: [] };
const native: HandProvider = { owner: 'workspace:input-example', id: 'live', label: 'Desktop tracker', transport: 'native', runtimeName: 'live', purpose: 'tracked', available: true, reason: '', aliases: ['live'] };
const registry = (providers: HandProvider[]): HandRegistry => ({ providers, revision: 'fixture', problems: [] });

test('headset setting: both inputs on unless explicitly false, and only booleans for hands and controllers', () => {
  assert.deepEqual(headsetInputsOf({}), { hands: true, controllers: true });
  assert.deepEqual(headsetInputsOf({ headset: { controllers: false } }), { hands: true, controllers: false });
  assert.deepEqual(headsetInputsOf({ headset: { hands: false, controllers: true } }), { hands: false, controllers: true });
  const base = { name: 'App', kind: 'app' };
  assert.deepEqual(validateManifest({ ...base, headset: { hands: false, controllers: true } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: {} }, '.'), []);
  for (const [headset, field] of [[[], 'headset'], ['on', 'headset'], [{ hands: 'false' }, 'headset.hands'], [{ controller: true }, 'headset.controller']] as const)
    assert.deepEqual(validateManifest({ ...base, headset }, '.').map(e => e.field), [field]);
  assert.equal(isHeadsetBuild({ target: 'webxr', platform: 'headset' }), true);
  assert.equal(isHeadsetBuild({ target: 'webxr' }), false, 'the Browser target is not a headset');
  assert.equal(isHeadsetBuild({ platform: 'station' }), false);
});

test('headset resolution takes core WebXR hands whatever the inputs say, or none when hands are off', () => {
  assert.deepEqual(resolveHeadsetInput(['mouse'], true, registry([native, webxr])), { inputs: ['mouse'], input: 'none', source: webxr, policy: 'webxr' });
  assert.deepEqual(resolveHeadsetInput(['mouse', 'hand'], false, registry([native, webxr])), { inputs: ['mouse'], input: 'none', source: null, policy: 'off' });
  assert.equal(resolveHeadsetInput([], true, registry([native])).policy, 'off', 'no WebXR source registered: no hands');
});

test('a headset build gets WebXR hands by default without touching Hands; host and Browser targets are unchanged', async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'headset-input-')));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'input-example');
  await fs.mkdir(core); await fs.mkdir(path.join(plugin, 'bin'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Desktop tracker', type: 'input', version: '1.0.0',
    handProviders: [{ version: 1, id: 'live', runtimeName: 'live', transport: 'native', purpose: 'tracked' }] }));
  const list: ProviderList = { providers: [{ name: 'live', role: 'input', builtin: false, path: path.join(plugin, 'bin/live.dll'), description: '', version: '1' }], error: null, rejected: [], pluginBins: [path.join(plugin, 'bin')] };
  const panel = new Panel(core, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
  panel.nativeProviders = async () => list;
  t.after(async () => { await panel.dispose(); await fs.rm(root, { recursive: true, force: true }); });
  const select = (m: Manifest, context: 'webxr' | 'native') => (panel as unknown as { effectiveSelection(m: Manifest, c: string): Promise<{ handPolicy: string; handSource: unknown; handSkipped?: string; inputs?: string[] }> }).effectiveSelection(m, context);

  // A fresh app (Mouse only) built for the headset, with no Hands choice saved yet.
  const fresh: Manifest = { name: 'Fresh', kind: 'app', inputs: ['mouse'], target: 'webxr', platform: 'headset' };
  const before = await readHandsState(core, workspace);
  const selected = await select(fresh, 'webxr');
  assert.equal(selected.handPolicy, 'webxr');
  assert.deepEqual(selected.handSource, { owner: 'core', id: 'webxr' });
  assert.equal(selected.handSkipped, undefined);
  assert.deepEqual(await readHandsState(core, workspace), before, 'a headset build never pins or writes the Hands choice');

  // The Hands preset names a desktop-only tracker: the headset still takes WebXR hands, without a skipped notice.
  await saveHandsState(core, workspace, { owner: 'workspace:input-example', id: 'live' }, before.revision);
  const pinned = await readHandsState(core, workspace);
  const tracked = await select({ ...fresh, inputs: ['mouse', 'hand'] }, 'webxr');
  assert.equal(tracked.handPolicy, 'webxr'); assert.equal(tracked.handSkipped, undefined);
  assert.deepEqual((await readHandsState(core, workspace)).provider, pinned.provider);

  // The author turns hands off for the headset.
  assert.equal((await select({ ...fresh, inputs: ['mouse', 'hand'], headset: { hands: false } }, 'webxr')).handPolicy, 'off');

  // Not a headset: the Browser target and host targets resolve exactly as before.
  assert.equal((await select({ name: 'Browser', kind: 'app', inputs: ['mouse'], target: 'webxr' }, 'webxr')).handPolicy, 'off');
  const browser = await select({ name: 'Browser', kind: 'app', inputs: ['mouse', 'hand'], target: 'webxr' }, 'webxr');
  assert.equal(browser.handPolicy, 'off'); assert.match(browser.handSkipped ?? '', /does not run in the browser/);
  assert.equal((await select({ name: 'Host', kind: 'app', inputs: ['mouse'] }, 'native')).handPolicy, 'off');
  assert.equal((await select({ name: 'Host', kind: 'app', inputs: ['mouse', 'hand'], headset: { hands: true } }, 'native')).handPolicy, 'native');
});
