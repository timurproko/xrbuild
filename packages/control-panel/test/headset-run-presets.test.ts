import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { headsetRunValues } from '../ui/headset-inputs.js';
import { runValues as valuesOf, sameRunValues as same } from '../ui/run-presets.js';
import { mutateRunPresets as mutate, readRunPresets as read, runPresetValues as check, withRunPresetValues as apply } from '../src/run-presets-state.ts';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';

// The bundled Headset owner is discovered, so its declaration checks and applies its presets.
const registry = headsetRegistry();
const runValues = (record: any) => valuesOf(record, registry), sameRunValues = (a: any, b: any) => same(a, b, registry);
const readRunPresets = (core: string, workspace: string) => read(core, workspace, registry);
const mutateRunPresets = (...args: [string, string, Parameters<typeof mutate>[2], string | undefined, Record<string, unknown>]) => mutate(...args, registry);
const runPresetValues = (value: unknown) => check(value, registry);
const withRunPresetValues = (m: Parameters<typeof apply>[0], run: Parameters<typeof apply>[1]) => apply(m, run, registry);

const legacy = { name: 'Sample', kind: 'app' as const, target: 'webxr' as const, platform: 'headset', display: 'desktop', inputs: ['mouse'],
  headset: { hands: false, controllers: true, handRay: true, controllerModels: 'simple' as const } };
const desktop = { display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true };

test('development-only values are ignored on load and comparison and dropped on the next preset save', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-development-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(workspace, 'config/run/presets.json'); await fs.mkdir(path.dirname(file), { recursive: true });
  const id = `r-${crypto.randomUUID()}`, record = { id, name: 'Legacy', ...desktop, dev: true, devServer: true };
  const before = JSON.stringify({ version: 1, presets: [record] }); await fs.writeFile(file, before);
  const store = await readRunPresets(core, workspace);
  assert.deepEqual(store.presets[0], { id, name: 'Legacy', ...desktop });
  assert.equal(await fs.readFile(file, 'utf8'), before, 'reads never rewrite older records');
  assert.deepEqual(runValues(record), desktop);
  assert.equal(sameRunValues({ ...record, dev: false }, record), true, 'development changes cannot turn a preset into Custom');
  await mutateRunPresets(core, workspace, 'rename', id, { name: 'Saved', revision: store.revision });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).presets[0], { id, name: 'Saved', ...desktop });
});

test('legacy headset build choices become Custom run values without rewriting or losing inactive options', () => {
  const before = structuredClone(legacy), values = headsetRunValues(legacy);
  assert.deepEqual(values.headset, legacy.headset);
  assert.deepEqual(values.inputs, ['controller']);
  assert.deepEqual(legacy, before);
  assert.deepEqual(runValues(values), values);
  assert.equal(sameRunValues(values, structuredClone(values)), true);
  assert.equal(sameRunValues(values, { ...values, headset: { ...values.headset, handRay: false } }), false);
  assert.equal(sameRunValues(values, desktop), false);
  assert.equal(sameRunValues(desktop, values), false);
  assert.deepEqual(withRunPresetValues(legacy, desktop), legacy, 'older clients do not overwrite saved headset choices with desktop fields');
});

test('headset presets validate, persist, select and overwrite alongside existing desktop presets', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'headset-run-presets-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let store = await readRunPresets(core, workspace);
  const first = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Desktop', values: desktop, revision: store.revision });
  const values = headsetRunValues(legacy);
  const added = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Headset', values, revision: first.revision });
  store = await readRunPresets(core, workspace);
  assert.deepEqual(store.presets[0], { id: first.id, name: 'Desktop', ...desktop });
  assert.deepEqual(store.presets[1], { id: added.id, name: 'Headset', ...values });
  const applied = withRunPresetValues({ ...legacy, headset: {} }, store.presets[1]);
  assert.deepEqual(applied.headset, legacy.headset);
  assert.deepEqual(applied.inputs, legacy.inputs, 'headset preset inputs are not written as native providers');
  assert.equal(applied.display, legacy.display);
  const changed = headsetRunValues({ headset: { hands: true, controllers: false, handRay: false, controllerModels: 'off' } });
  store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values: changed, revision: store.revision });
  assert.deepEqual(withRunPresetValues(legacy, store.presets[1]).headset, changed.headset);
  store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values: desktop, revision: store.revision });
  assert.equal(store.presets[1].headset, undefined, 'cross-kind API overwrite removes the old optional record');
  assert.throws(() => withRunPresetValues({ ...legacy, target: 'host' }, values), /Headset build/);
});

test('headset run presets reject invalid settings and mismatched input declarations', () => {
  const values = headsetRunValues(legacy);
  assert.deepEqual(runPresetValues(values), values);
  for (const bad of [
    { ...values, inputs: ['mouse'] },
    { ...values, headset: { ...values.headset, handRay: 'yes' } },
    { ...values, headset: { ...values.headset, controllerModels: 'unknown' } },
    { ...values, headset: { ...values.headset, controllerModels: ['simple'] } },
    { ...values, headset: { ...values.headset, extra: true } },
  ]) assert.throws(() => runPresetValues(bad), /Run preset headset/);
});

test('over HTTP, the discovered Headset owner supplies its declaration, and its presets drive Build values', async t => {
  const { REPO } = await import('../src/env.ts');
  const { createServer } = await import('../src/server.ts');
  const { freePort } = await import('../src/host-runner.ts');
  const { HEADSET_DECLARATION } = await import('./fixtures/headset-run-declaration.ts');
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts')); await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'headset-run-http-'));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  const panel = server.panel as any;
  await panel.loadPackagers();
  const base = `http://127.0.0.1:${server.port}/api`;
  const call = async (method: string, url: string, body?: unknown) => { const res = await fetch(base + url, { method, headers: { origin: new URL(base).origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: res.status, body: await res.json() }; };
  const plugins = (await call('GET', '/plugins')).body;
  assert.deepEqual(plugins.platformRuns.headset, JSON.parse(JSON.stringify(HEADSET_DECLARATION)), 'the bundled packager publishes exactly the fixture declaration');
  assert.equal(plugins.packagerProblems.filter((p: string) => /Run declaration/.test(p)).length, 0);
  const values = headsetRunValues(legacy);
  let state = (await call('GET', '/run/presets')).body;
  const added = await call('POST', '/run/presets', { name: 'Controllers', values, revision: state.revision });
  assert.equal(added.status, 200);
  assert.deepEqual(added.body.presets[0], { id: added.body.id, name: 'Controllers', ...values });
  const refused = await call('POST', '/run/presets', { name: 'Bad', values: { ...values, headset: { ...values.headset, startMode: 'framed' } }, revision: added.body.revision });
  assert.deepEqual([refused.status, refused.body.error], [400, 'Run preset headset settings are invalid']);
  // Build: the selected preset is authoritative; a missing one falls back to the current values only when they are sent.
  assert.deepEqual(await panel.packageRun({ runPreset: added.body.id, run: desktop }), { values, source: 'Run preset "Controllers"' });
  const missing = 'r-00000000-0000-4000-8000-0000000000ff';
  assert.deepEqual(await panel.packageRun({ runPreset: missing, run: values }), { values, source: 'current Run values', warning: 'The chosen Run preset no longer exists; packaging the current Run values instead.' });
  await assert.rejects(panel.packageRun({ runPreset: missing }), /no longer exists; choose another one/);
  assert.deepEqual(await panel.packageRun({ run: values }), { values, source: 'current Run values' }, 'Custom values are checked by their owner');
  await assert.rejects(panel.packageRun({ run: { ...values, inputs: ['mouse'] } }), /Run preset headset inputs do not match its settings/);
  assert.equal(await panel.packageRun({}), null);
  state = (await call('GET', '/run/presets')).body;
  assert.equal(state.presets.length, 1);
});

// Moved from headset-mouse-browser (migration audit, task 3.6): what a Headset build packages carries no host
// configuration, so no cursor or cursor scale; a host build carries both (Settings > Mouse).
test('a Headset build packages no cursor; a host build carries cursor and scale', async t => {
  const { REPO } = await import('../src/env.ts');
  const { createServer } = await import('../src/server.ts');
  const { freePort } = await import('../src/host-runner.ts');
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts')); await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'headset-cursor-'));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  const panel = server.panel as any;
  panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await panel.loadPackagers();
  const own = { name: 'Sample', kind: 'app', entry: 'dist', cursor: 'arrow', cursorScale: 3 };
  const inputs = (manifest: object) => panel.packageRunInputs(manifest, {}, { cursor: 'arrow', cursorScale: 3 });
  assert.equal((await inputs({ ...own, target: 'webxr', platform: 'headset' })).config, undefined, 'a Headset package gets no host config, so no cursor');
  const host = await inputs({ ...own, display: 'desktop', inputs: ['mouse', 'keyboard'] });
  assert.deepEqual([host.config?.cursor, host.config?.cursorScale], ['arrow', 3]);
});
