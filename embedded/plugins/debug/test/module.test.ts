import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire, register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { after } from 'node:test';
import { panelFixture } from './panel-fixture.mjs';
// @ts-ignore browser modules without type declarations
import * as presets from '../browser/presets.mjs';
// @ts-ignore
import { createPresetStore } from '../preset-store.mjs';
// @ts-ignore
import { createDebugClient, encodeControl, decodeDebug, decodeImage, MSG_DEBUG, MSG_DEBUG_CONTROL } from '../browser/client.mjs';
// @ts-ignore
import { createCards, CORE_TOPICS, defaultReason, formatValue } from '../browser/cards.mjs';
// @ts-ignore
import { libraryGroups } from '../browser/board.mjs';
import { FakeDocument } from './fake-dom.mjs';

if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const httpWorkspace = await temporaryDirectory(undefined, { prefix: 'debug-charts' });
const httpPanel = await panelFixture(httpWorkspace);
after(async () => { await httpPanel.close(); });
register(new URL('./http-loader.mjs', import.meta.url));
let charts;
try { charts = await import(httpPanel.base + '/charts/index.js'); }
catch (error) { await httpPanel.close(); throw error; }

// ---- presets

test('built-in presets, validation and reset keep user presets', () => {
  const doc = presets.defaultPresets();
  assert.deepEqual(doc.presets.map((p: any) => p.id), ['performance', 'cameras', 'everything']);
  assert.equal(doc.defaultPreset, 'performance');
  assert.throws(() => presets.validatePresets({ ...doc, version: presets.PRESETS_VERSION + 1 }), /version/);
  assert.throws(() => presets.validatePresets({ ...doc, defaultPreset: 'missing' }), /default/);
  assert.throws(() => presets.validatePresets({ ...doc, presets: [{ id: 'a', name: 'A', cards: ['core.frame', 'core.frame'] }], defaultPreset: 'a' }), /distinct/);
  assert.throws(() => presets.validatePresets({ ...doc, presets: [{ id: 'a', name: 'A', cards: ['other.x'] }], defaultPreset: 'a' }), /topic/);
  let edited = presets.setCards(doc, 'performance', ['core.cameras']);
  edited = presets.renamePreset(edited, 'cameras', 'Mine');
  const added = presets.addPreset(edited, 'l-user', 'Mine', ['core.frame']), same = { performance: 'performance', cameras: 'cameras', everything: 'everything' };
  assert.equal(added.id, 'l-user');
  const { document: reset, templates } = presets.resetPresets(presets.setDefaultPreset(added.document, added.id), same, () => assert.fail('nothing is missing'));
  assert.deepEqual(templates, same);
  assert.deepEqual(reset.presets.slice(0, 3), presets.defaultPresets().presets, 'built-ins return to their cards and names in place');
  assert.deepEqual(reset.presets.at(-1), { id: 'l-user', name: 'Mine 2', cards: ['core.frame'], overlay: presets.DEFAULT_OVERLAY }, 'user presets remain in place');
  assert.equal(reset.defaultPreset, 'l-user');
});

test('built-in Performance and System presets are the shipped defaults; edited presets keep theirs', async t => {
  const builtins = Object.fromEntries(presets.defaultPresets().presets.map((p: any) => [p.id, p.cards]));
  assert.deepEqual(builtins.performance, ['core.frame', 'core.renderer', 'core.session', 'core.machine']);
  assert.deepEqual(builtins.everything, [{ id: 'core.system', topic: 'core.system', width: 'fill' }]);
  assert.deepEqual(builtins.cameras, ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }]);
  assert.deepEqual(presets.defaultPresets().overlay, { position: 'bottom', opacity: 0.35, size: 'medium' });
  for (const topic of ['core.machine', 'core.renderer', 'core.system']) assert.ok(CORE_TOPICS[topic], `${topic} is in the library before an app runs`);
  // A presets file saved before this change (Performance edited to frame and session) reads back unchanged.
  const dir = await temporaryDirectory(t, { prefix: 'debug-presets-edited' });
  const before = { version: 1, defaultPreset: 'performance', presets: [
    { id: 'performance', name: 'Performance', cards: ['core.session', 'core.frame'] },
    { id: 'everything', name: 'Everything', cards: ['core.frame', 'core.session', 'core.cameras'] },
  ] };
  await fs.writeFile(path.join(dir, 'presets.json'), JSON.stringify(before));
  const store = createPresetStore(dir);
  const read = await store.read();
  assert.deepEqual(read.document.presets.map((p: any) => [p.id, p.cards]), before.presets.map(p => [p.id, p.cards]));
  // Reset to defaults applies the new built-ins.
  const reset = await store.reset(read.revision);
  assert.deepEqual(reset.document.presets.find((p: any) => p.id === 'performance').cards, builtins.performance);
});

test('presets menu edits: add, rename, duplicate, delete', () => {
  let doc = presets.defaultPresets();
  const dup = presets.duplicatePreset(doc, 'cameras', 'cameras-copy');
  assert.deepEqual(dup.document.presets.at(-1), { id: 'cameras-copy', name: 'Cameras copy', cards: ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }], overlay: presets.DEFAULT_OVERLAY });
  doc = presets.renamePreset(dup.document, 'cameras-copy', '  Lab  ');
  assert.equal(doc.presets.at(-1).name, 'Lab');
  assert.throws(() => presets.renamePreset(doc, 'cameras-copy', ''), /name/);
  doc = presets.setDefaultPreset(doc, 'cameras-copy');
  doc = presets.deletePreset(doc, 'cameras-copy');
  assert.equal(doc.defaultPreset, 'performance', 'deleting the default falls back to the first preset');
  // The last preset can go too: no saved preset is a valid document, and apps then use the custom values.
  const one = presets.validatePresets({ version: 1, defaultPreset: 'a', presets: [{ id: 'a', name: 'A', cards: ['core.frame'] }] });
  const none = presets.deletePreset(presets.forkCustom(one, 'a'), 'a');
  assert.deepEqual(none.presets, []); assert.equal(none.defaultPreset, null);
  assert.deepEqual(presets.validatePresets(JSON.parse(JSON.stringify(none))), none, 'an empty list stores and reads back');
  const custom = presets.resolveAppPreset(none, '');
  assert.equal(custom.id, presets.CUSTOM); assert.deepEqual(custom.preset.cards, ['core.frame'], 'the deleted preset values stay as Custom');
  assert.equal(presets.resolveAppPreset(none, 'a').fallback, true);
  assert.deepEqual(presets.resolveAppPreset(presets.validatePresets({ version: 1, presets: [] }), '').preset.cards, []);
  const saved = presets.savePresetFrom(presets.validatePresets({ version: 1, presets: [] }), presets.CUSTOM, { newId: 'again', name: 'Again' });
  assert.equal(saved.document.defaultPreset, saved.id, 'Save preset from an empty list works');
});

test('preset ordering preserves the explicit default and every effective preset and widget instance', () => {
  const before = presets.setWidth(presets.defaultPresets(), 'cameras', 'core.cameras', 'fill');
  const moved = presets.reorderPreset(before, 'cameras', 0);
  assert.equal(moved.defaultPreset, 'performance');
  assert.deepEqual(moved.presets.map((preset: any) => preset.id), ['cameras', 'performance', 'everything']);
  assert.deepEqual(moved.presets[0].cards, before.presets[1].cards);
  for (const id of ['', 'performance', 'cameras', 'deleted-preset', presets.NONE]) {
    assert.deepEqual(presets.resolveAppPreset(moved, id), presets.resolveAppPreset(before, id));
  }
  assert.deepEqual(presets.validatePresets(moved), moved);
  assert.deepEqual(presets.compositionPresets(moved), presets.compositionPresets(before), 'combined layouts still yield the same widgets in the same order');
  assert.deepEqual(presets.setDefaultPreset(moved, 'everything').presets, moved.presets, 'setting a default does not reorder');
  for (const index of [-1, 99, 1.5]) assert.throws(() => presets.reorderPreset(before, 'cameras', index), /position/);
});

test('legacy debug order and fallback are unchanged on read, then saved independently in the workspace', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'debug-legacy-order' });
  const file = path.join(dir, 'presets.json');
  const before = { ...presets.defaultPresets(), version: 2, defaultPreset: 'cameras',
    allocator: { epoch: 'c'.repeat(32), next: 1 }, templates: { performance: 'performance', cameras: 'cameras', everything: 'everything' } };
  const raw = JSON.stringify(before);
  await fs.writeFile(file, raw);
  const store = createPresetStore(dir), read = await store.read();
  assert.deepEqual(read.document.presets.map((preset: any) => preset.id), ['cameras', 'performance', 'everything']);
  assert.equal(read.document.defaultPreset, 'cameras');
  assert.equal(await fs.readFile(file, 'utf8'), raw, 'a read does not rewrite a workspace file');
  const moved = await store.write(presets.reorderPreset(read.document, 'everything', 0), read.revision);
  const custom = await store.create({ action: 'add', name: 'Lab', revision: moved.revision });
  const reopened = await createPresetStore(dir).read();
  assert.equal(reopened.document.version, presets.PRESETS_VERSION);
  assert.deepEqual(reopened.document.presets.map((preset: any) => preset.id), ['everything', 'cameras', 'performance', custom.createdId]);
  assert.deepEqual(presets.resolveAppPreset(reopened.document, ''), presets.resolveAppPreset(read.document, ''));
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).defaultPreset, 'cameras');
});

test('board ordering: add at the end, remove, drag onto another card takes its position', () => {
  let cards = presets.addCard(['core.frame'], 'core.session');
  assert.deepEqual(cards, ['core.frame', 'core.session']);
  assert.deepEqual(presets.addCard(cards, 'core.frame'), cards, 'no duplicate');
  cards = presets.addCard(cards, 'core.cameras');
  assert.deepEqual(presets.moveCard(cards, 'core.cameras', 'core.frame'), ['core.cameras', 'core.frame', 'core.session']);
  assert.deepEqual(presets.moveCard(cards, 'core.frame', 'core.cameras'), ['core.session', 'core.cameras', 'core.frame']);
  assert.deepEqual(presets.removeCard(cards, 'core.session'), ['core.frame', 'core.cameras']);
  assert.deepEqual(presets.moveCard(cards, 'core.frame', 'core.cameras', 'before'), ['core.session', 'core.frame', 'core.cameras']);
  assert.deepEqual(presets.moveCard(cards, 'core.frame', 'core.cameras', 'after'), ['core.session', 'core.cameras', 'core.frame']);
  assert.deepEqual(presets.moveCard(cards, 'core.cameras', 'core.frame', 'after'), ['core.frame', 'core.cameras', 'core.session']);
  assert.deepEqual(presets.moveCard(cards, 'core.cameras', 'core.frame', 'before'), ['core.cameras', 'core.frame', 'core.session']);
  assert.deepEqual(presets.moveCard(cards, 'core.frame', 'core.session', 'before'), cards, 'insertion at the current slot is a no-op');
});

test('per-app preset resolution: own, None, default and the deleted-preset fallback', () => {
  const doc = presets.defaultPresets();
  assert.equal(presets.resolveAppPreset(doc, 'cameras').preset.id, 'cameras');
  assert.deepEqual(presets.resolveAppPreset(doc, 'none'), { id: 'none', preset: null, fallback: false });
  assert.equal(presets.resolveAppPreset(doc, '').id, 'performance');
  assert.equal(presets.resolveAppPreset(doc, undefined).fallback, false);
  const gone = presets.resolveAppPreset(doc, 'deleted');
  assert.equal(gone.id, 'performance'); assert.equal(gone.fallback, true);
});

test('old presets gain overlay defaults; overlay edits and duplicates survive validation', () => {
  const old = { version: 1, defaultPreset: 'old', presets: [{ id: 'old', name: 'Old', cards: ['core.frame'] }] };
  const doc = presets.validatePresets(old);
  assert.deepEqual(doc.presets[0].overlay, { position: 'top', opacity: .7, size: 'medium' });
  const options = { position: 'right', opacity: .25, size: 'large' };
  const edited = presets.setOverlay(doc, 'old', options);
  const duplicated = presets.duplicatePreset(edited, 'old', 'old-copy');
  assert.deepEqual(duplicated.document.overlay, options);
  for (const preset of duplicated.document.presets) assert.deepEqual(presets.resolveAppPreset(duplicated.document, preset.id).preset.overlay, options, 'all presets use shared defaults');
  assert.deepEqual(presets.validatePresets(edited), edited);
  for (const overlay of [{ ...options, position: 'float' }, { ...options, opacity: 2 }, { ...options, size: 'huge' }])
    assert.throws(() => presets.setOverlay(doc, 'old', overlay), /overlay/);
});

// Source: the request for one Bar position (Top or Bottom) on the Debug page for every app's debug overlay toolbar.
test('the shared Bar position is Top or Bottom, reaches every app\'s preset and is left out of documents saved before it', () => {
  const saved = presets.defaultPresets();
  assert.equal(presets.validatePresets(saved).overlay.toolbar, undefined, 'a document saved before the choice keeps no value, which reads as Top');
  const bottom = presets.setOverlay(saved, presets.CUSTOM, { ...presets.overlayDefaults(saved), toolbar: 'bottom' });
  assert.deepEqual(bottom.overlay, { position: 'bottom', opacity: 0.35, size: 'medium', toolbar: 'bottom' });
  for (const choice of ['performance', 'cameras', 'everything', undefined]) assert.equal(presets.resolveAppPreset(bottom, choice).preset.overlay.toolbar, 'bottom', `an app choosing ${choice ?? 'nothing'}`);
  assert.equal(presets.setOverlay(bottom, presets.CUSTOM, { ...bottom.overlay, toolbar: 'top' }).overlay.toolbar, 'top');
  for (const toolbar of ['left', 'center', '', null]) assert.throws(() => presets.setOverlay(saved, presets.CUSTOM, { ...saved.overlay, toolbar }), /overlay/, `refuses ${JSON.stringify(toolbar)}`);
  assert.throws(() => presets.validatePresets({ ...saved, presets: [{ ...saved.presets[0], overlay: { ...saved.presets[0].overlay, toolbar: 'side' } }] }), /overlay/, 'a preset\'s own overlay options are checked the same way');
});

// ---- store

test('preset store: defaults, atomic writes, conflicts, corrupt files and interrupted saves', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'debug-presets' });
  const store = createPresetStore(dir);
  const first = await store.read();
  assert.equal(first.revision, 'missing');
  assert.deepEqual(first.document, presets.defaultPresets());
  await assert.rejects(fs.stat(path.join(dir, 'presets.json')), /ENOENT/, 'reading never creates the file');
  assert.equal(first.stored, false);
  const edited = presets.setCards(first.document, 'performance', ['core.session', 'core.frame']);
  const saved = await store.write(edited, first.revision), ids = saved.ids;
  assert.deepEqual(saved.document, presets.renumberPresets(edited, ids), 'the shown built-in presets became stored ones with ids of their own'); assert.equal(saved.stored, true);
  for (const id of Object.values(ids)) assert.match(id as string, ISSUED);
  await assert.rejects(store.write(first.document, first.revision), (e: any) => e.status === 409);
  await assert.rejects(store.write({ version: 1 }, saved.revision), /Invalid debug presets/);

  // An interrupted save (the rename never happens) leaves the previous file readable and no staged file or lock.
  const failing = createPresetStore(dir, { open: fs.open, rename: async () => { throw new Error('power loss'); } });
  await assert.rejects(failing.write(presets.setCards(saved.document, ids.performance, []), saved.revision), /power loss/);
  assert.deepEqual((await store.read()).document, saved.document);
  assert.deepEqual(await fs.readdir(dir), ['presets.json']);

  // A corrupt file reads as the defaults with a problem; the next save keeps a copy and replaces it.
  await fs.writeFile(path.join(dir, 'presets.json'), '{ not json');
  const corrupt = await store.read();
  assert.match(corrupt.problem, /could not be read/); assert.equal(corrupt.stored, false);
  assert.deepEqual(corrupt.document, presets.defaultPresets());
  const repaired = await store.reset(corrupt.revision);
  assert.equal(repaired.problem, undefined);
  assert.equal(await fs.readFile(path.join(dir, 'presets.corrupt.json'), 'utf8'), '{ not json');
  for (const preset of repaired.document.presets) { assert.match(preset.id, ISSUED); assert.ok(!Object.values(ids).includes(preset.id), 'recovery brings no earlier id back'); }

  // Reset restores the built-ins in place and keeps user presets.
  const lab = await store.create({ revision: repaired.revision, action: 'add', name: 'Lab' }), system = repaired.document.presets[2].id;
  const withUser = await store.write(presets.setCards(lab.document, system, []), lab.revision);
  const reset = await store.reset(withUser.revision);
  assert.deepEqual(reset.document.presets.find((p: any) => p.id === system).cards, [{ id: 'core.system', topic: 'core.system', width: 'fill' }]);
  assert.ok(reset.document.presets.some((p: any) => p.id === lab.createdId));
});

const ISSUED = /^l-[0-9a-f]{32}-[0-9a-z]{12}$/;
test('a deleted preset\'s id is never used again: not by name, not by Reset, not by a document sent back', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'debug-identity' }), file = path.join(dir, 'presets.json'), store = createPresetStore(dir);
  const old = { version: 1, defaultPreset: 'performance', presets: [...presets.defaultPresets().presets, { id: 'lab', name: 'Lab', cards: ['core.frame'] }] };
  await fs.writeFile(file, JSON.stringify(old));
  let state = await store.read(); assert.equal(state.stored, true); assert.equal(await fs.readFile(file, 'utf8'), JSON.stringify(old), 'reading converts nothing');
  assert.deepEqual((await store.initialize(state.revision)).document, state.document, 'a stored library is left as it is');
  // The first explicit change keeps the ids that exist and gives the library its counter.
  state = await store.write(presets.renamePreset(state.document, 'lab', 'Bench'), state.revision);
  assert.deepEqual(state.document.presets.map((p: any) => p.id), ['performance', 'cameras', 'everything', 'lab']);
  const raw = async () => JSON.parse(await fs.readFile(file, 'utf8')); let { allocator } = await raw(); assert.match(allocator.epoch, /^[0-9a-f]{32}$/); assert.equal(allocator.next, 1);
  assert.equal('allocator' in state.document || 'templates' in state.document, false, 'a page never sees or sends the counter');
  // Delete a user preset and a built-in, then try every way back.
  const before = state.document; state = await store.write(presets.deletePreset(presets.deletePreset(before, 'lab'), 'cameras'), state.revision);
  for (const document of [before, { ...state.document, presets: [...state.document.presets, { id: 'lab', name: 'Bench', cards: [] }] }, { ...state.document, presets: [...state.document.presets, { id: `l-${allocator.epoch}-000000000009`, name: 'Forged', cards: [] }] }])
    await assert.rejects(store.write(document, state.revision), (error: any) => error.status === 409 && /not in the library/.test(error.message));
  await assert.rejects(store.write({ ...state.document, allocator: { ...allocator, next: 1 } }, state.revision), /unknown field/);
  const bench = await store.create({ revision: state.revision, action: 'add', name: 'Bench' }); assert.match(bench.createdId, ISSUED);
  const restored = await store.reset(bench.revision), cameras = restored.document.presets.find((p: any) => p.name === 'Cameras'); assert.match(cameras.id, ISSUED); assert.notEqual(cameras.id, bench.createdId);
  assert.deepEqual(restored.document.presets.filter((p: any) => BUILTIN.includes(p.name)).map((p: any) => p.id).slice(0, 2), ['performance', 'everything'], 'the built-ins that were still there keep their ids');
  // Deleting never turns the counter back, and a restored built-in is restored in place from then on.
  let next = await store.write(presets.deletePreset(restored.document, cameras.id), restored.revision); next = await store.reset(next.revision); const again = next.document.presets.find((p: any) => p.name === 'Cameras').id;
  assert.notEqual(again, cameras.id); assert.equal((await store.reset(next.revision)).document.presets.find((p: any) => p.name === 'Cameras').id, again);
  assert.equal((await raw()).allocator.epoch, allocator.epoch); assert.equal((await raw()).allocator.next, 4);
  // Copies and Save As get new ids too; a missing source refuses, and a refused or stale change issues nothing.
  state = await store.read(); const copy = await store.create({ revision: state.revision, action: 'duplicate', source: 'performance', name: 'Performance 2' });
  assert.deepEqual(copy.document.presets.at(-1).cards, copy.document.presets[0].cards);
  await assert.rejects(store.create({ revision: copy.revision, action: 'duplicate', source: 'lab', name: 'X' }), (e: any) => e.status === 409); await assert.rejects(store.create({ revision: state.revision, action: 'add', name: 'X' }), (e: any) => e.status === 409);
  for (const bad of [{ action: 'other', name: 'X' }, { action: 'add' }, { action: 'save', name: 'X' }]) await assert.rejects(store.create({ revision: copy.revision, ...bad }), (e: any) => e.status === 400);
  assert.equal((await raw()).allocator.next, 5);
  const forked = await store.write(presets.setCards(presets.forkCustom(copy.document, 'performance'), presets.CUSTOM, ['core.session']), copy.revision), saved = await store.create({ revision: forked.revision, action: 'save', source: presets.CUSTOM, name: 'Mine' });
  assert.deepEqual(saved.document.presets.at(-1).cards, ['core.session']); assert.deepEqual((await createPresetStore(dir).read()).document, saved.document, 'another panel reads the same');
  // Full or exhausted: refused with a reason, nothing dropped.
  const full = { ...await raw() }; full.presets = [...full.presets.filter((p: any) => p.name !== 'Cameras')]; full.templates = { performance: 'performance', everything: 'everything' };
  while (full.presets.length < 64) full.presets.push({ id: `user-${full.presets.length}`, name: `U${full.presets.length}`, cards: [] });
  await fs.writeFile(file, JSON.stringify(full)); state = await store.read(); await assert.rejects(store.reset(state.revision), (e: any) => e.status === 409 && /Delete 1/.test(e.message)); assert.deepEqual(await store.read(), state);
  full.presets.pop(); full.allocator.next = Number.MAX_SAFE_INTEGER; await fs.writeFile(file, JSON.stringify(full)); state = await store.read(); await assert.rejects(store.create({ revision: state.revision, action: 'add', name: 'Last' }), /No more/);
  // A counter behind its own presets would issue an id twice: that file is damaged, not usable.
  full.presets.push({ id: `l-${full.allocator.epoch}-00000000000z`, name: 'Ahead', cards: [] }); full.allocator.next = 3; await fs.writeFile(file, JSON.stringify(full)); assert.match((await store.read()).problem, /counter/);
});
const BUILTIN = ['Performance', 'Cameras', 'System'];
test('two panels on one library take turns, and a writer that died is named instead of overwritten', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'debug-writers' }), one = createPresetStore(dir), two = createPresetStore(dir), start = await one.initialize('missing');
  const results = await Promise.allSettled([one, two, one, two].map((store, index) => store.create({ revision: start.revision, action: 'add', name: `P${index}` })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1); for (const result of results) if (result.status === 'rejected') assert.equal(result.reason.status, 409);
  await fs.writeFile(path.join(dir, 'presets.json.lock'), 'dead'); const state = await two.read();
  await assert.rejects(two.create({ revision: state.revision, action: 'add', name: 'Late' }), (e: any) => e.status === 409 && /remove presets\.json\.lock/.test(e.message)); assert.equal((await two.read()).revision, state.revision);
  assert.equal(await fs.readFile(path.join(dir, 'presets.json.lock'), 'utf8'), 'dead');
});

// ---- topic client

class FakeSocket {
  static last: FakeSocket | null = null;
  binaryType = ''; readyState = 0; sent: ArrayBuffer[] = [];
  onopen: (() => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null;
  url: string;
  constructor(url: string) { this.url = url; FakeSocket.last = this; }
  send(data: ArrayBuffer) { this.sent.push(data); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(data: ArrayBuffer) { this.onmessage?.({ data }); }
}
function hostMessage(op: object, type = MSG_DEBUG) {
  const json = new TextEncoder().encode(JSON.stringify(op)), out = new Uint8Array(16 + json.length);
  out[0] = type; out[1] = 2; out.set(json, 16);
  return out.buffer;
}
const controls = (socket: FakeSocket) => socket.sent.map(b => JSON.parse(new TextDecoder().decode(new Uint8Array(b, 16))));
function image(stream: number, w: number, h: number, label = 'IR', rgb = false) {
  const l = new TextEncoder().encode(label), out = new Uint8Array(16 + 12 + l.length + 20 + w * h * (rgb ? 3 : 1)), v = new DataView(out.buffer);
  out[0] = 10 + stream; out[1] = 2; out[16] = stream; out[17] = rgb ? 2 : 1; out[18] = 1; out[19] = l.length;
  v.setUint16(20, w, true); v.setUint16(22, h, true); v.setUint16(24, w * 2, true); v.setUint16(26, h * 2, true);
  out.set(l, 28); v.setFloat32(28 + l.length, 4, true); v.setFloat32(28 + l.length + 16, 0.9, true);
  return out.buffer;
}

test('debug control and host messages encode and decode per the wire contract', () => {
  const buffer = encodeControl({ op: 'watch', topics: ['core.frame'] });
  assert.equal(new DataView(buffer).getUint8(0), MSG_DEBUG_CONTROL);
  assert.equal(new DataView(buffer).getUint8(1), 2);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 16))), { op: 'watch', topics: ['core.frame'] });
  assert.equal(decodeDebug(hostMessage({ op: 'declare', topic: 'core.x', title: 'X', group: 'G', kind: 'gauge', fields: [] })), null, 'unknown kind');
  assert.equal(decodeDebug(hostMessage({ op: 'data', topic: 'other.x', values: {} })), null, 'outside namespaces');
  assert.equal(decodeDebug(hostMessage({ op: 'data', topic: 'core.x', values: { a: 'x'.repeat(20000) } })), null, 'oversized');
  assert.deepEqual(decodeDebug(hostMessage({ op: 'watched', topics: ['core.frame', 3] })), { op: 'watched', topics: ['core.frame'] });
  const decoded = decodeImage(image(2, 2, 2));
  assert.equal(decoded.stream, 2); assert.equal(decoded.label, 'IR'); assert.equal(decoded.boxes.length, 1); assert.equal(decoded.fullWidth, 4);
});

test('the client watches exactly the subscribed topics and ignores undeclared or malformed data once', () => {
  const warnings: string[] = [];
  const client = createDebugClient({ WebSocket: FakeSocket, warn: (m: string) => warnings.push(m) });
  const seen: any[] = [];
  const stop = client.subscribe('core.frame', (e: any) => seen.push(e));
  client.connect('ws://127.0.0.1:1/?token=t');
  const socket = FakeSocket.last!;
  socket.open();
  assert.deepEqual(controls(socket), [{ op: 'watch', topics: ['core.frame'] }]);
  socket.receive(hostMessage({ op: 'data', topic: 'core.frame', t: 1, values: { fps: 60 } }));
  socket.receive(hostMessage({ op: 'data', topic: 'core.frame', t: 1, values: { fps: 60 } }));
  assert.equal(warnings.length, 1, 'undeclared topic logged once');
  socket.receive(hostMessage({ op: 'declare', ...CORE_TOPICS['core.frame'] }));
  socket.receive(hostMessage({ op: 'data', topic: 'core.frame', t: 2, values: { fps: 59 } }));
  assert.equal(seen.at(-1).values.fps, 59);
  socket.receive(new Uint8Array([MSG_DEBUG, 2, ...new Array(14).fill(0), 123, 34]).buffer);
  socket.receive(new Uint8Array([MSG_DEBUG, 2, ...new Array(14).fill(0), 123, 34]).buffer);
  assert.equal(warnings.length, 2, 'malformed logged once');
  const cams: any[] = [];
  socket.receive(image(0, 2, 2));
  assert.equal(cams.length, 0);
  const stopCams = client.subscribe('core.cameras', (e: any) => cams.push(e));
  assert.deepEqual(controls(socket).at(-1), { op: 'watch', topics: ['core.cameras', 'core.frame'] });
  socket.receive(image(0, 2, 2));
  assert.equal(cams.at(-1).image.label, 'IR');
  stopCams(); stop();
  assert.deepEqual(controls(socket).at(-1), { op: 'watch', topics: [] }, 'nothing watched once nobody subscribes');
  client.connect(null);
  assert.equal(client.connected, false);
  client.close();
});

// ---- cards

const doc = () => { const d = new FakeDocument(); const el = d.createElement('div'); d.body.appendChild(el); return el; };
function fakeClient() {
  const subs = new Map<string, Set<(e: any) => void>>();
  return {
    connected: true, subs,
    subscribe(topic: string, fn: (e: any) => void) { if (!subs.has(topic)) subs.set(topic, new Set()); subs.get(topic)!.add(fn); fn({ topic, declaration: null, values: null }); return () => subs.get(topic)!.delete(fn); },
    emit(topic: string, event: object) { for (const fn of subs.get(topic) ?? []) fn({ topic, declaration: null, values: null, ...event }); },
  };
}

// Session build-version request: identify the running build below Uptime, with the normal unknown and hidden states.
test('Session shows the build version below Uptime and honors the item visibility', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc(), topic = 'core.session';
  const view = lib.mountCards(root, [topic], { client });
  try {
    const [card] = view.cards;
    const facts = () => card.element.byClass('app-debug-record')[0].children.map((cell: { textContent: string }) => cell.textContent);
    assert.deepEqual(lib.widgetItems(topic).slice(0, 3).map((item: { label: string }) => item.label), ['Uptime', 'Build version', 'Clients']);
    const declaration = CORE_TOPICS[topic];
    client.emit(topic, { declaration, values: { uptime: 125, clients: 2, appVersion: '0.1.7' } });
    assert.deepEqual(facts().slice(0, 6), ['Uptime', '2m 05s', 'Build version', '0.1.7', 'Clients', '2']);
    card.setHide(['appVersion']);
    assert.deepEqual(facts().slice(0, 4), ['Uptime', '2m 05s', 'Clients', '2']);
    assert.ok(!facts().includes('Build version'));
    card.setHide([]);
    client.emit(topic, { declaration, values: { uptime: 125, clients: 2, appVersion: null } });
    assert.deepEqual(facts().slice(0, 6), ['Uptime', '2m 05s', 'Build version', '--', 'Clients', '2']);
  } finally { view.dispose(); }
});

test('widget headers show titles without source subtitles and retain grouping metadata', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  const topics = Object.keys(CORE_TOPICS);
  const view = lib.mountCards(root, topics, { client });
  for (const topic of topics) {
    client.emit(topic, { declaration: CORE_TOPICS[topic] });
    const card = root.children.find((c: any) => c.dataset.topic === topic);
    const header = card.children[0];
    assert.equal(header.textContent, CORE_TOPICS[topic].title);
    assert.equal(header.children.some((c: any) => c.className === 'app-debug-card-group'), false);
    assert.ok(CORE_TOPICS[topic].group, 'source metadata remains available to the library');
  }
  client.emit('core.frame', { declaration: { ...CORE_TOPICS['core.frame'], group: 'Changed source' } });
  assert.equal(root.children[0].children[0].textContent, 'FPS', 'live declarations cannot restore subtitles');
  view.dispose();
});

test('cards render recorded topic messages: frame, generic metrics, record and images', () => {
  const lib = createCards(charts);
  assert.equal(lib.cardFor('core.frame', 'metrics'), lib.SPECIALISED['core.frame']);
  assert.equal(lib.cardFor('app.custom', 'metrics'), lib.KINDS.metrics);
  assert.equal(lib.cardFor('app.custom', 'gauge'), null);
  const client = fakeClient(), root = doc();
  const view = lib.mountCards(root, ['core.frame', 'app.temps', 'core.session', 'core.cameras'], { client });
  const card = (topic: string) => root.children.find((c: any) => c.dataset.topic === topic);
  const frame = CORE_TOPICS['core.frame'];
  client.emit('core.frame', { declaration: frame, values: { fps: 59.6, frameMs: 16.8, avgFps: 58.2, low1: 41, low01: 20, renderMs: 3.2, latencyMs: null } });
  const frameText = card('core.frame').textContent;
  assert.match(frameText, /59\.6/); assert.match(frameText, /1% low/); assert.match(frameText, /41\.0 fps/); assert.match(frameText, /16\.8 ms/); assert.match(frameText, /Frame time/); assert.match(frameText, /Render time/); assert.match(frameText, /3\.2 ms/);
  assert.doesNotMatch(frameText, /0\.1% low/); assert.doesNotMatch(frameText, /ms per frame/);
  const tones = card('core.frame').all().filter((e: any) => /app-debug-(good|warn|bad)/.test(e.className)).map((e: any) => e.className.split(' ').at(-1));
  assert.deepEqual(tones, ['app-debug-good', 'app-debug-good', 'app-debug-warn', 'app-debug-good', 'app-debug-good'], 'render fps, average, 1% low, frame time and render time retain their declared threshold colors');
  client.emit('core.frame', { declaration: frame, values: { fps: 60, frameMs: 16, avgFps: 60, low1: 60, low01: 60 } });
  const headline = card('core.frame').byClass('app-debug-headline-stat');
  assert.deepEqual(headline.map((p: any) => p.children.map((c: any) => c.textContent)), [['Render, fps', '60.0'], ['Tracking, fps', formatValue(null)]]);
  assert.equal(formatValue(60, 'fps'), '60.0 fps');
  const temps = { op: 'declare', topic: 'app.temps', title: 'Temps', group: 'App', kind: 'metrics', fields: [{ key: 'gpu', label: 'GPU', unit: '°C', good: 60, warn: 80 }] };
  client.emit('app.temps', { declaration: temps, values: { gpu: 72.5 } });
  assert.match(card('app.temps').textContent, /Temps/); assert.match(card('app.temps').textContent, /72\.5 °C/);
  client.emit('core.session', { declaration: CORE_TOPICS['core.session'], values: { uptime: 125, clients: 2, handState: 'running', handsHz: 60, hands: 1, eyeSize: '1920x1080', latencyMs: 31 } });
  assert.match(card('core.session').textContent, /2m 05s/); assert.match(card('core.session').textContent, /1920x1080/);
  client.emit('core.cameras', { declaration: CORE_TOPICS['core.cameras'] });
  assert.equal(card('core.cameras').byClass('app-debug-image-empty')[0].hidden, false);
  assert.ok(card('core.cameras').byClass('app-debug-card-note').every((e: any) => e.hidden), 'no warning footer replaces the neutral preview placeholder');
  client.emit('core.cameras', { declaration: CORE_TOPICS['core.cameras'], image: decodeImage(image(1, 2, 2, 'Colour', true)) });
  assert.equal(card('core.cameras').byClass('app-debug-image-empty')[0].hidden, true);
  assert.match(card('core.cameras').textContent, /Colour · 1 box/);
  view.dispose();
  assert.equal(root.children.length, 0);
  assert.equal([...client.subs.values()].reduce((n, s) => n + s.size, 0), 0, 'disposing unsubscribes every card');
});

test('FPS card shows the host session tracking rate beside the page fps, whichever runtime declared the frame topic', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  const view = lib.mountCards(root, ['core.frame'], { client });
  const card = root.children[0];
  const olderRuntime = { ...CORE_TOPICS['core.frame'], title: 'Frame', fields: CORE_TOPICS['core.frame'].fields.map((f: any) => f.key === 'fps' ? { ...f, label: 'fps' } : f.key === 'renderMs' ? { ...f, label: 'Render' } : f) };
  client.emit('core.frame', { declaration: olderRuntime, values: { fps: 59.6, frameMs: 16.8, avgFps: 58.2, low1: 41, low01: 20, renderMs: 3.2, latencyMs: 30 } });
  assert.equal(card.children[0].textContent, 'FPS', 'the library names the card even when the app declares Frame');
  const stats = () => card.byClass('app-debug-headline-stat').map((p: any) => [p.children[0].textContent, p.children[1].textContent, p.children[1].className.split(' ').at(-1)]);
  assert.deepEqual(stats(), [['Render, fps', '59.6', 'app-debug-good'], ['Tracking, fps', formatValue(null), 'app-debug-value']], 'no tracking value before the session topic reports');
  const session = (values: any) => client.emit('core.session', { declaration: CORE_TOPICS['core.session'], values });
  session({ handState: 'running', handsHz: 44.96 });
  assert.deepEqual(stats()[1], ['Tracking, fps', '45.0', 'app-debug-good'], 'green from 45');
  session({ handState: 'running', handsHz: 44.4 });
  assert.deepEqual(stats()[1], ['Tracking, fps', '44.4', 'app-debug-warn'], 'amber just below 45');
  session({ handState: 'running', handsHz: 17.04 });
  assert.deepEqual(stats()[1], ['Tracking, fps', '17.0', 'app-debug-warn'], 'amber below 45, never red');
  session({ handState: 'off', handsHz: 0 });
  assert.deepEqual(stats()[1], ['Tracking, fps', formatValue(null), 'app-debug-value'], 'hands off shows no value');
  assert.match(card.textContent, /Render time/, 'the card words do not depend on the app runtime');
  session({ handState: 'running', handsHz: 30, pageFpsCap: 45 });
  const facts = card.byClass('app-debug-facts')[0].children.map((c: any) => c.textContent);
  assert.equal(facts[facts.indexOf('Page rate limit') + 1], '45.0 fps', 'the host frame-rate limit reads on the FPS card');
  view.dispose();
  assert.equal([...client.subs.values()].reduce((n, s) => n + s.size, 0), 0, 'the session subscription is released with the card');
});

// The ask: the Session card shows the app's own use report (app.in-use, such as Scene detail: High, Medium or Low) after
// its hand engine row, so a fallback is visible; the FPS card shows no such rows and no hand engine row.
test('Session card shows the fields the app reports it uses after its own rows, and the FPS card none', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  const view = lib.mountCards(root, ['core.frame', 'core.session'], { client });
  const [performance, sessionCard] = root.children;
  const sceneDetail = { key: 'sceneDetail', label: 'Scene detail' };
  const rows = (card: any, cls: string) => {
    const facts = card.byClass(cls)[0].children.map((c: any) => c.textContent);
    return Object.fromEntries(facts.flatMap((text: string, i: number) => i % 2 ? [] : [[text, facts[i + 1]]]));
  };
  client.emit('core.frame', { declaration: CORE_TOPICS['core.frame'], values: { fps: 60, frameMs: 16.7, avgFps: 60, low1: 58, renderMs: 4, latencyMs: 30 } });
  client.emit('core.session', { declaration: { ...CORE_TOPICS['core.session'], fields: [...CORE_TOPICS['core.session'].fields, { key: 'inUse1', label: 'Hand model engine' }] }, values: { handState: 'running', handsHz: 30, inUse1: 'CUDA' } });
  assert.equal(rows(performance, 'app-debug-facts')['Hand model engine'], undefined, 'the FPS card has no hand engine row');
  assert.match(sessionCard.textContent, /Hand model engineCUDA/, 'the Session card still lists it');
  assert.equal(rows(sessionCard, 'app-debug-record')['Scene detail'], undefined, 'no row before the app publishes app.in-use');
  client.emit('app.in-use', { declaration: { title: 'In use', fields: [sceneDetail] }, values: { sceneDetail: 'High' } });
  assert.equal(rows(sessionCard, 'app-debug-record')['Scene detail'], 'High');
  assert.deepEqual(Object.keys(rows(sessionCard, 'app-debug-record')).slice(-2), ['Hand model engine', 'Scene detail'], 'after the hand engine row');
  assert.equal(rows(performance, 'app-debug-facts')['Scene detail'], undefined, 'the FPS card shows no in-use row');
  client.emit('app.in-use', { declaration: { title: 'In use', fields: [sceneDetail] }, values: { sceneDetail: 'Low' } });
  assert.equal(rows(sessionCard, 'app-debug-record')['Scene detail'], 'Low', 'the fallback level shows as the app reports it');
  client.emit('app.in-use', { declaration: null, values: null });
  assert.equal(rows(sessionCard, 'app-debug-record')['Scene detail'], formatValue(null), 'the app stopped: the row stays where it was');
  view.dispose();
});

test('camera preview keeps camera and image-mode choices separate, never falling back to another stream', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  const view = lib.mountCards(root, ['core.cameras'], { client, configureCamera: () => {} });
  const body = root.ownerDocument.body;
  const card = root.children[0], camera = body.byClass('app-debug-camera-select')[0], mode = body.byClass('app-debug-camera-mode')[0];
  const empty = card.byClass('app-debug-image-empty')[0], caption = card.byClass('app-debug-image-caption')[0];
  const emit = (stream: number, label: string, rgb = false) => client.emit('core.cameras', { declaration: CORE_TOPICS['core.cameras'], image: decodeImage(image(stream, 2, 2, label, rgb)) });
  assert.equal(mode.value, 'rgb'); assert.equal(camera.disabled, true); assert.equal(empty.hidden, false);
  emit(0, 'Camera 1 IR'); emit(1, 'Camera 1 RGB', true); emit(2, 'Camera 2 IR');
  assert.deepEqual(camera.children.map((o: any) => o.textContent), ['Automatic', 'Camera 1', 'Camera 2']);
  assert.equal(camera.value, ''); assert.match(caption.textContent, /Camera 1 RGB/);
  camera.value = 'Camera 2'; camera.dispatch('change');
  assert.equal(empty.hidden, false); assert.equal(caption.textContent, '', 'missing RGB must not show Camera 1 RGB or Camera 2 IR');
  mode.value = 'ir'; mode.dispatch('change');
  assert.equal(empty.hidden, true); assert.match(caption.textContent, /Camera 2 IR/);
  emit(1, 'Camera 1 RGB', true);
  assert.match(caption.textContent, /Camera 2 IR/, 'other-device packets cannot retarget the selection');
  mode.value = 'rgb'; mode.dispatch('change'); emit(3, 'Camera 2 colour', true);
  assert.equal(empty.hidden, true); assert.match(caption.textContent, /Camera 2 colour/);
  assert.deepEqual(camera.children.map((o: any) => o.textContent), ['Automatic', 'Camera 1', 'Camera 2']);
  client.emit('core.cameras', {});
  assert.equal(empty.hidden, false); assert.equal(caption.textContent, ''); assert.equal(camera.value, 'Camera 2', 'disconnection retains configured identity without falling back');
  assert.equal(mode.value, 'rgb');
  assert.equal(card.byClass('app-debug-image')[0].children[0].context.calls.at(-1).name, 'clearRect');
  camera.value = ''; camera.dispatch('change');
  emit(0, 'IR'); emit(1, 'RGB', true);
  assert.deepEqual(camera.children.map((o: any) => o.textContent), ['Automatic', 'Stream 1', 'Stream 2'], 'ambiguous labels never fabricate a physical-camera pairing');
  assert.equal(empty.hidden, false, 'an unidentified IR stream does not silently fall back to another RGB stream');
  view.dispose(); assert.equal(camera.listenerCount(), 0); assert.equal(mode.listenerCount(), 0);
});

test('widget widths are binary, survive edits and legacy migration, and reach read-only cards', () => {
  let document = presets.defaultPresets();
  document = presets.setWidth(document, 'performance', 'core.machine', 'fill');
  let widget = document.presets[0].cards.at(-1);
  assert.deepEqual(widget, { id: 'core.machine', topic: 'core.machine', width: 'fill' });
  const duplicate = presets.duplicatePreset(document, 'performance', 'performance-copy');
  assert.equal(duplicate.document.presets.at(-1).cards.at(-1).width, 'fill');
  assert.throws(() => presets.setWidth(document, 'performance', 'core.machine', '540px'), /valid topics/);
  document = presets.setWidth(document, 'cameras', 'core.cameras', 'fill');
  document = presets.setCamera(document, 'cameras', 'core.cameras', { device: 'Camera 2', mode: 'ir' });
  widget = document.presets[1].cards[0];
  assert.equal(widget.width, 'fill', 'camera edits must not erase sizing');
  document = presets.setWidth(document, 'cameras', 'core.cameras', 'block');
  assert.deepEqual(document.presets[1].cards[0].camera, { device: 'Camera 2', mode: 'ir' });
  const root = doc(), client = fakeClient(), view = createCards(charts).mountCards(root, document.presets[0].cards, { client });
  assert.equal(root.children.at(-1).dataset.width, 'fill');
  assert.equal(root.children[0].dataset.width, 'block');
  assert.equal(root.byClass('debug-size-handle').length, 0, 'read-only views never expose resizing');
  view.dispose();
});

test('independent camera instances preserve options through presets, duplication and read-only mounts', () => {
  let document = presets.defaultPresets();
  let cards = presets.addWidget([], 'core.cameras'); cards = presets.addWidget(cards, 'core.cameras');
  assert.notEqual(cards[0].id, cards[1].id);
  document = presets.setCards(document, 'cameras', cards);
  document = presets.setCamera(document, 'cameras', cards[0].id, { device: 'Camera 2', mode: 'rgb' });
  document = presets.setCamera(document, 'cameras', cards[1].id, { device: 'Camera 2', mode: 'ir' });
  const saved = presets.validatePresets(JSON.parse(JSON.stringify(document))).presets.find((p: any) => p.id === 'cameras');
  assert.deepEqual(saved.cards.map((c: any) => c.camera.mode), ['rgb', 'ir']);
  const duplicate = presets.duplicatePreset(document, 'cameras', 'cameras-copy');
  assert.deepEqual(duplicate.document.presets.at(-1).cards, saved.cards);
  assert.equal(presets.removeCard(saved.cards, cards[0].id).length, 1);
  assert.deepEqual(presets.moveCard(saved.cards, cards[0].id, cards[1].id).map((c: any) => c.id), [cards[1].id, cards[0].id]);
  const root = doc(), client = fakeClient(), view = createCards(charts).mountCards(root, saved.cards, { client });
  assert.equal(root.byClass('app-debug-widget-settings-button').length, 0);
  assert.equal(root.byClass('app-debug-camera-controls').length, 0, 'app/overlay render only configured output');
  for (const [stream, rgb] of [[0, true], [1, false]] as const) client.emit('core.cameras', { declaration: CORE_TOPICS['core.cameras'], image: decodeImage(image(stream, 2, 2, `Camera 2 ${rgb ? 'RGB' : 'IR'}`, rgb)) });
  assert.deepEqual(root.byClass('app-debug-image-label').map((e: any) => e.textContent), ['RGB', 'IR']);
  assert.ok(root.byClass('app-debug-image-empty').every((e: any) => e.hidden));
  view.dispose();
});

for (const theme of ['light', 'dark']) {
  test(`machine card (${theme}): four meters with totals, an unavailable field and a shared history`, () => {
    const lib = createCards(charts);
    assert.equal(lib.cardFor('core.machine', 'metrics'), lib.SPECIALISED['core.machine']);
    const d = new FakeDocument();
    const tokens = theme === 'dark' ? { '--accent': '#86a4ff', '--ok': '#4cc38a', '--warn': '#e0a33a', '--err': '#ff6b5e', '--fg': '#e6e9ef', '--line': '#2b3340' } : { '--accent': '#2f5bd3', '--ok': '#23724a', '--warn': '#9a6200', '--err': '#b0261d', '--fg': '#1a2230', '--line': '#d7dce5' };
    Object.assign(d.tokens, tokens);
    const root = d.createElement('div'); d.body.appendChild(root);
    const client = fakeClient();
    const view = lib.mountCards(root, ['core.machine'], { client });
    const card = root.children[0];
    assert.match(card.textContent, /CPU/); assert.match(card.textContent, /VRAM/);
    assert.doesNotMatch(card.textContent, /Whole machine|whole adapter/, 'machine meters have no explanatory footer');
    const meterTexts = () => card.all().filter((e: any) => e.className === 'app-chart app-chart-meter').map((m: any) => m.textContent);
    const na = () => card.all().filter((e: any) => e.className === 'app-debug-machine-na' && !e.hidden).length;
    assert.equal(na(), 0, 'no data yet is empty, not unavailable');
    // Recorded host messages: the first sample has no CPU or GPU load yet, the second has everything but GPU.
    const machine = CORE_TOPICS['core.machine'];
    client.emit('core.machine', { declaration: machine, values: { memoryUsed: 14498795520, memoryTotal: 68112736256, videoMemoryUsed: 619077632, videoMemoryTotal: 25309478912 } });
    client.emit('core.machine', { declaration: machine, values: { cpu: 93.4, memoryUsed: 14490427392, memoryTotal: 68112736256, videoMemoryUsed: 619077632, videoMemoryTotal: 25309478912 } });
    const [cpu, gpu, memory, video] = meterTexts();
    assert.match(cpu, /CPU93%/); assert.doesNotMatch(cpu, /100%/);
    assert.ok(gpu.endsWith('GPU' + formatValue(null)), gpu);
    assert.match(memory, /13\.5 GB \/ 63\.4 GB/);
    assert.match(video, /590 MB \/ 23\.6 GB/);
    assert.equal(na(), 0, 'unavailable meters never add warning rows');
    assert.equal(card.byClass('app-debug-machine-meter')[1].dataset.state, 'unavailable', 'only the missing measurement is dimmed');
    assert.deepEqual(card.byClass('app-chart-meter').map((m: any) => m.children[0].children[0].textContent), ['CPU', 'GPU', 'RAM', 'VRAM']);
    const fills = card.byClass('app-chart-meter').map((m: any) => m.children[1].children[0].style.background);
    assert.equal(fills[0], tokens['--ok'], 'CPU retains its series identity even while under high load');
    assert.equal(new Set(fills).size, 4, 'each Machine metric has a distinct fill color');
    const history = card.byClass('app-chart-graph')[0].context;
    assert.deepEqual(history.calls.filter((c: any) => c.name === 'stroke').slice(-4).map((c: any) => c.strokeStyle), fills, 'graph traces exactly match the corresponding fill colors');
    const ys = history.calls.filter((c: any) => c.name === 'moveTo' || c.name === 'lineTo').map((c: any) => c.args[1]);
    assert.equal(Math.min(...ys), 1); assert.equal(Math.max(...ys), 35, 'Machine traces fill the same 36px canvas height as Frame instead of being compressed by a fixed 0–100 range');
    const cpuValue = card.byClass('app-chart-meter')[0].children[0].children[1];
    assert.equal(cpuValue.style.color, tokens['--err'], 'high CPU load remains highlighted by its numeric value');
    client.emit('core.machine', { declaration: machine, values: { cpu: 20, gpu: 50, memoryUsed: 1, memoryTotal: 2, videoMemoryUsed: 1, videoMemoryTotal: 4 } });
    assert.equal(na(), 0);
    assert.match(meterTexts()[1], /50%/);
    view.dispose();
    assert.equal(root.children.length, 0);
  });
}

// The request: under VRAM, a row per local drive (C:, D:) with a bar and its used / total space, styled like RAM and VRAM.
test('machine card: a neutral meter per local drive under VRAM, kept with -- while the app is stopped', () => {
  const lib = createCards(charts), d = new FakeDocument({ '--ok': '#23724a', '--accent': '#2f5bd3', '--warn': '#9a6200', '--chart-violet': '#7c4dcc', '--muted': '#5b6677' });
  const root = d.createElement('div'); d.body.appendChild(root);
  const client = fakeClient(), view = lib.mountCards(root, ['core.machine'], { client });
  const card = root.children[0];
  const meters = () => card.byClass('app-chart-meter').map((m: any) => ({ label: m.children[0].children[0].textContent, text: m.children[0].children[1].textContent,
    width: Math.round(parseFloat(m.children[1].children[0].style.width)), fill: m.children[1].children[0].style.background }));
  // The host's declaration as it arrives (its keys sorted), and a sample with the drives this PC's host read.
  const declaration = { fields: [
    { good: 70, key: 'cpu', label: 'CPU', max: 100, unit: '%', warn: 90 }, { good: 70, key: 'gpu', label: 'GPU', max: 100, unit: '%', warn: 90 },
    { key: 'memoryUsed', label: 'Memory', unit: 'B' }, { key: 'memoryTotal', label: 'Memory total', unit: 'B' },
    { key: 'videoMemoryUsed', label: 'Video memory', unit: 'B' }, { key: 'videoMemoryTotal', label: 'Video memory total', unit: 'B' },
  ], group: 'Performance', kind: 'metrics', op: 'declare', title: 'Machine', topic: 'core.machine' };
  const sample = { cpu: 14.7, driveCTotal: 1022580748288, driveCUsed: 347592548352, driveDTotal: 1024208138240, driveDUsed: 241888145408, gpu: 0,
    memoryTotal: 68112736256, memoryUsed: 21613240320, videoMemoryTotal: 25309478912, videoMemoryUsed: 1137090560 };
  client.emit('core.machine', { declaration, values: sample });
  assert.deepEqual(meters().map(m => m.label), ['CPU', 'GPU', 'RAM', 'VRAM', 'C:', 'D:'], 'drives follow VRAM in letter order');
  assert.deepEqual(meters().slice(4).map(m => [m.text, m.width]), [['323.7 GB / 952.4 GB', 34], ['225.3 GB / 953.9 GB', 24]]);
  assert.deepEqual(meters().slice(4).map(m => m.fill), ['#5b6677', '#5b6677'], 'drive bars are neutral grey, apart from the four loads');
  const history = card.byClass('app-chart-graph')[0].context;
  const strokes = history.calls.filter((c: any) => c.name === 'stroke').map((c: any) => c.strokeStyle);
  assert.deepEqual([...new Set(strokes)].sort(), ['#23724a', '#2f5bd3', '#7c4dcc', '#9a6200'], 'the history traces only the four loads, not the drives');

  const shown = card.byClass('app-debug-machine')[0];
  client.emit('core.machine', { declaration: null, values: null });
  assert.notEqual(card.byClass('app-debug-machine')[0], shown, 'stopping remounts the card with the library declaration');
  assert.deepEqual(meters().slice(4).map(m => [m.label, m.text]), [['C:', formatValue(null)], ['D:', formatValue(null)]], 'a stopped app keeps the drive rows with --');
  assert.deepEqual(card.byClass('app-debug-machine-meter').slice(4).map((e: any) => e.dataset.state), ['unavailable', 'unavailable']);

  const { driveDTotal, driveDUsed, ...withoutD } = sample;
  client.emit('core.machine', { declaration, values: withoutD });
  assert.deepEqual(meters().map(m => m.label), ['CPU', 'GPU', 'RAM', 'VRAM', 'C:'], 'a drive the host no longer reads loses its row');
  assert.equal(meters()[4].text, '323.7 GB / 952.4 GB');
  view.dispose();
});

// The request: the gear on a Widgets row lists the items of that widget's card, and unticking one, such as Machine's
// history graph or FPS's Page rate limit and Hand drops, leaves it out of the card; ticking it again brings it back.
test('cards leave out the items their widget hides and show them again once ticked', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  assert.deepEqual(lib.widgetItems('core.machine').map((item: any) => item.label), ['CPU', 'GPU', 'RAM', 'VRAM', 'Drives', 'History graph']);
  assert.deepEqual(lib.widgetItems('core.frame').map((item: any) => item.label), ['Render, fps', 'Tracking, fps', 'Average', '1% low', 'Frame time', 'Render time', 'Hand latency', 'Hand to display', 'Hand drops', 'Page rate limit', 'Frame-time bars']);
  assert.deepEqual(lib.widgetItems('core.cameras'), [], 'the camera preview has no items to leave out');
  const view = lib.mountCards(root, [{ id: 'core.frame', topic: 'core.frame', hide: ['pageCap', 'handDrops'] }, { id: 'core.machine', topic: 'core.machine', hide: ['history'] }], { client });
  const [fps, machine] = view.cards;
  const labels = () => fps.element.byClass('app-debug-facts')[0].children.filter((_: any, i: number) => i % 2 === 0).map((c: any) => c.textContent);
  const sample = { cpu: 14.7, gpu: 3, memoryTotal: 68112736256, memoryUsed: 21613240320, videoMemoryTotal: 25309478912, videoMemoryUsed: 1137090560, driveCTotal: 1022580748288, driveCUsed: 347592548352 };
  client.emit('core.frame', { declaration: CORE_TOPICS['core.frame'], values: { fps: 60, frameMs: 16.7, avgFps: 60, low1: 58, renderMs: 4, latencyMs: 30, handDrops: 2 } });
  client.emit('core.session', { declaration: CORE_TOPICS['core.session'], values: { handState: 'running', handsHz: 30, pageFpsCap: 45 } });
  client.emit('core.machine', { declaration: CORE_TOPICS['core.machine'], values: sample });
  assert.deepEqual(labels(), ['Average', '1% low', 'Frame time', 'Render time', 'Hand latency', 'Hand to display'], 'FPS leaves out Hand drops and Page rate limit');
  assert.equal(fps.element.byClass('app-debug-headline-stat').length, 2, 'and keeps both rates');
  assert.equal(fps.element.byClass('app-debug-frame-chart').length, 1, 'and its frame-time bars');
  assert.equal(machine.element.byClass('app-chart-graph').length, 0, 'Machine leaves out its history graph');
  assert.deepEqual(machine.element.byClass('app-chart-meter').map((m: any) => m.children[0].children[0].textContent), ['CPU', 'GPU', 'RAM', 'VRAM', 'C:'], 'and keeps its meters');
  fps.setHide([]); machine.setHide(['drives', 'cpu']);
  assert.deepEqual(labels(), ['Average', '1% low', 'Frame time', 'Render time', 'Hand latency', 'Hand to display', 'Hand drops', 'Page rate limit'], 'ticked again, both rows return');
  assert.equal(labels().length * 2, fps.element.byClass('app-debug-facts')[0].children.length);
  const facts = fps.element.byClass('app-debug-facts')[0].children.map((c: any) => c.textContent);
  assert.deepEqual([facts[facts.indexOf('Hand drops') + 1], facts[facts.indexOf('Page rate limit') + 1]], ['2', '45.0 fps'], 'with the last readings, without waiting for the next sample');
  assert.equal(machine.element.byClass('app-chart-graph').length, 1, 'the history graph returns');
  assert.deepEqual(machine.element.byClass('app-chart-meter').map((m: any) => m.children[0].children[0].textContent), ['GPU', 'RAM', 'VRAM'], 'and the newly hidden meters go');
  view.dispose();
  assert.equal([...client.subs.values()].reduce((n, s) => n + s.size, 0), 0);
});

test('renderer and system cards render recorded messages with the generic cards', () => {
  const lib = createCards(charts), client = fakeClient(), root = doc();
  const view = lib.mountCards(root, ['core.renderer', 'core.system'], { client });
  client.emit('core.renderer', { declaration: CORE_TOPICS['core.renderer'], values: { calls: 200, triangles: 10000, geometries: 12, textures: 5, programs: 3, eyeWidth: 1920, eyeHeight: 1080 } });
  client.emit('core.system', { declaration: CORE_TOPICS['core.system'], values: { screen: '3840x2160 @ 60 Hz', window: '3840x2160', gpu: 'Test GPU', cpu: 'Test CPU', cores: 24, memory: '63.4 GB', os: 'Windows 11 (build 26300)', display: 'desktop', view: '3D', input: 'none' } });
  const [renderer, system] = root.children;
  assert.match(renderer.textContent, /Draw calls200/); assert.match(renderer.textContent, /1920 px/);
  assert.match(system.textContent, /3840x2160 @ 60 Hz/); assert.match(system.textContent, /View3D/); assert.match(system.textContent, /63\.4 GB/);
  view.dispose();
});

test('idle widgets keep empty layouts without repeated no-app notes and retain actionable reasons', () => {
  const lib = createCards(charts), root = doc();
  const idle = { ...fakeClient(), connected: false, plugins: [{ id: 'fixture', title: 'Fixture', enabled: true,
    topics: [{ topic: 'plugin.fixture.value', title: 'Value', kind: 'record', fields: [{ key: 'value' }] }] }] };
  const view = lib.mountCards(root, [...Object.keys(CORE_TOPICS), 'app.gone', 'plugin.fixture.value'], { client: idle });
  for (const card of root.children) {
    assert.equal(card.dataset.state, 'unavailable', 'idle cards remain visually dimmed');
    assert.doesNotMatch(card.textContent, /No app is running|No data yet/);
    assert.equal(card.children.at(-1).hidden, true, 'no empty note row remains');
  }
  assert.match(root.children[0].textContent, /1% low/, 'the frame card keeps its layout with empty values');
  idle.plugins[0].enabled = false;
  idle.emit('plugin.fixture.value', {});
  assert.match(root.children.at(-1).dataset.reason, /This plugin is disabled/);
  assert.equal(root.children.at(-1).children.at(-1).hidden, true, 'source diagnostics never add a widget footer');
  idle.connected = true;
  idle.emit('core.frame', {});
  assert.match(root.children[0].dataset.reason, /rebuild it with the current SDK/, 'running-app diagnostics remain available as metadata');
  assert.equal(root.children[0].children.at(-1).hidden, true, 'startup never creates a yellow notice or changes layout');
  view.dispose();
  assert.equal(defaultReason('app.gone', { running: true, declared: false }), 'Nothing in the running app publishes this topic.');
  assert.match(defaultReason('core.cameras', { running: true, declared: false }), /camera images/);
  // Intent, as requested: a widget shows -- for any number it does not have, such as every number while no app runs.
  assert.equal(formatValue(null), '--'); assert.equal(formatValue(3661, 's'), '1h 01m'); assert.equal(formatValue(16.66, 'ms'), '16.7 ms');
});

test('the library groups cards by source with their board state and reasons', () => {
  const declarations = new Map([['app.temps', { topic: 'app.temps', title: 'Temps', group: 'My app', kind: 'metrics', fields: [] }], ['core.frame', CORE_TOPICS['core.frame']]]);
  const groups = libraryGroups({ declarations, running: true, cards: ['core.frame', 'app.missing'] });
  assert.deepEqual(groups.map((g: any) => g.group), ['Performance', 'Capture', 'App', 'My app']);
  const entries = Object.fromEntries(groups.flatMap((g: any) => g.entries).map((e: any) => [e.topic, e]));
  assert.equal(entries['core.frame'].checked, true); assert.equal(entries['core.frame'].available, true);
  assert.equal(entries['core.session'].checked, false); assert.match(entries['core.session'].reason, /does not publish/);
  assert.equal(entries['app.missing'].checked, true); assert.match(entries['app.missing'].reason, /Nothing in the running app/);
  assert.match(libraryGroups({ running: false, cards: [] }).flatMap((g: any) => g.entries)[0].reason, /No app is running/);
});

test('Capture groups explicitly categorized plugin telemetry beside Cameras without fabricating availability', () => {
  const topic = 'plugin.display-fixture.tracking', declaration = { topic, title: 'Tracked panel', group: 'Capture', kind: 'record', fields: [{ key: 'distanceCm', label: 'Distance', unit: 'cm' }] };
  const plugin = { id: 'display-fixture', title: 'Display fixture', enabled: true, topics: [declaration] };
  const stopped = libraryGroups({ plugins: [plugin] }).find(g => g.group === 'Capture');
  assert.deepEqual(stopped.entries.map(e => e.topic), ['core.cameras', topic]);
  assert.equal(stopped.entries.find(e => e.topic === topic).available, false);
  const live = libraryGroups({ plugins: [plugin], running: true, declarations: new Map([[topic, declaration]]), values: new Map([[topic, { distanceCm: 80 }]]) }).find(g => g.group === 'Capture');
  assert.equal(live.entries.find(e => e.topic === topic).available, true);
  assert.equal(libraryGroups({ plugins: [{ ...plugin, enabled: false }] }).flatMap(g => g.entries).some(e => e.topic === topic), false);
});

test('the Library hides synthetic hand widgets without rewriting saved presets', () => {
  const topic = 'plugin.input-hands.synthetic', declaration = { topic, title: 'Synthetic samples', group: 'Input', kind: 'metrics', fields: [] };
  const cards = [topic, 'core.cameras'];
  const groups = libraryGroups({ cards, plugins: [{ id: 'input-hands', title: 'Hands', enabled: true, topics: [declaration] }], declarations: new Map([[topic, declaration]]) });
  assert.deepEqual(groups.map(g => g.group), ['Performance', 'Capture']);
  assert.equal(groups.flatMap(g => g.entries).some(e => e.topic === topic), false);
  assert.deepEqual(cards, [topic, 'core.cameras']);
});

test('the Library omits disabled plugin topics even when saved or still declared, without changing presets', () => {
  const declaration = { topic: 'plugin.fixture.counter', title: 'Counter', group: 'Fixture', kind: 'record', fields: [{ key: 'count' }] };
  const plugins = [{ id: 'fixture', title: 'Fixture', enabled: false, topics: [declaration] },
    { id: 'other', title: 'Other source', enabled: true, topics: [{ ...declaration, topic: 'plugin.other.counter' }] }];
  const cards = ['core.frame', declaration.topic, 'plugin.removed.counter'];
  const original = [...cards];
  const groups = libraryGroups({ plugins, cards, running: true, declarations: new Map([[declaration.topic, declaration]]) });
  assert.equal(groups.some((g: any) => g.group === 'Fixture'), false, 'empty source headings are omitted');
  assert.equal(groups.flatMap((g: any) => g.entries).some((e: any) => e.topic === declaration.topic), false, 'live declarations and saved entries cannot reintroduce a disabled topic');
  assert.ok(groups.find((g: any) => g.group === 'Other source'), 'enabled stopped sources remain visible');
  assert.ok(groups.flatMap((g: any) => g.entries).find((e: any) => e.topic === 'plugin.removed.counter'), 'unknown saved sources keep their actionable diagnostics');
  plugins[0].enabled = true;
  const restored = libraryGroups({ plugins, cards }).flatMap((g: any) => g.entries).find((e: any) => e.topic === declaration.topic);
  assert.equal(restored.checked, true, 're-enabling restores its existing checkbox state');
  assert.deepEqual(cards, original, 'presentation changes never rewrite the preset');
});

// Core page/navigation/server integration remains in the panel's own debug-module suite.
test('board edits fork a preset into custom values; only Save preset writes a preset', () => {
  let doc = presets.defaultPresets();
  const before = structuredClone(doc.presets.find(p => p.id === 'performance'));
  doc = presets.forkCustom(doc, 'performance');
  doc = presets.setCards(doc, presets.CUSTOM, [...doc.custom.cards, 'core.cameras']);
  doc = presets.setWidth(doc, presets.CUSTOM, 'core.frame', 'fill');
  assert.deepEqual(doc.presets.find(p => p.id === 'performance'), before);
  assert.equal(doc.custom.cards.length, before.cards.length + 1);
  assert.deepEqual(presets.validatePresets(JSON.parse(JSON.stringify(doc))).custom, doc.custom);
  assert.equal(presets.validPresetId(presets.CUSTOM), false);
  const overwrite = presets.savePresetFrom(doc, presets.CUSTOM, { id: 'performance' });
  assert.equal(overwrite.id, 'performance');
  assert.deepEqual(overwrite.document.presets.find(p => p.id === 'performance').cards, doc.custom.cards);
  const added = presets.savePresetFrom(doc, presets.CUSTOM, { newId: 'mine', name: 'Mine' });
  assert.deepEqual(added.document.presets.find(p => p.id === added.id).cards, doc.custom.cards);
  assert.deepEqual(presets.resetPresets(doc, {}, (() => { let n = 0; return () => `new-${n++}`; })()).document.custom, doc.custom);
  assert.throws(() => presets.validatePresets({ ...doc, custom: { cards: ['bad topic'] } }), /custom/);
});

test('the layouts an app names come from one read, in library order; what is only shown or was deleted resolves to nothing', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-layouts' }), { createDebugTools } = await import('../debug-tools.mjs'), tools = createDebugTools({ workspace }) as any;
  const shown = await tools.resolveLayouts(['performance']); assert.deepEqual([shown.layouts, shown.missingIds], [[], ['performance']], 'the built-in presets shown before anything is stored are nobody\'s layouts');
  let state = await tools.store.initialize('missing'); const cards = Array.from({ length: 32 }, (_, index) => ({ id: `w${index}`, topic: 'core.frame' })), ids: string[] = [];
  for (const name of ['Left', 'Right']) { state = await tools.store.create({ revision: state.revision, action: 'add', name }); ids.push(state.createdId); state = await tools.store.write(presets.setCards(state.document, state.createdId, cards), state.revision); }
  state = await tools.store.write(presets.setOverlay(state.document, ids[0], { position: 'top', size: 'small', opacity: .5 }), state.revision);
  const both = await tools.resolveLayouts([ids[1], 'gone', ids[0]]); assert.deepEqual(both.layouts.map((layout: any) => [layout.id, layout.cards.length]), [[ids[0], 32], [ids[1], 32]]); assert.deepEqual(both.missingIds, ['gone']);
  assert.equal(both.revision, state.revision); assert.deepEqual(both.overlay, state.document.overlay); both.layouts[0].cards.length = 0; assert.equal((await tools.resolveLayouts([ids[0]])).layouts[0].cards.length, 32, 'an answer is a copy');
  const moved = await tools.store.write(presets.reorderPreset(state.document, ids[1], 0), state.revision);
  assert.equal(moved.document.presets[0].id, ids[1]);
  assert.deepEqual((await tools.resolveLayouts(ids)).layouts.map((layout: any) => layout.id), ids, 'app composition does not follow menu order');
  await tools.store.write(presets.deletePreset(moved.document, ids[0]), moved.revision); assert.deepEqual((await tools.resolveLayouts(ids)).missingIds, [ids[0]]); assert.equal((await tools.resolveLayouts()).layouts.some((layout: any) => layout.id === ids[0]), false);
});

// The request: the gear on a Widgets row hides items of that widget's card (Machine's history graph, FPS's Page rate limit
// and Hand drops), and the choice is stored per template: Save preset keeps it, and a template saved before it shows every item.
test('item choices are board edits that Save preset keeps per template; older templates show every item', async t => {
  let doc = presets.forkCustom(presets.defaultPresets(), 'performance');
  const before = structuredClone(doc.presets.find((p: any) => p.id === 'performance'));
  const chosen = { 'core.machine': ['history'], 'core.frame': ['pageCap', 'handDrops'] };
  doc = presets.setHidden(presets.setHidden(doc, presets.CUSTOM, 'core.machine', ['history']), presets.CUSTOM, 'core.frame', ['pageCap', 'handDrops']);
  assert.deepEqual(doc.custom.hidden, chosen);
  assert.deepEqual(doc.presets.find((p: any) => p.id === 'performance'), before, 'choosing items alone changes no template');
  assert.deepEqual(presets.validatePresets(JSON.parse(JSON.stringify(doc))).custom.hidden, chosen, 'unsaved choices survive a reload of the library');
  const saved = presets.savePresetFrom(doc, presets.CUSTOM, { id: 'performance' }).document, template = (d: any, id: string) => d.presets.find((p: any) => p.id === id);
  assert.deepEqual(template(saved, 'performance').hidden, chosen, 'Save preset stores them with the template');
  assert.deepEqual(template(presets.savePresetFrom(doc, presets.CUSTOM, { newId: 'mine', name: 'Mine' }).document, 'mine').hidden, chosen, 'and with a new template');
  assert.deepEqual(template(presets.duplicatePreset(saved, 'performance', 'copy').document, 'copy').hidden, chosen, 'a duplicate keeps them');
  assert.equal(template(saved, 'cameras').hidden, undefined, 'other templates keep their own');
  let reopened = presets.forkCustom(saved, 'performance');
  assert.deepEqual(reopened.custom.hidden, chosen, 'opening the template again shows its choices');
  reopened = presets.setHidden(presets.setHidden(reopened, presets.CUSTOM, 'core.machine', []), presets.CUSTOM, 'core.frame', []);
  assert.equal('hidden' in reopened.custom, false, 'ticking every item again leaves no choice behind');
  assert.deepEqual(template(presets.savePresetFrom(reopened, presets.CUSTOM, { id: 'performance' }).document, 'performance'), before, 'and saving stores the template as it was before');
  assert.deepEqual(presets.resolveAppPreset({ ...doc, presets: [] }, null).preset.hidden, chosen, 'with no template saved, apps use the custom choices');

  const drawn = presets.shownPreset(template(saved, 'performance'));
  assert.equal('hidden' in drawn, false);
  assert.deepEqual(drawn.cards.map((card: any) => [presets.cardTopic(card), card.hide ?? []]), before.cards.map((card: any) => [presets.cardTopic(card), chosen[presets.cardTopic(card) as keyof typeof chosen] ?? []]), 'apps get each card\'s choices on the card');
  const older = presets.defaultPresets();
  assert.equal(presets.validatePresets(JSON.parse(JSON.stringify(older))).presets.some((p: any) => 'hidden' in p), false);
  assert.deepEqual(older.presets.map((p: any) => presets.shownPreset(p).cards), older.presets.map((p: any) => p.cards), 'a template saved before item choices shows every item');

  for (const hidden of [[], { 'core.frame': [] }, { 'core.frame': ['pageCap', 'pageCap'] }, { 'not a topic': ['history'] }, { 'core.frame': ['-pageCap'] }, { 'core.frame': 'pageCap' }]) {
    assert.throws(() => presets.validatePresets({ ...doc, custom: { ...doc.custom, hidden } }), /custom item choices/, JSON.stringify(hidden));
    assert.throws(() => presets.validatePresets({ ...saved, presets: saved.presets.map((p: any) => p.id === 'performance' ? { ...p, hidden } : p) }), /item choices/, JSON.stringify(hidden));
  }

  const workspace = await temporaryDirectory(t, { prefix: 'debug-item-choices' }), { createDebugTools } = await import('../debug-tools.mjs'), tools = createDebugTools({ workspace }) as any;
  const first = await tools.store.read(), stored = await tools.store.write(presets.setHidden(first.document, 'performance', 'core.machine', ['history']), first.revision);
  const id = stored.ids.performance, machine = (layout: any) => layout.cards.find((card: any) => presets.cardTopic(card) === 'core.machine');
  const resolved = await tools.resolvePreset(id);
  assert.deepEqual(machine(resolved).hide, ['history'], 'an app running the template leaves the history graph out');
  assert.equal(resolved.hidden, undefined);
  assert.deepEqual(machine((await tools.resolveLayouts([id])).layouts[0]).hide, ['history'], 'and so does a layout an app names');
});
