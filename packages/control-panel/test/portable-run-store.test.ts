import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { prepareEmbeddedProject } from '../src/embedded-project-state.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { archiveProject, unarchiveProject } from '../src/layout.ts';
import { withPortableFileIo } from '../src/portable-run-files.ts';
import { admitPortablePluginBlocks, checkPortablePluginDeclaration, portablePluginRegistry } from '../src/portable-run-plugins.ts';
import { checkPortableRunAppScope, copyPortableRunPresetToWorkingCopy, mutatePortableRunLibrary, readPortableRunLibrary, readPortableRunWorkingCopy, resetReplacedPortableRunApp, writePortableRunWorkingCopy, type PortableRunAppScope } from '../src/portable-run-store.ts';
import { readActiveRunSlot, readRunLocalSettings, RUN_LOCAL_COMPANIONS, runSlotSeed, saveActiveRunSlot, saveRunLocalSettings } from '../src/run-local-settings.ts';
import { moveProject } from '../src/projects.ts';

const LIBRARY = 'config/run/portable-presets.json';
const BROWSER = { general: { inputs: ['mouse'], fullscreen: false } }, DESKTOP = { general: { display: 'provider:stereo-panel' } };
const BLOCK = { owner: 'workspace:tracker', schema: 'smoothing', schemaVersion: '1.0.0', values: { enabled: true, steps: 2 } };
const tracker = (extra = {}) => portablePluginRegistry([checkPortablePluginDeclaration('workspace:tracker', { version: 1, schema: 'smoothing', schemaVersion: '1.0.0', platforms: ['browser', 'desktop', 'headset'],
  fields: { enabled: { type: 'boolean' }, steps: { type: 'number', min: 1, max: 4, integer: true } }, ...extra })]);
const status = (code: number, message?: RegExp) => (error: any) => { assert.equal(error.status, code, error.stack); if (message) assert.match(error.message, message); return true; };
const sharing = (code = 'EPERM') => Object.assign(new Error('in use'), { code });
const id = (index: number) => `r-00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'ps' }), core = path.join(root, 'core'), workspace = path.join(root, 'ws'), projects = path.join(root, 'apps');
  for (const dir of [path.join(core, 'embedded'), workspace, projects]) await fs.mkdir(dir, { recursive: true });
  const file = path.join(workspace, LIBRARY);
  const read = () => readPortableRunLibrary(core, workspace);
  const edit = (platform: any, revision: any, change: any, registry?: any) => mutatePortableRunLibrary(core, workspace, platform, revision, change, registry);
  const add = async (platform: any, name: string, values: unknown, registry?: any) => edit(platform, (await read()).revision, { action: 'add', name, values }, registry);
  /** Siblings an operation must clean up. */
  const leftovers = async (target = file) => (await fs.readdir(path.dirname(target)).catch(() => [])).filter(name => /\.(lock|tmp)$/.test(name));
  const put = async (target: string, text: string | Buffer) => { await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, text); };
  return { root, core, workspace, projects, file, read, edit, add, leftovers, put };
}

// ---- Library ----
test('a missing library reads as three empty lists and creates nothing, whatever old records exist', async t => {
  const f = await fixture(t);
  assert.deepEqual((await f.read()).lists, { browser: [], desktop: [], headset: [] });
  assert.deepEqual(await fs.readdir(f.workspace), []);
  const missing = path.join(f.root, 'not', 'yet');
  assert.deepEqual((await readPortableRunLibrary(f.core, missing)).lists.desktop, []); assert.equal(existsSync(path.dirname(missing)), false);
  const old = path.join(f.workspace, 'config/run/presets.json'), sentinel = path.join(f.workspace, 'config/other.json');
  await f.put(old, '{ malformed'); await f.put(sentinel, 'sentinel');
  assert.deepEqual((await f.read()).lists, { browser: [], desktop: [], headset: [] });
  assert.equal(existsSync(f.file), false);
  await f.add('browser', 'Wall', BROWSER);
  assert.equal(await fs.readFile(old, 'utf8'), '{ malformed'); assert.equal(await fs.readFile(sentinel, 'utf8'), 'sentinel');
});
test('each platform has its own ordered list, names and stable ids', async t => {
  const f = await fixture(t);
  const one = await f.add('browser', '  Office ', BROWSER), two = await f.add('browser', 'Show', {}), other = await f.add('desktop', 'Office', DESKTOP);
  assert.equal(one.lists.browser[0].name, 'Office'); assert.match(one.createdId!, /^r-/);
  await assert.rejects(f.add('browser', 'Office', {}), status(400, /already used/));
  let state = await f.edit('browser', other.revision, { action: 'reorder', order: [two.createdId, one.createdId] });
  assert.deepEqual(state.lists.browser.map(preset => preset.name), ['Show', 'Office']);
  for (const order of [[one.createdId], [one.createdId, one.createdId], [one.createdId, other.createdId], [one.createdId, two.createdId, other.createdId]])
    await assert.rejects(f.edit('browser', state.revision, { action: 'reorder', order }), status(400));
  await assert.rejects(f.edit('browser', state.revision, { action: 'rename', id: one.createdId, name: 'Show' }), status(400, /already used/));
  state = await f.edit('browser', state.revision, { action: 'rename', id: one.createdId, name: 'Desk' });
  state = await f.edit('browser', state.revision, { action: 'overwrite', id: one.createdId, values: { general: { perspective: false } } });
  assert.deepEqual(state.lists.browser[1], { id: one.createdId, name: 'Desk', values: { general: { perspective: false } } });
  for (const change of [{ action: 'rename', id: other.createdId, name: 'X' }, { action: 'overwrite', id: other.createdId, values: {} }, { action: 'delete', id: other.createdId }])
    await assert.rejects(f.edit('browser', state.revision, change), status(404));
  assert.deepEqual(state.lists.desktop, other.lists.desktop); assert.deepEqual(state.lists.headset, []);
  for (const preset of [two, one]) state = await f.edit('browser', state.revision, { action: 'delete', id: preset.createdId });
  assert.deepEqual(state.lists.browser, []); assert.deepEqual(state.lists.desktop, other.lists.desktop);
  assert.deepEqual(await f.read(), state);
  assert.deepEqual(await f.leftovers(), []);
});
test('snapshots are detached and bad edits change nothing', async t => {
  const f = await fixture(t), values = structuredClone(BROWSER), saved = await f.add('browser', 'Wall', values);
  values.general.inputs.push('hand'); (saved.lists.browser[0].values.general as any).fullscreen = true;
  assert.deepEqual((await f.read()).lists.browser[0].values, BROWSER);
  const bytes = await fs.readFile(f.file), preset = saved.createdId;
  for (const change of [null, {}, { action: 'import' }, { action: 'constructor' }, { action: 'add', name: '', values: {} }, { action: 'add', name: 'a\nb', values: {} }, { action: 'add', name: 'x'.repeat(41), values: {} }, { action: 'add', name: 'X', values: { platform: 'browser' } },
    { action: 'add', name: 'X' }, { action: 'add', name: 'X', values: {}, id: preset }, { action: 'rename', id: 'r-1', name: 'X' }, { action: 'delete' }, { action: 'reorder', order: 'x' }])
    await assert.rejects(f.edit('browser', saved.revision, change), status(400), JSON.stringify(change));
  await assert.rejects(f.edit('visor', saved.revision, { action: 'delete', id: preset }), status(400));
  await assert.rejects(f.edit('browser', undefined, { action: 'delete', id: preset }), status(400, /revision/));
  assert.deepEqual(await fs.readFile(f.file), bytes);
});
test('a new or renamed name needs a visible character; a stored invisible one still loads and can be changed', async t => {
  const f = await fixture(t), saved = await f.add('browser', 'A', {}), preset = saved.createdId!;
  const bytes = await fs.readFile(f.file);
  for (const name of ['\u200b', '\u200d\u200b', '\ufeff\u200b', '\u00a0\u200c', '\u0301'])
    for (const change of [{ action: 'add', name, values: {} }, { action: 'rename', id: preset, name }])
      await assert.rejects(f.edit('browser', saved.revision, change), status(400, /visible/), JSON.stringify(change));
  assert.deepEqual(await fs.readFile(f.file), bytes);
  assert.equal((await f.edit('browser', saved.revision, { action: 'rename', id: preset, name: '\u200bB' })).lists.browser[0].name, '\u200bB');
  // A name saved before the rule: the library still reads, and the preset can be renamed or deleted.
  const document = JSON.parse(await fs.readFile(f.file, 'utf8'));
  document.lists.browser[0].name = '\u200b';
  await fs.writeFile(f.file, JSON.stringify(document));
  const legacy = await f.read();
  assert.equal(legacy.lists.browser[0].name, '\u200b');
  const renamed = await f.edit('browser', legacy.revision, { action: 'rename', id: preset, name: 'Named' });
  assert.equal(renamed.lists.browser[0].name, 'Named');
});
test('a library edit performs the action it checked, even if the caller changes its edit object meanwhile', async t => {
  const f = await fixture(t), saved = await f.add('browser', 'A', {}), preset = saved.createdId!;
  const edit: any = { action: 'rename', id: preset, name: 'B' };
  const pending = f.edit('browser', saved.revision, edit);
  edit.action = 'delete';
  const state = await pending;
  assert.deepEqual(state.lists.browser.map(item => [item.id, item.name]), [[preset, 'B']]);
});
test('a list and the document stay bounded', async t => {
  const f = await fixture(t), presets = Array.from({ length: 64 }, (_, i) => ({ id: id(i), name: `P${i}`, values: {} as object }));
  const document = (browser: unknown[]) => JSON.stringify({ version: 1, generation: id(0).slice(2), lists: { browser, desktop: [], headset: [] } });
  await f.put(f.file, document(presets));
  await assert.rejects(f.add('browser', 'One more', {}), status(400, /At most 64/));
  assert.equal((await f.add('headset', 'Room', {})).lists.headset.length, 1, 'other platforms keep their own room');
  const layouts = Array.from({ length: 64 }, (_, i) => `${'l'.repeat(45)}-${String(i).padStart(2, '0')}`);
  const desktop = Array.from({ length: 64 }, (_, i) => ({ id: id(100 + i), name: `D${i}`, values: { debug: { layoutIds: layouts } } }));
  await f.put(f.file, JSON.stringify({ version: 1, generation: id(0).slice(2), lists: { browser: [], desktop, headset: [] } }));
  let { revision } = await f.read(), refusal: any;
  for (let i = 0; i < 64 && !refusal; i++) await f.edit('browser', revision, { action: 'add', name: `B${i}`, values: { plugins: widest() } }, widestRegistry()).then(state => { revision = state.revision; }, error => { refusal = error; });
  assert.ok(status(400, /oversized/)(refusal)); assert.equal((await f.read()).revision, revision, 'the last accepted save stays');
});
const WIDE_KEYS = Array.from({ length: 16 }, (_, i) => `${'k'.repeat(30)}-${String.fromCharCode(97 + i)}`);
const widest = () => Array.from({ length: 6 }, (_, i) => ({ ...BLOCK, schema: `wide${i}`, values: Object.fromEntries(WIDE_KEYS.map(key => [key, 'v'.repeat(32)])) }));
const widestRegistry = () => portablePluginRegistry(widest().map(({ owner, schema, schemaVersion }) => checkPortablePluginDeclaration(owner, { version: 1, schema, schemaVersion, platforms: ['browser', 'desktop', 'headset'],
  fields: Object.fromEntries(WIDE_KEYS.map(key => [key, { type: 'enum', options: ['v'.repeat(32)] }])) })));
test('a saved Headset ray and model choice survives overwriting the inputs', async t => {
  const f = await fixture(t);
  let state = await f.add('headset', 'Room', { general: { inputs: ['hand', 'controller'], handRay: true, controllerModels: 'off' } });
  const preset = state.createdId;
  for (const inputs of [['hand'], ['controller'], [], ['hand', 'controller']]) {
    const { general } = (await f.read()).lists.headset[0].values as any;
    state = await f.edit('headset', state.revision, { action: 'overwrite', id: preset, values: { general: { ...general, inputs } } });
    assert.deepEqual((await f.read()).lists.headset[0].values, { general: { inputs, handRay: true, controllerModels: 'off' } });
  }
});

// ---- Revisions and refused documents ----
test('stale, missing and externally changed revisions are refused; restored values get a new revision', async t => {
  const f = await fixture(t), empty = await f.read();
  const first = await f.add('browser', 'A', BROWSER), preset = first.createdId;
  await assert.rejects(f.edit('browser', empty.revision, { action: 'add', name: 'B', values: {} }), status(409, /changed/));
  const renamed = await f.edit('browser', first.revision, { action: 'rename', id: preset, name: 'B' });
  const restored = await f.edit('browser', renamed.revision, { action: 'rename', id: preset, name: 'A' });
  assert.deepEqual(restored.lists, first.lists); assert.notEqual(restored.revision, first.revision);
  await assert.rejects(f.edit('browser', first.revision, { action: 'delete', id: preset }), status(409, /changed/));
  await fs.appendFile(f.file, ' ');
  await assert.rejects(f.edit('browser', restored.revision, { action: 'delete', id: preset }), status(409, /changed/));
  assert.deepEqual((await f.read()).lists, first.lists);
  const other = path.join(f.root, 'ws2'); await f.put(path.join(other, LIBRARY), await fs.readFile(f.file));
  assert.notEqual((await readPortableRunLibrary(f.core, other)).revision, (await f.read()).revision, 'a revision belongs to one store');
});
test('two writers with one revision commit once', async t => {
  const f = await fixture(t), { revision } = await f.add('browser', 'A', BROWSER);
  const results = await Promise.allSettled(['B', 'C'].map(name => f.edit('browser', revision, { action: 'add', name, values: {} })));
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  status(409)((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason);
  assert.equal((await f.read()).lists.browser.length, 2); assert.deepEqual(await f.leftovers(), []);
});
test('corrupt, unsupported, oversized and linked documents are refused and kept', async t => {
  const f = await fixture(t), good = { version: 1, generation: id(1).slice(2), lists: { browser: [{ id: id(1), name: 'SECRET', values: BROWSER }], desktop: [], headset: [] } };
  const list = (browser: unknown[]) => JSON.stringify({ ...good, lists: { ...good.lists, browser } }), preset = good.lists.browser[0];
  await f.put(f.file, JSON.stringify(good)); const { revision } = await f.read();
  const refused = async (label: string) => {
    await assert.rejects(f.read(), (error: any) => status(409)(error) && !error.message.includes('SECRET'), label);
    await assert.rejects(f.edit('browser', revision, { action: 'delete', id: id(1) }), status(409), label);
  };
  for (const [label, text] of Object.entries<string | Buffer>({ empty: '', malformed: '{"SECRET"', array: '[]', 'invalid UTF-8': Buffer.concat([Buffer.from(JSON.stringify(good).slice(0, -1)), Buffer.from([0xff, 0x7d])]),
    version: JSON.stringify({ ...good, version: 2 }), generation: JSON.stringify({ ...good, generation: 'SECRET' }), 'extra key': JSON.stringify({ ...good, SECRET: 1 }), 'missing list': JSON.stringify({ ...good, lists: { browser: [] } }),
    'old shape': JSON.stringify({ version: 1, presets: [] }), 'duplicate id': list([preset, { ...preset, name: 'B' }]), 'duplicate name': list([preset, { ...preset, id: id(2) }]), 'untrimmed name': list([{ ...preset, name: ' A' }]),
    'wrong platform field': list([{ ...preset, values: { debug: { layoutIds: [] } } }]), 'too many': list(Array.from({ length: 65 }, (_, i) => ({ id: id(i), name: `P${i}`, values: {} }))), oversized: JSON.stringify(good) + ' '.repeat(256 * 1024) })) {
    await fs.writeFile(f.file, text); await refused(label);
    assert.deepEqual(await fs.readFile(f.file), Buffer.from(text), label); assert.deepEqual(await f.leftovers(), [], label);
  }
  await fs.writeFile(f.file, JSON.stringify(good));
  const twin = path.join(f.root, 'twin.json'); await fs.link(f.file, twin); await refused('hard link'); await fs.rm(twin);
  assert.equal((await f.read()).revision, revision);
  const run = path.dirname(f.file), outside = path.join(f.root, 'outside');
  await fs.rename(run, outside); await fs.symlink(outside, run, 'junction'); await refused('linked parent');
  assert.deepEqual(await fs.readdir(outside), ['portable-presets.json']); assert.equal(await fs.readFile(path.join(outside, 'portable-presets.json'), 'utf8'), JSON.stringify(good));
  await fs.unlink(run); await fs.mkdir(f.file, { recursive: true }); await refused('directory');
});

// ---- Locks, interrupted writers and recovery ----
test('a live writer blocks a competing edit while readers see the previous, then the new document', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), lock = `${f.file}.lock`;
  let reached!: () => void, release!: () => void;
  const staged = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  const writer = withPortableFileIo({ rename: async (from, to) => { reached(); await gate; await fs.rename(from, to); } }, () => f.edit('browser', before.revision, { action: 'rename', id: before.createdId, name: 'B' }));
  await staged;
  const held = await fs.lstat(lock, { bigint: true });
  await assert.rejects(f.edit('browser', before.revision, { action: 'delete', id: before.createdId }), status(409, /config\/run\/portable-presets\.json\.lock/));
  assert.equal((await fs.lstat(lock, { bigint: true })).ino, held.ino); assert.equal((await f.read()).revision, before.revision);
  release();
  const saved = await writer;
  assert.deepEqual(await f.read(), saved); assert.equal(saved.lists.browser[0].name, 'B'); assert.deepEqual(await f.leftovers(), []);
});
test('a caught failure keeps the committed bytes, cleans up and can be retried at once', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), bytes = await fs.readFile(f.file);
  const change = { action: 'rename', id: before.createdId, name: 'B' };
  let delays = 0;
  await assert.rejects(withPortableFileIo({ platform: 'win32', delay: async () => { delays++; }, rename: async () => { throw Object.assign(new Error('disk'), { code: 'EIO' }); } }, () => f.edit('browser', before.revision, change)), { code: 'EIO' });
  await assert.rejects(withPortableFileIo({ platform: 'linux', delay: async () => { delays++; }, rename: async () => { throw sharing(); } }, () => f.edit('browser', before.revision, change)), { code: 'EPERM' });
  assert.equal(delays, 0, 'neither an unrelated error nor another platform is retried');
  assert.deepEqual(await fs.readFile(f.file), bytes); assert.deepEqual(await f.leftovers(), []);
  assert.equal((await f.edit('browser', before.revision, change)).lists.browser[0].name, 'B');
});
test('a writer that lost its lock neither commits nor removes the next writer\'s lock', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), lock = `${f.file}.lock`, bytes = await fs.readFile(f.file);
  await assert.rejects(withPortableFileIo({ platform: 'win32', rename: async () => { throw sharing(); }, delay: async () => { await fs.rename(lock, `${lock}.old`); await fs.writeFile(lock, 'next'); } },
    () => f.edit('browser', before.revision, { action: 'delete', id: before.createdId })), status(409, /lock was removed/));
  assert.equal(await fs.readFile(lock, 'utf8'), 'next'); assert.deepEqual(await fs.readFile(f.file), bytes);
});
test('a dead writer leaves reads working and one exact lock to remove offline', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), bytes = await fs.readFile(f.file);
  const url = (name: string) => JSON.stringify(new URL(`../src/${name}`, import.meta.url).href);
  const script = `const [core, workspace, revision, id] = process.argv.slice(1);
    const { withPortableFileIo } = await import(${url('portable-run-files.ts')}), { mutatePortableRunLibrary } = await import(${url('portable-run-store.ts')});
    await withPortableFileIo({ rename: async () => process.exit(7) }, () => mutatePortableRunLibrary(core, workspace, 'browser', revision, { action: 'rename', id, name: 'LOST' }));`;
  const code = await new Promise(resolve => { execFile(process.execPath, ['--input-type=module', '-e', script, f.core, f.workspace, before.revision, before.createdId!], error => resolve((error as any)?.code)); });
  assert.equal(code, 7);
  const siblings = await f.leftovers(), orphan = siblings.find(name => name.endsWith('.tmp'))!;
  assert.equal(siblings.length, 2); assert.ok(siblings.includes('portable-presets.json.lock'));
  const { createdId: _created, ...snapshot } = before;
  assert.deepEqual(await f.read(), snapshot);
  const change = { action: 'rename', id: before.createdId, name: 'B' };
  for (let i = 0; i < 2; i++) await assert.rejects(f.edit('browser', before.revision, change), status(409, /stop every panel, worker and other writer of this workspace, then remove exactly config\/run\/portable-presets\.json\.lock and try again/));
  // The runbook: writers are confirmed stopped (the child exited), the entry is a plain single-link file, and only it is removed.
  const lock = path.join(path.dirname(f.file), 'portable-presets.json.lock'), entry = await fs.lstat(lock);
  assert.ok(entry.isFile() && entry.nlink === 1); await fs.unlink(lock);
  assert.deepEqual(await fs.readFile(f.file), bytes); assert.equal((await f.read()).revision, before.revision);
  assert.equal((await f.edit('browser', before.revision, change)).lists.browser[0].name, 'B');
  assert.deepEqual(await f.leftovers(), [orphan], 'the orphan is never promoted'); assert.match(await fs.readFile(path.join(path.dirname(f.file), orphan), 'utf8'), /LOST/);
});

// ---- Replacement between a reader's path check and its open ----
test('a reader retries one replacement between its path check and open, from a fresh guard', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER);
  let opens = 0;
  const raced = (replace: (open: number) => Promise<void>, closed = async () => {}) => withPortableFileIo({ open: async (file, flags, mode) => {
    await replace(++opens);
    const handle = await fs.open(file, flags, mode), close = handle.close.bind(handle);
    handle.close = async () => { await close(); await closed(); };
    return handle;
  } }, f.read);
  const replace = async (bytes: string | Buffer) => { const next = path.join(f.root, 'next.json'); await fs.writeFile(next, bytes); await fs.rename(next, f.file); };
  const swap = async (name: string) => replace((await fs.readFile(f.file, 'utf8')).replace(/"name":"[^"]*"/, `"name":"${name}"`));
  const old = await fs.readFile(f.file), saved = await f.edit('browser', before.revision, { action: 'rename', id: before.createdId, name: 'B' }), next = await fs.readFile(f.file);
  await replace(old); assert.equal((await f.read()).revision, before.revision);
  const seen = await raced(async open => { if (open === 1) await replace(next); });
  assert.deepEqual(seen, saved); assert.equal(opens, 2);
  opens = 0;
  await assert.rejects(raced(async open => swap(`S${open}`)), status(409, /changed/)); assert.equal(opens, 2, 'bounded');
  opens = 0;
  await assert.rejects(raced(async () => swap('T'), async () => { await fs.rm(f.file); }), status(409, /changed/), 'a document that disappears is not an empty library'); assert.equal(opens, 1);
  await f.put(f.file, JSON.stringify({ version: 1, generation: id(1).slice(2), lists: before.lists })); opens = 0;
  await assert.rejects(raced(async () => swap('U'), async () => { await fs.link(f.file, path.join(f.root, 'alias.json')); }), status(409, /unsafe/)); assert.equal(opens, 1, 'the fresh guard refuses before another open');
});
test('a file in place of a store directory is refused, not read as empty', async t => {
  const f = await fixture(t), { revision } = await f.read(), config = path.join(f.workspace, 'config');
  await fs.writeFile(config, 'sentinel');
  await assert.rejects(f.read(), status(409, /obstructed/));
  await assert.rejects(f.edit('browser', revision, { action: 'add', name: 'A', values: {} }), status(409, /obstructed/));
  assert.equal(await fs.readFile(config, 'utf8'), 'sentinel'); assert.deepEqual(await fs.readdir(f.workspace), ['config']);
  await assert.rejects(readPortableRunLibrary(f.core, path.join(config, 'below')), status(409), 'nor a workspace that would be created below one');
});

// ---- Opaque plugin blocks ----
test('blocks of an unavailable owner survive unrelated edits but cannot be added or changed', async t => {
  const f = await fixture(t), values = { ...BROWSER, plugins: [BLOCK] };
  await assert.rejects(f.add('browser', 'A', values), status(400, /owner-unavailable/));
  await assert.rejects(f.add('browser', 'A', { plugins: [{ ...BLOCK, values: { steps: 9 } }] }, tracker()), status(400, /invalid-values/));
  const first = await f.add('browser', 'A', values, tracker()), second = await f.add('browser', 'B', {}), preset = first.createdId, other = second.createdId;
  let state = await f.edit('browser', second.revision, { action: 'rename', id: preset, name: 'C' });
  state = await f.edit('browser', state.revision, { action: 'reorder', order: [other, preset] });
  state = await f.edit('browser', state.revision, { action: 'overwrite', id: other, values: BROWSER });
  state = await f.edit('browser', state.revision, { action: 'overwrite', id: preset, values: { general: { fullscreen: true }, plugins: [BLOCK] } });
  assert.deepEqual(state.lists.browser[1].values, { general: { fullscreen: true }, plugins: [BLOCK] });
  const bytes = await fs.readFile(f.file);
  for (const [target, plugins] of [[preset, [{ ...BLOCK, values: { ...BLOCK.values, steps: 3 } }]], [preset, [BLOCK, { ...BLOCK, schemaVersion: '2.0.0' }]], [other, [BLOCK]]])
    await assert.rejects(f.edit('browser', state.revision, { action: 'overwrite', id: target, values: { plugins } }), status(400, /owner-unavailable/));
  assert.deepEqual(await fs.readFile(f.file), bytes);
  const narrower = tracker({ fields: { enabled: { type: 'boolean' } } });
  await assert.rejects(f.edit('browser', state.revision, { action: 'overwrite', id: other, values: { plugins: [BLOCK] } }, narrower), status(400, /invalid-values/));
  state = await f.edit('browser', state.revision, { action: 'overwrite', id: other, values: { plugins: [BLOCK] } }, tracker());
  state = await f.edit('browser', state.revision, { action: 'overwrite', id: preset, values: {} });
  assert.deepEqual(state.lists.browser.map(entry => entry.values), [{ plugins: [BLOCK] }, {}], 'leaving a block out removes it');
});

// ---- Windows sharing failures ----
test('a reader that briefly blocks the rename delays one commit under the same lock', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), lock = `${f.file}.lock`;
  const reader = await fs.open(f.file, 'r'), delays: number[] = [], locks = new Set<bigint>();
  let closed = false, renames = 0;
  onTeardown(t, async () => { if (!closed) await reader.close(); });
  const saved = await withPortableFileIo({ platform: 'win32',
    rename: async (from, to) => { renames++; locks.add((await fs.lstat(lock, { bigint: true })).ino); if (!closed) throw sharing(); await fs.rename(from, to); },
    delay: async ms => { delays.push(ms); locks.add((await fs.lstat(lock, { bigint: true })).ino); await reader.close(); closed = true; },
  }, () => f.edit('browser', before.revision, { action: 'rename', id: before.createdId, name: 'B' }));
  assert.equal(renames, 2); assert.deepEqual(delays, [15]); assert.equal(locks.size, 1);
  assert.deepEqual(await f.read(), saved); assert.deepEqual(await f.leftovers(), []);
});
test('every attempt rechecks the revision and the path', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), change = { action: 'delete', id: before.createdId };
  let renames = 0;
  const blocked = (during: () => Promise<void>) => withPortableFileIo({ platform: 'win32', rename: async () => { renames++; throw sharing('EBUSY'); }, delay: during }, () => f.edit('browser', before.revision, change));
  await assert.rejects(blocked(() => fs.appendFile(f.file, '\n')), status(409, /changed/)); assert.equal(renames, 1);
  const bytes = await fs.readFile(f.file), { revision } = await f.read(), twin = path.join(f.root, 'twin.json');
  await assert.rejects(withPortableFileIo({ platform: 'win32', rename: async () => { renames++; throw sharing('EACCES'); }, delay: () => fs.link(f.file, twin) }, () => f.edit('browser', revision, change)), status(409, /unsafe/));
  assert.equal(renames, 2); assert.deepEqual(await fs.readFile(f.file), bytes); assert.deepEqual(await f.leftovers(), []);
});
test('a blocked rename gives up after ten attempts and 675 ms', async t => {
  const f = await fixture(t), before = await f.add('browser', 'A', BROWSER), bytes = await fs.readFile(f.file), delays: number[] = [];
  let renames = 0;
  await assert.rejects(withPortableFileIo({ platform: 'win32', rename: async () => { renames++; throw sharing(); }, delay: async ms => { delays.push(ms); } },
    () => f.edit('browser', before.revision, { action: 'delete', id: before.createdId })), status(409, /in use/));
  assert.equal(renames, 10); assert.deepEqual(delays, [15, 30, 45, 60, 75, 90, 105, 120, 135]); assert.equal(delays.reduce((a, b) => a + b), 675);
  assert.deepEqual(await fs.readFile(f.file), bytes); assert.deepEqual(await f.leftovers(), []);
});

// ---- App working copies ----
const manifest = { name: 'Demo', kind: 'app' };
async function apps(t: TestContext) {
  const f = await fixture(t);
  const app = async (relative: string, base = f.projects) => { const dir = path.join(base, 'projects', relative); await f.put(path.join(dir, 'app.json'), JSON.stringify(manifest)); return dir; };
  const catalog = (projects = f.projects) => discoverProjectCatalog(f.core, f.workspace, projects);
  const entry = async (key: string, projects?: string) => { const all = await catalog(projects), selected = all.projects.find(item => item.key === key); assert.ok(selected, `${key} is in the catalog`); return { all, selected }; };
  const scope = async (key = 'workspace:demo', projects = f.projects) => { const { all, selected } = await entry(key, projects); return checkPortableRunAppScope(f.core, projects, selected, all); };
  const working = (app: PortableRunAppScope) => readPortableRunWorkingCopy(f.workspace, app);
  const write = async (app: PortableRunAppScope, platform: any, values: unknown, extra: object = {}, registry?: any) =>
    writePortableRunWorkingCopy(f.workspace, app, platform, (await working(app)).revision, { action: 'write', values, ...extra } as any, registry);
  const documents = async () => (await fs.readdir(path.join(f.workspace, 'config/projects'), { recursive: true }).catch(() => [] as string[])).filter(name => /\.(json|lock|tmp)$/.test(name)).map(name => path.join(f.workspace, 'config/projects', name));
  return { ...f, app, catalog, entry, scope, working, write, documents };
}

test('an app without values reads as empty; writes keep platforms apart and clear removes one entry', async t => {
  const f = await apps(t); await f.app('First/demo');
  const demo = await f.scope(), empty = await f.working(demo);
  assert.deepEqual(empty.entries, {}); assert.deepEqual(await fs.readdir(f.workspace), []);
  const values = structuredClone(BROWSER), hint = id(7);
  let state = await f.write(demo, 'browser', values, { previousPresetId: hint });
  values.general.inputs.push('hand');
  assert.deepEqual(state.entries, { browser: { values: BROWSER, previousPresetId: hint } });
  state = await f.write(demo, 'headset', { general: { handRay: true } });
  assert.deepEqual(state.entries, { browser: { values: BROWSER, previousPresetId: hint }, headset: { values: { general: { handRay: true } } } });
  (state.entries.browser!.values.general as any).fullscreen = true;
  assert.deepEqual((await f.working(demo)).entries.browser!.values, BROWSER);
  const cleared = await writePortableRunWorkingCopy(f.workspace, demo, 'browser', state.revision, { action: 'clear' });
  assert.deepEqual(cleared.entries, { headset: { values: { general: { handRay: true } } } });
  const last = await writePortableRunWorkingCopy(f.workspace, demo, 'headset', cleared.revision, { action: 'clear' });
  assert.deepEqual(last.entries, {}); assert.notEqual(last.revision, empty.revision);
  await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', empty.revision, { action: 'write', values: {} }), status(409, /changed/), 'clearing does not revive the first revision');
  await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', last.revision, { action: 'clear' }), status(404));
  for (const edit of [null, {}, { action: 'import' }, { action: 'write' }, { action: 'write', values: { dev: true } }, { action: 'write', values: {}, previousPresetId: 'custom' }, { action: 'clear', values: {} }])
    await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', last.revision, edit as any), status(400), JSON.stringify(edit));
  assert.equal((await f.documents()).length, 1);
});
test('apps, origins and project roots have separate working copies; preparing a bundled app keeps its own', async t => {
  const f = await apps(t), other = path.join(f.root, 'apps2');
  await f.app('First/demo'); await f.app('First/second'); await f.app('First/demo', other);
  const product = await f.app('core/demo', path.join(f.core, 'embedded'));
  const scopes = { demo: await f.scope(), second: await f.scope('workspace:second'), other: await f.scope('workspace:demo', other), bundled: await f.scope('bundled:demo') };
  for (const [name, app] of Object.entries(scopes)) { assert.deepEqual((await f.working(app)).entries, {}); await f.write(app, 'desktop', { hands: { presetId: `p-${name}` } }); }
  for (const [name, app] of Object.entries(scopes)) assert.deepEqual((await f.working(app)).entries, { desktop: { values: { hands: { presetId: `p-${name}` } } } });
  assert.equal((await f.documents()).length, 4);
  const before = await f.working(scopes.bundled), sources = await fs.readdir(product);
  await prepareEmbeddedProject(f.core, f.workspace, f.projects, (await f.entry('bundled:demo')).selected.project);
  const { selected } = await f.entry('bundled:demo');
  assert.notEqual(selected.project.dir, product, 'the prepared copy is the effective project');
  assert.deepEqual(await f.working(await f.scope('bundled:demo')), before); assert.deepEqual(await fs.readdir(product), sources);
});
test('only a valid member of the current catalog gets a scope', async t => {
  const f = await apps(t); const dir = await f.app('First/demo'), { all, selected } = await f.entry('workspace:demo');
  const check = (entry: any, catalog: any = all, projects = f.projects) => checkPortableRunAppScope(f.core, projects, entry, catalog);
  await assert.rejects(check({ ...selected }), status(409, /not in the current/));
  await assert.rejects(check(selected, { projects: [selected], problems: [] }), status(409, /not in the current/), 'a catalog without its rejected candidates proves nothing');
  await assert.rejects(check(selected, all, path.join(f.root, 'apps2')), status(409, /does not belong/));
  const twin = { ...selected, key: 'workspace:archive/DEMO', project: { ...selected.project, dir: path.join(f.projects, 'projects/First/renamed') } };
  await assert.rejects(check(selected, { ...all, projects: [selected, twin] }), status(409, /More than one/), 'equal normalized keys');
  await assert.rejects(readPortableRunWorkingCopy(f.workspace, {} as any), status(409)); await assert.rejects(readPortableRunWorkingCopy(f.workspace, { ...await check(selected) }), status(409));
  await fs.writeFile(path.join(dir, 'app.json'), '{');
  await assert.rejects(f.scope(), status(409, /valid manifest/));
  await f.app('First/demo'); await f.app('archive/demo');
  for (const key of ['workspace:demo', 'workspace:archive/demo']) await assert.rejects(f.scope(key), status(409, /More than one/), `${key} with a live and an archived folder`);
});
test('a scope stops working once its folder is replaced, also between rename attempts', async t => {
  const f = await apps(t), dir = await f.app('First/demo'), demo = await f.scope(), saved = await f.write(demo, 'browser', BROWSER), [file] = await f.documents(), bytes = await fs.readFile(file);
  const replace = async () => { await fs.rename(dir, path.join(f.root, 'gone')); await f.app('First/demo'); };
  await assert.rejects(withPortableFileIo({ platform: 'win32', rename: async () => { throw sharing(); }, delay: replace }, () => f.write(demo, 'browser', {})), status(409, /replaced/));
  assert.deepEqual(await fs.readFile(file), bytes); assert.deepEqual(await f.leftovers(file), []);
  await assert.rejects(f.working(demo), status(409, /replaced/));
  await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', saved.revision, { action: 'clear' }), status(409, /replaced/));
  assert.deepEqual(await fs.readFile(file), bytes);
});
// A one-off refusal of a folder nothing moved was once reported as a moved folder, leaving no trace of its cause.
test('a folder the system refuses to read is named with the system\'s error code, and the same scope works once it can be read', { skip: process.platform !== 'win32' && 'Windows ACLs' }, async t => {
  const f = await apps(t), dir = await f.app('First/demo'), { all, selected } = await f.entry('workspace:demo'), demo = await f.scope();
  const system32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  const run = (tool: string, args: string[]) => { const done = spawnSync(path.join(system32, tool), args, { encoding: 'utf8', windowsHide: true }); assert.equal(done.status, 0, done.stdout + done.stderr); return done.stdout; };
  const me = `*${run('whoami.exe', ['/user', '/fo', 'csv', '/nh']).trim().split(',').at(-1)!.replaceAll('"', '')}`;
  const allow = () => { run('icacls.exe', [path.dirname(dir), '/remove:d', me]); run('icacls.exe', [dir, '/remove:d', me]); };
  onTeardown(t, allow);
  // Listing the parent also grants a folder's attributes, so both are denied.
  run('icacls.exe', [dir, '/deny', `${me}:(RA)`]); run('icacls.exe', [path.dirname(dir), '/deny', `${me}:(RD)`]);
  const refused = status(409, /^The app folder could not be read \(EPERM\); try again$/);
  await assert.rejects(checkPortableRunAppScope(f.core, f.projects, selected, all), refused, 'a new scope, as Play and the Run settings view check');
  await assert.rejects(f.working(demo), refused, 'a scope checked before the refusal');
  allow();
  assert.deepEqual((await f.working(demo)).entries, {});
});
test('corrupt, unsupported, oversized and obstructed working copies are refused and kept', async t => {
  const f = await apps(t); await f.app('First/demo');
  const demo = await f.scope(), { revision } = await f.write(demo, 'browser', BROWSER), [file] = await f.documents(), text = await fs.readFile(file, 'utf8'), good = JSON.parse(text);
  for (const bad of ['', '{', text.slice(0, 40), JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, appFingerprint: 'x' }), JSON.stringify({ ...good, entries: { visor: {} } }), JSON.stringify({ ...good, entries: { headset: good.entries.browser } }),
    JSON.stringify({ ...good, entries: { browser: { ...good.entries.browser, previousPresetId: 'custom' } } }), JSON.stringify({ ...good, active: 'browser' }), text + ' '.repeat(32 * 1024)]) {
    await fs.writeFile(file, bad);
    await assert.rejects(f.working(demo), status(409), bad.slice(0, 80)); await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', revision, { action: 'clear' }), status(409));
    assert.equal(await fs.readFile(file, 'utf8'), bad);
  }
  await fs.writeFile(file, text); assert.equal((await f.working(demo)).revision, revision);
  const projects = path.join(f.workspace, 'config/projects'); await fs.rename(projects, path.join(f.root, 'aside')); await fs.writeFile(projects, 'sentinel');
  await assert.rejects(f.working(demo), status(409, /obstructed/)); await assert.rejects(writePortableRunWorkingCopy(f.workspace, demo, 'browser', revision, { action: 'clear' }), status(409, /obstructed/));
  assert.equal(await fs.readFile(projects, 'utf8'), 'sentinel'); assert.deepEqual(await fs.readdir(path.join(f.workspace, 'config')), ['projects']);
});
test('a file in place of the config folder obstructs both stores', async t => {
  const f = await apps(t); await f.app('First/demo');
  const demo = await f.scope(), library = await f.read(), copy = await f.working(demo), config = path.join(f.workspace, 'config');
  await fs.writeFile(config, 'sentinel');
  for (const attempt of [f.read, () => f.working(demo), () => f.edit('browser', library.revision, { action: 'add', name: 'A', values: {} }),
    () => writePortableRunWorkingCopy(f.workspace, demo, 'browser', copy.revision, { action: 'write', values: {} }),
    () => copyPortableRunPresetToWorkingCopy(f.workspace, demo, 'browser', { presetId: id(1), libraryRevision: library.revision }, copy.revision)])
    await assert.rejects(attempt(), status(409, /obstructed/));
  assert.ok((await fs.lstat(config)).isFile()); assert.equal(await fs.readFile(config, 'utf8'), 'sentinel'); assert.deepEqual(await fs.readdir(f.workspace), ['config']);
});
test('the largest values on every platform fit one working copy', async t => {
  const f = await apps(t); await f.app('First/demo');
  const demo = await f.scope(), plugins = widest(), layoutIds = Array.from({ length: 64 }, (_, i) => `${'l'.repeat(45)}-${String(i).padStart(2, '0')}`);
  const host = { mouse: { cursor: 'ring-dot', cursorScale: 1.5 }, hands: { presetId: `p-${'a'.repeat(64)}` }, render: { antialias: 'msaa-8', ambientOcclusion: 'full', renderScale: 0.75, quality: 'medium', preset: 'medium' }, plugins };
  await f.write(demo, 'browser', host, {}, widestRegistry()); await f.write(demo, 'desktop', { ...host, debug: { layoutIds } }, {}, widestRegistry());
  assert.equal(Object.keys((await f.write(demo, 'headset', { plugins }, {}, widestRegistry())).entries).length, 3);
});
test('working copies follow an app through section moves, archive and restore', async t => {
  const f = await apps(t); await f.app('First/demo');
  const unrelated = [path.join(f.workspace, 'config/run/presets.json'), path.join(f.workspace, 'config/projects/legacy/run.json'), path.join(f.projects, 'notes.txt')];
  for (const file of unrelated) await f.put(file, 'sentinel');
  await f.add('browser', 'A', BROWSER); const library = await fs.readFile(f.file);
  let app = await f.scope(); await f.write(app, 'browser', BROWSER); await f.write(app, 'desktop', DESKTOP); let latest = await f.write(app, 'headset', { general: { controllerModels: 'off' } });
  const [file] = (await f.documents()).filter(name => name.endsWith('portable-run-working.json'));
  const project = async (key = 'workspace:demo') => (await f.entry(key)).selected.project;
  const settled = async (key?: string) => { app = await f.scope(key); assert.deepEqual(await f.working(app), latest); assert.deepEqual((await f.documents()).filter(name => name.endsWith('portable-run-working.json')), [file]); };
  await moveProject(f.projects, await project(), 'Next'); assert.equal(existsSync(path.join(f.projects, 'projects/First/demo')), false);
  await assert.rejects(f.working(app), status(409, /reload/), 'a scope from before the move is refreshed from the catalog');
  await settled(); latest = await f.write(app, 'browser', { general: { fullscreen: true } });
  await moveProject(f.projects, await project(), 'First'); await settled();
  await archiveProject(f.projects, await project()); await settled('workspace:archive/demo');
  latest = await f.write(app, 'desktop', { render: { renderScale: 1 } });
  await unarchiveProject(f.projects, await project('workspace:archive/demo')); await settled();
  assert.deepEqual(latest.entries, { browser: { values: { general: { fullscreen: true } } }, desktop: { values: { render: { renderScale: 1 } } }, headset: { values: { general: { controllerModels: 'off' } } } });
  for (const other of unrelated) assert.equal(await fs.readFile(other, 'utf8'), 'sentinel');
  assert.deepEqual(await fs.readFile(f.file), library); assert.equal(await fs.readFile(path.join((await project()).dir, 'app.json'), 'utf8'), JSON.stringify(manifest));
});
test('unavailable plugin values survive unrelated app edits and belong to one platform entry', async t => {
  const f = await apps(t); await f.app('First/demo');
  const demo = await f.scope(), refused = (platform: string, plugins: unknown[]) => assert.rejects(f.write(demo, platform, { plugins }), status(400, /owner-unavailable/));
  await refused('browser', [BLOCK]);
  await f.write(demo, 'browser', { plugins: [BLOCK] }, {}, tracker()); await f.write(demo, 'desktop', DESKTOP);
  const state = await f.write(demo, 'browser', { ...BROWSER, plugins: [BLOCK] });
  assert.deepEqual(state.entries.browser!.values, { ...BROWSER, plugins: [BLOCK] });
  await refused('desktop', [BLOCK]); await refused('browser', [{ ...BLOCK, values: { enabled: false } }]);
  assert.deepEqual(await f.working(demo), state);
});

// ---- Real catalog ambiguity and reassigned names ----
test('two live folders of one name are both refused, and the name\'s next owner cannot use the first app\'s values', async t => {
  const f = await apps(t), first = await f.app('First/demo'), aside = path.join(f.root, 'aside');
  let demo = await f.scope(); const empty = await f.working(demo), saved = await f.write(demo, 'browser', BROWSER), [file] = await f.documents(), bytes = await fs.readFile(file);
  const preset = await f.add('browser', 'A', {});
  const second = await f.app('Next/demo'), both = await f.catalog();
  assert.deepEqual(both.projects.map(entry => entry.key).sort(), ['workspace:demo', 'workspace:demo@Next']); assert.deepEqual(both.rejectedCandidates, []);
  for (const key of ['workspace:demo', 'workspace:demo@Next']) await assert.rejects(f.scope(key), status(409, /More than one/), key);
  await fs.rename(first, aside);
  const next = await f.scope();
  const hidden = (error: any) => status(409)(error) && !JSON.stringify([error.message, error.details ?? '']).includes(saved.revision);
  await assert.rejects(f.working(next), (error: any) => hidden(error) && /another app/.test(error.message));
  for (const edit of [{ action: 'write', values: {} }, { action: 'clear' }] as const) await assert.rejects(writePortableRunWorkingCopy(f.workspace, next, 'browser', saved.revision, edit), hidden);
  await assert.rejects(copyPortableRunPresetToWorkingCopy(f.workspace, next, 'browser', { presetId: preset.createdId!, libraryRevision: preset.revision }, saved.revision), hidden);
  assert.deepEqual(await fs.readFile(file), bytes); assert.deepEqual(await f.documents(), [file]);
  await fs.rename(second, path.join(f.root, 'second')); await fs.mkdir(path.dirname(first), { recursive: true }); await fs.rename(aside, first);
  demo = await f.scope(); assert.deepEqual(await f.working(demo), saved);
  await fs.rm(file); assert.equal((await f.working(demo)).revision, empty.revision);
  await fs.rename(first, aside); await fs.rename(path.join(f.root, 'second'), second);
  assert.notEqual((await f.working(await f.scope())).revision, empty.revision, 'an empty revision belongs to one app too');
});
test('a recreated app folder is told which document to review, and Reset removes only what the former folder left', async t => {
  const f = await apps(t), dir = await f.app('First/demo'), seed = runSlotSeed(manifest as any);
  const old = await f.scope();
  await f.write(old, 'browser', BROWSER);
  await saveRunLocalSettings(f.workspace, old, true, (await readRunLocalSettings(f.workspace, old)).revision);
  const preset = await f.add('browser', 'A', {}), library = await fs.readFile(f.file);
  // The folder is deleted and made again under the same name: another folder, so its documents are not its own.
  await fs.rm(dir, { recursive: true }); await f.app('First/demo');
  const next = await f.scope();
  const named = (error: any) => {
    assert.equal(error.status, 409); assert.equal(error.details?.reason, 'app-replaced');
    assert.match(error.details.document, /^config\/projects\/[0-9a-f]{24}\/(portable-run-working|run-local)\.json$/);
    assert.ok(error.message.includes(error.details.document), error.message); assert.match(error.message, /Reset Run settings/);
    return true;
  };
  await assert.rejects(f.working(next), named);
  await assert.rejects(readRunLocalSettings(f.workspace, next), named);
  // A document the new folder saves itself (its first Run platform) is its own, and Reset never touches it.
  const slot = await saveActiveRunSlot(f.workspace, next, 'headset', (await readActiveRunSlot(f.workspace, next, seed)).revision, seed);
  const own = (await f.documents()).find(name => name.endsWith('active-run-slot.json'))!, ownBytes = await fs.readFile(own);
  const reset = await resetReplacedPortableRunApp(f.workspace, next, RUN_LOCAL_COMPANIONS);
  assert.deepEqual(reset.reset.map(name => path.basename(name)), ['portable-run-working.json', 'run-local.json']); assert.deepEqual(reset.kept, []);
  assert.deepEqual(await fs.readFile(own), ownBytes); assert.deepEqual(await readActiveRunSlot(f.workspace, next, seed), slot);
  assert.deepEqual((await f.working(next)).entries, {}); assert.equal((await readRunLocalSettings(f.workspace, next)).debugOverlayEnabled, false);
  assert.deepEqual(await fs.readFile(f.file), library); assert.equal((await f.read()).lists.browser[0].id, preset.createdId);
  // Nothing of the former folder is left: a second Reset is refused and still leaves the new folder's own document alone.
  const saved = await f.write(next, 'browser', { general: { fullscreen: true } }), savedBytes = await fs.readFile((await f.documents()).find(name => name.endsWith('portable-run-working.json'))!);
  await assert.rejects(resetReplacedPortableRunApp(f.workspace, next, RUN_LOCAL_COMPANIONS), status(409, /nothing to reset/));
  assert.deepEqual(await f.working(next), saved); assert.deepEqual(await fs.readFile(own), ownBytes);
  assert.deepEqual(await fs.readFile((await f.documents()).find(name => name.endsWith('portable-run-working.json'))!), savedBytes);
  // An unreadable document is reported and kept, never removed.
  const local = path.join(path.dirname(own), 'run-local.json'); await fs.writeFile(local, 'not json');
  await assert.rejects(resetReplacedPortableRunApp(f.workspace, next, RUN_LOCAL_COMPANIONS), status(409, /Nothing was reset: .*cannot be read/));
  assert.equal(await fs.readFile(local, 'utf8'), 'not json');
});
test('Reset keeps a working copy with a valid foreign fingerprint but invalid entries', async t => {
  const f = await apps(t), dir = await f.app('First/demo');
  await f.write(await f.scope(), 'browser', BROWSER);
  const [file] = await f.documents(), stored = JSON.parse(await fs.readFile(file, 'utf8'));
  stored.entries.browser.values = { general: { fullscreen: 'yes' } };
  const bytes = JSON.stringify(stored);
  await fs.writeFile(file, bytes);
  await fs.rename(dir, path.join(f.root, 'former-demo')); await f.app('First/demo');

  await assert.rejects(resetReplacedPortableRunApp(f.workspace, await f.scope(), RUN_LOCAL_COMPANIONS), status(409, /Nothing was reset: .*cannot be read/));
  assert.equal(await fs.readFile(file, 'utf8'), bytes);
});
for (const rewrite of [true, false]) {
  test(`Reset after an unlink sharing error: ${rewrite ? 'keeps a document overwritten in place' : 'removes an unchanged foreign document'}`, async t => {
    const f = await apps(t), dir = await f.app('First/demo'), old = await f.scope();
    await f.write(old, 'browser', BROWSER);
    await saveRunLocalSettings(f.workspace, old, true, (await readRunLocalSettings(f.workspace, old)).revision);
    const local = (await f.documents()).find(name => path.basename(name) === 'run-local.json')!;
    const relative = path.relative(f.workspace, local).split(path.sep).join('/');
    const stored = JSON.parse(await fs.readFile(local, 'utf8'));
    const unreadable = JSON.stringify({ ...stored, appFingerprint: undefined, debugOverlayEnabled: 'yes' });
    const before = await fs.stat(local, { bigint: true });
    await fs.rename(dir, path.join(f.root, 'former-demo')); await f.app('First/demo');
    const next = await f.scope();

    let attempts = 0, waits = 0;
    const result = await withPortableFileIo({
      unlink: async file => {
        if (file === local && ++attempts === 1) throw sharing();
        await fs.unlink(file);
      },
      delay: async () => {
        waits++;
        await fs.stat(`${local}.lock`);
        if (rewrite) {
          await fs.writeFile(local, unreadable);
          const after = await fs.stat(local, { bigint: true });
          assert.equal(after.ino, before.ino); assert.equal(after.dev, before.dev);
        }
      },
    }, () => resetReplacedPortableRunApp(f.workspace, next, RUN_LOCAL_COMPANIONS));
    assert.equal(waits, 1);
    assert.deepEqual(await f.leftovers(local), []);
    if (rewrite) {
      assert.deepEqual(result.reset.map(name => path.basename(name)), ['portable-run-working.json']);
      assert.equal(attempts, 1);
      assert.equal(result.kept.length, 1);
      assert.equal(result.kept[0].document, relative);
      assert.match(result.kept[0].reason, /changed/);
      assert.equal(await fs.readFile(local, 'utf8'), unreadable);
    } else {
      assert.deepEqual(result.reset.map(name => path.basename(name)), ['portable-run-working.json', 'run-local.json']);
      assert.equal(attempts, 2);
      assert.deepEqual(result.kept, []);
      await assert.rejects(fs.stat(local), { code: 'ENOENT' });
    }
  });
}
test('a rejected duplicate with a linked manifest blocks the admitted name without becoming an app', async t => {
  const f = await apps(t); await f.app('First/demo');
  const saved = await f.write(await f.scope(), 'browser', BROWSER), target = path.join(f.root, 'target'), duplicate = path.join(f.projects, 'projects/Next/demo');
  await fs.mkdir(target); await fs.mkdir(duplicate, { recursive: true }); await fs.symlink(target, path.join(duplicate, 'app.json'), 'junction');
  const catalog = await f.catalog();
  assert.deepEqual(catalog.projects.map(entry => entry.key), ['workspace:demo']); assert.deepEqual(catalog.rejectedCandidates, [{ origin: 'workspace', folder: 'demo' }]);
  assert.equal(catalog.problems.length, 1); assert.match(catalog.problems[0], /^workspace:demo@Next: .*symbolic link or junction/);
  await assert.rejects(f.scope(), status(409, /More than one/));
  await fs.unlink(path.join(duplicate, 'app.json')); await fs.rm(duplicate, { recursive: true });
  assert.deepEqual((await f.catalog()).rejectedCandidates, []); assert.deepEqual(await f.working(await f.scope()), saved);
});

// ---- Revision-bound copy of a saved preset ----
async function copies(t: TestContext) {
  const f = await apps(t); await f.app('First/demo'); await f.app('First/second');
  const values = { ...BROWSER, render: { renderScale: 1 }, plugins: [BLOCK] }, library = await f.add('browser', 'A', values, tracker()), presetId = library.createdId!;
  const demo = await f.scope(), copy = (source: any = {}, revision?: string, platform: any = 'browser', app = demo) => f.working(app).then(current =>
    copyPortableRunPresetToWorkingCopy(f.workspace, app, platform, { presetId, libraryRevision: library.revision, ...source }, revision ?? current.revision));
  return { ...f, values, library, presetId, demo, copy };
}
test('applying a preset copies its stored values, also blocks whose owner is gone, without admitting them', async t => {
  const f = await copies(t), library = await fs.readFile(f.file), saved = await f.copy();
  assert.deepEqual(saved.entries, { browser: { values: f.values, previousPresetId: f.presetId } }); assert.deepEqual(await f.working(f.demo), saved);
  assert.deepEqual(await fs.readFile(f.file), library); assert.equal((await f.read()).revision, f.library.revision);
  assert.deepEqual(admitPortablePluginBlocks('browser', saved.entries.browser!.values.plugins!, portablePluginRegistry([])),
    { admitted: [], unavailable: [{ owner: BLOCK.owner, schema: BLOCK.schema, schemaVersion: BLOCK.schemaVersion, reason: 'owner-unavailable' }] });
  await assert.rejects(f.write(await f.scope('workspace:second'), 'browser', f.values, { previousPresetId: f.presetId }), status(400, /owner-unavailable/), 'equal values from a caller are not trusted');
  await f.edit('browser', f.library.revision, { action: 'delete', id: f.presetId });
  assert.deepEqual(await f.working(f.demo), saved, 'the values and the hint outlive the preset');
  const edited = await f.write(f.demo, 'browser', { plugins: [BLOCK] });
  assert.deepEqual((await f.read()).lists.browser, []); assert.deepEqual(edited.entries.browser, { values: { plugins: [BLOCK] } });
});
test('a stale, missing, misplaced or corrupt source leaves the destination unchanged', async t => {
  const f = await copies(t), before = await f.write(f.demo, 'browser', {}), file = (await f.documents())[0], bytes = await fs.readFile(file);
  const refused = async (attempt: Promise<unknown>, code: number) => { await assert.rejects(attempt, status(code)); assert.deepEqual(await fs.readFile(file), bytes); assert.deepEqual([...await f.leftovers(), ...await f.leftovers(file)], []); };
  await refused(f.copy({ presetId: id(1) }), 404); await refused(f.copy({}, undefined, 'desktop'), 404);
  await refused(f.copy({ presetId: 'custom' }), 400); await refused(f.copy({ values: {} }), 400); await refused(f.copy({}, undefined, 'visor'), 400);
  await refused(f.copy({ libraryRevision: before.revision }), 409); await refused(f.copy({}, f.library.revision), 409);
  await f.edit('browser', f.library.revision, { action: 'rename', id: f.presetId, name: 'B' }); await refused(f.copy(), 409);
  const { revision } = await f.read(); await fs.writeFile(f.file, '{'); await refused(f.copy({ libraryRevision: revision }), 409);
});
test('a busy library or destination refuses the copy and frees what it took', async t => {
  const f = await copies(t), before = await f.write(f.demo, 'browser', {}), file = (await f.documents())[0];
  for (const [busy, other, name] of [[f.file, file, /portable-presets\.json\.lock/], [file, f.file, /portable-run-working\.json\.lock/]] as const) {
    await fs.writeFile(`${busy}.lock`, 'held');
    await assert.rejects(f.copy(), status(409, name));
    assert.equal(existsSync(`${other}.lock`), false); assert.equal(await fs.readFile(`${busy}.lock`, 'utf8'), 'held'); await fs.unlink(`${busy}.lock`);
  }
  assert.deepEqual(await f.working(f.demo), before);
});
test('a copy holds both locks and rechecks its source before each rename attempt', async t => {
  const f = await copies(t); await f.write(f.demo, 'browser', {});
  const file = (await f.documents())[0], bytes = await fs.readFile(file), held: boolean[] = [];
  let renames = 0;
  const locks = () => held.push(existsSync(`${f.file}.lock`), existsSync(`${file}.lock`));
  await assert.rejects(withPortableFileIo({ platform: 'win32', rename: async () => { renames++; locks(); throw sharing(); }, delay: async () => { locks(); await fs.appendFile(f.file, '\n'); } }, () => f.copy()), status(409, /preset library changed/));
  assert.equal(renames, 1); assert.deepEqual(held, [true, true, true, true]);
  assert.deepEqual(await fs.readFile(file), bytes); assert.deepEqual([...await f.leftovers(), ...await f.leftovers(file)], []);
});
