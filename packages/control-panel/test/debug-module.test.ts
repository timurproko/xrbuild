import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { DebugTools } from '../src/debug-tools.ts';
import { validateRunOverrides } from '../src/project-run-settings.ts';
import { navigationItems } from '../ui/navigation.js';
// @ts-ignore browser modules without type declarations
import * as presets from '../../../embedded/plugins/debug/browser/presets.mjs';
// @ts-ignore
import { createPresetStore } from '../../../embedded/plugins/debug/preset-store.mjs';
// @ts-ignore
import { createDebugClient, encodeControl, decodeDebug, decodeImage, MSG_DEBUG, MSG_DEBUG_CONTROL } from '../../../embedded/plugins/debug/browser/client.mjs';
// @ts-ignore
import { createCards, CORE_TOPICS, defaultReason, formatValue } from '../../../embedded/plugins/debug/browser/cards.mjs';
// @ts-ignore
import { libraryGroups } from '../../../embedded/plugins/debug/browser/board.mjs';
// @ts-ignore
import * as charts from '../../charts/src/index.js';
// @ts-ignore
import { FakeDocument } from '../../charts/test/fake-dom.js';

const parent = process.env.XRB_TEST_ROOT ?? path.resolve(REPO, '.artifacts');
async function scratch(name: string) { await fs.mkdir(parent, { recursive: true }); return fs.mkdtemp(path.join(parent, `${name}-`)); }

// ---- presets

test('built-in presets, validation and reset keep user presets', () => {
  const doc = presets.defaultPresets();
  assert.deepEqual(doc.presets.map((p: any) => p.id), ['performance', 'cameras', 'everything']);
  assert.equal(doc.defaultPreset, 'performance');
  assert.throws(() => presets.validatePresets({ ...doc, version: 2 }), /version/);
  assert.throws(() => presets.validatePresets({ ...doc, defaultPreset: 'missing' }), /default/);
  assert.throws(() => presets.validatePresets({ ...doc, presets: [{ id: 'a', name: 'A', cards: ['core.frame', 'core.frame'] }], defaultPreset: 'a' }), /distinct/);
  assert.throws(() => presets.validatePresets({ ...doc, presets: [{ id: 'a', name: 'A', cards: ['other.x'] }], defaultPreset: 'a' }), /topic/);
  let edited = presets.setCards(doc, 'performance', ['core.cameras']);
  edited = presets.renamePreset(edited, 'cameras', 'Mine');
  const added = presets.addPreset(edited, 'Mine', ['core.frame']);
  assert.equal(added.id, 'mine-2');
  const reset = presets.resetPresets(presets.setDefaultPreset(added.document, added.id));
  assert.deepEqual(reset.presets.slice(1), presets.defaultPresets().presets, 'built-ins return to their cards and names');
  assert.deepEqual(reset.presets[0], { id: 'mine-2', name: 'Mine 2', cards: ['core.frame'], overlay: presets.DEFAULT_OVERLAY }, 'user presets remain');
  assert.equal(reset.defaultPreset, 'mine-2');
});

test('built-in Performance and System presets are the shipped defaults; edited presets keep theirs', async () => {
  const builtins = Object.fromEntries(presets.defaultPresets().presets.map((p: any) => [p.id, p.cards]));
  assert.deepEqual(builtins.performance, ['core.frame', 'core.renderer', 'core.session', 'core.machine']);
  assert.deepEqual(builtins.everything, [{ id: 'core.system', topic: 'core.system', width: 'fill' }]);
  assert.deepEqual(builtins.cameras, ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }]);
  assert.deepEqual(presets.defaultPresets().overlay, { position: 'bottom', opacity: 0.35, size: 'medium' });
  for (const topic of ['core.machine', 'core.renderer', 'core.system']) assert.ok(CORE_TOPICS[topic], `${topic} is in the library before an app runs`);
  // A presets file saved before this change (Performance edited to frame and session) reads back unchanged.
  const dir = await scratch('debug-presets-edited');
  try {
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
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('presets menu edits: add, rename, duplicate, delete', () => {
  let doc = presets.defaultPresets();
  const dup = presets.duplicatePreset(doc, 'cameras');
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
  const saved = presets.savePresetFrom(presets.validatePresets({ version: 1, presets: [] }), presets.CUSTOM, { name: 'Again' });
  assert.equal(saved.document.defaultPreset, saved.id, 'Save preset from an empty list works');
});

test('preset ordering makes the first entry default while preserving widget instances and old explicit defaults',()=>{
  const before=presets.setWidth(presets.defaultPresets(),'cameras','core.cameras','fill');
  const after=presets.reorderPreset(before,'cameras',0);
  assert.equal(after.defaultPreset,'cameras');assert.equal(after.presets[0].id,'cameras');
  assert.deepEqual(after.presets[0].cards,before.presets[1].cards);assert.equal(presets.resolveAppPreset(after,'').id,'cameras');
  assert.equal(presets.resolveAppPreset(after,'performance').id,'performance');
  assert.equal(presets.validatePresets({...before,defaultPreset:'everything'}).presets[0].id,'everything');
  for(const index of [-1,99,1.5])assert.throws(()=>presets.reorderPreset(before,'cameras',index),/position/);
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
  assert.deepEqual(validateRunOverrides({ debugPreset: 'cameras' }), { debugPreset: 'cameras' });
  assert.deepEqual(validateRunOverrides({ debugPreset: 'none' }), { debugPreset: 'none' });
  assert.throws(() => validateRunOverrides({ debugPreset: 'Bad Id' }), /unsupported/);
  assert.throws(() => validateRunOverrides({ debugPreset: 3 }), /unsupported/);
});

test('old presets gain overlay defaults; overlay edits and duplicates survive validation', () => {
  const old = { version: 1, defaultPreset: 'old', presets: [{ id: 'old', name: 'Old', cards: ['core.frame'] }] };
  const doc = presets.validatePresets(old);
  assert.deepEqual(doc.presets[0].overlay, { position: 'top', opacity: .7, size: 'medium' });
  const options = { position: 'right', opacity: .25, size: 'large' };
  const edited = presets.setOverlay(doc, 'old', options);
  const duplicated = presets.duplicatePreset(edited, 'old');
  assert.deepEqual(duplicated.document.overlay, options);
  for (const preset of duplicated.document.presets) assert.deepEqual(presets.resolveAppPreset(duplicated.document, preset.id).preset.overlay, options, 'all presets use shared defaults');
  assert.deepEqual(presets.validatePresets(edited), edited);
  for (const overlay of [{ ...options, position: 'float' }, { ...options, opacity: 2 }, { ...options, size: 'huge' }])
    assert.throws(() => presets.setOverlay(doc, 'old', overlay), /overlay/);
});

// ---- store

test('preset store: defaults, atomic writes, conflicts, corrupt files and interrupted saves', async () => {
  const dir = await scratch('debug-presets');
  try {
    const store = createPresetStore(dir);
    const first = await store.read();
    assert.equal(first.revision, 'missing');
    assert.deepEqual(first.document, presets.defaultPresets());
    await assert.rejects(fs.stat(path.join(dir, 'presets.json')), /ENOENT/, 'reading never creates the file');
    const edited = presets.setCards(first.document, 'performance', ['core.session', 'core.frame']);
    const saved = await store.write(edited, first.revision);
    assert.deepEqual(saved.document, edited);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'presets.json'), 'utf8')), edited);
    await assert.rejects(store.write(first.document, first.revision), (e: any) => e.status === 409);
    await assert.rejects(store.write({ version: 1 }, saved.revision), /Invalid debug presets/);

    // An interrupted save (the rename never happens) leaves the previous file readable and no staged file.
    const failing = createPresetStore(dir, { open: fs.open, rename: async () => { throw new Error('power loss'); } });
    await assert.rejects(failing.write(presets.setCards(edited, 'performance', []), saved.revision), /power loss/);
    assert.deepEqual((await store.read()).document, edited);
    assert.deepEqual((await fs.readdir(dir)).filter(f => f.endsWith('.tmp')), []);

    // A corrupt file reads as the defaults with a problem; the next save keeps a copy and replaces it.
    await fs.writeFile(path.join(dir, 'presets.json'), '{ not json');
    const corrupt = await store.read();
    assert.match(corrupt.problem, /could not be read/);
    assert.deepEqual(corrupt.document, presets.defaultPresets());
    const repaired = await store.reset(corrupt.revision);
    assert.equal(repaired.problem, undefined);
    assert.equal(await fs.readFile(path.join(dir, 'presets.corrupt.json'), 'utf8'), '{ not json');

    // Reset restores the built-ins and keeps user presets.
    const added = presets.addPreset(repaired.document, 'Lab', ['core.cameras']);
    const withUser = await store.write(presets.setCards(added.document, 'everything', []), repaired.revision);
    const reset = await store.reset(withUser.revision);
    assert.deepEqual(reset.document.presets.find((p: any) => p.id === 'everything').cards, [{ id: 'core.system', topic: 'core.system', width: 'fill' }]);
    assert.ok(reset.document.presets.some((p: any) => p.id === 'lab'));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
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
  assert.equal(root.children[0].children[0].textContent, 'Frame', 'live declarations cannot restore subtitles');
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
  assert.match(frameText, /59\.6/); assert.match(frameText, /1% low/); assert.match(frameText, /41\.0 fps/); assert.match(frameText, /20\.0 fps/);
  const tones = card('core.frame').all().filter((e: any) => /app-debug-(good|warn|bad)/.test(e.className)).map((e: any) => e.className.split(' ').at(-1));
  assert.deepEqual(tones, ['app-debug-good', 'app-debug-good', 'app-debug-good', 'app-debug-warn', 'app-debug-bad', 'app-debug-good'], 'fps, frame time, average, lows and render retain their declared threshold colors');
  client.emit('core.frame', { declaration: frame, values: { fps: 60, frameMs: 16, avgFps: 60, low1: 60, low01: 60 } });
  const headline = card('core.frame').byClass('app-debug-headline-stat');
  assert.deepEqual(headline.map((p: any) => p.children.map((c: any) => c.textContent)), [['fps', '60.0'], ['ms per frame', '16.0']]);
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
  const duplicate = presets.duplicatePreset(document, 'performance');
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
  const duplicate = presets.duplicatePreset(document, 'cameras');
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
    assert.match(gpu, /GPU–/);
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
  assert.equal(formatValue(null), '–'); assert.equal(formatValue(3661, 's'), '1h 01m'); assert.equal(formatValue(16.66, 'ms'), '16.7 ms');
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

// ---- panel integration

async function panel(disabled: boolean, run: (base: string, root: string) => Promise<void>) {
  const root = await scratch('debug-panel'), port = await freePort();
  if (disabled) await fs.writeFile(path.join(root, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${port}`, root); } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
}

test('Debug page, menu entry, modules and workspace presets with the plugin enabled', async () => {
  const items = navigationItems('http://127.0.0.1:5180', [{ id: 'debug', label: 'Debug', url: 'http://127.0.0.1:5180/debug/' }], 'debug');
  assert.deepEqual(items.slice(0, 3).map((i: any) => i.id), ['projects', 'hands', 'debug']);
  assert.equal(items.find((i: any) => i.id === 'debug').current, true);
  assert.equal(navigationItems('http://127.0.0.1:5180', [], 'projects').some((i: any) => i.id === 'debug'), false);
  await panel(false, async (base, root) => {
    const status = await fetch(base + '/api/debug').then(r => r.json());
    assert.equal(status.available, true, status.reason);
    assert.equal((await fetch(base + '/debug/')).status, 200);
    for (const module of [status.board, status.cards, status.client, status.presets, status.style, status.charts]) assert.equal((await fetch(base + module)).status, 200, module);
    assert.equal((await fetch(base + '/debug/tools/topic-sources.mjs')).status, 200);
    const fixture = path.join(root, 'plugins', 'topic-fixture'); await fs.mkdir(fixture, { recursive: true });
    await fs.writeFile(path.join(fixture, 'xrb-plugin.json'), JSON.stringify({ title: 'Topic fixture', type: 'plugin', version: '1.0.0',
      settings: [{ key: 'quality', label: 'Quality', type: 'number' }],
      debugTopics: [{ topic: 'counter', title: 'Counter', group: 'Fixture', kind: 'metrics', fields: [{ key: 'count' }] }, { topic: 'invalid', title: 'Invalid', group: 'Fixture', kind: 'chart', fields: [] }] }));
    const topics = await fetch(base + '/api/debug/topics');
    assert.equal(topics.status, 200);
    const source = (await topics.json()).plugins.find((p: any) => p.id === 'topic-fixture');
    assert.equal(source.title, 'Topic fixture'); assert.equal(source.topics[0].topic, 'plugin.topic-fixture.counter');
    const managed = await fetch(base + '/api/plugins/manage').then(r => r.json());
    const plugin = managed.plugins.find((p: any) => p.id === 'topic-fixture');
    assert.match(plugin.warnings.join(' '), /debugTopics\[1\]/);
    assert.equal(plugin.problem, null, 'invalid topic warnings do not hide the plugin settings'); assert.equal(plugin.settings.length, 1);
    assert.equal((await fetch(base + '/debug/tools/preset-store.mjs')).status, 404, 'only browser modules are served');
    const navigation = await fetch(base + '/api/navigation').then(r => r.json());
    assert.ok(navigation.tools.some((t: any) => t.id === 'debug'));
    const first = await fetch(base + '/api/debug/presets').then(r => r.json());
    await assert.rejects(fs.stat(path.join(root, 'config')), /ENOENT/, 'opening the page writes nothing');
    const document = presets.setCards(first.document, 'performance', ['core.session', 'core.frame']);
    const put = await fetch(base + '/api/debug/presets', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: first.revision, document }) });
    assert.equal(put.status, 200);
    // Another browser reads the same presets and order from the workspace.
    const again = await fetch(base + '/api/debug/presets').then(r => r.json());
    assert.deepEqual(again.document.presets[0].cards, ['core.session', 'core.frame']);
    assert.ok(await fs.stat(path.join(root, 'config', 'plugins', 'debug', 'presets.json')));
    const stale = await fetch(base + '/api/debug/presets', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: first.revision, document }) });
    assert.equal(stale.status, 409);
    const reset = await fetch(base + '/api/debug/presets/reset', { method: 'POST', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: again.revision }) }).then(r => r.json());
    assert.deepEqual(reset.document.presets[0].cards, ['core.frame', 'core.renderer', 'core.session', 'core.machine']);
  });
});

test('with the Debug plugin disabled or absent there is no page module, menu entry or preset API', async () => {
  await panel(true, async (base) => {
    const status = await fetch(base + '/api/debug').then(r => r.json());
    assert.equal(status.available, false);
    assert.match(status.reason, /disabled/);
    const navigation = await fetch(base + '/api/navigation').then(r => r.json());
    assert.equal(navigation.tools.some((t: any) => t.id === 'debug'), false);
    assert.equal((await fetch(base + '/api/debug/presets')).status, 404);
    assert.equal((await fetch(base + '/api/debug/topics')).status, 404);
    assert.equal((await fetch(base + '/debug/tools/cards.mjs')).status, 404);
    assert.equal((await fetch(base + '/charts/index.js')).status, 200, 'charts do not depend on the Debug module');
  });
  const empty = await scratch('debug-absent');
  try {
    const tools = new DebugTools(empty, empty);
    const status = await tools.status();
    assert.equal(status.available, false);
    assert.match(String(status.reason), /not installed/);
    await tools.close();
  } finally { await fs.rm(empty, { recursive: true, force: true }); }
});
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
  const added = presets.savePresetFrom(doc, presets.CUSTOM, { name: 'Mine' });
  assert.deepEqual(added.document.presets.find(p => p.id === added.id).cards, doc.custom.cards);
  assert.deepEqual(presets.resetPresets(doc).custom, doc.custom);
  assert.throws(() => presets.validatePresets({ ...doc, custom: { cards: ['bad topic'] } }), /custom/);
});
