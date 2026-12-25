import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SettingsWriter } from '../ui/services/settings-writer.js';

const clone = <T>(value: T): T => structuredClone(value);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
test('serializes rapid choices, preserves unrelated fields and advances authoritative revisions', async () => {
  let current = { manifest: { name: 'Demo', inputs: [] as string[], display: 'desktop' }, manifestRevision: '0' };
  let release!: () => void, entered!: () => void;
  const started = new Promise<void>(r => entered = r), gate = new Promise<void>(r => release = r);
  let writes = 0, concurrent = 0, max = 0;
  const writer = new SettingsWriter({ read: async () => clone(current), write: async (_id: string, manifest: any, revision: any) => {
    max = Math.max(max, ++concurrent); writes++;
    if (writes === 1) { entered(); await gate; }
    assert.equal(revision.manifestRevision, current.manifestRevision);
    current = { manifest: clone(manifest), manifestRevision: String(writes) }; concurrent--; return clone(current);
  } });
  const base = clone(current.manifest);
  const first = writer.enqueue('bundled:demo', base, { ...base, inputs: ['mouse'] });
  await started;
  writer.enqueue('bundled:demo', base, { ...base, inputs: ['mouse', 'keyboard'] });
  writer.enqueue('bundled:demo', base, { ...base, display: 'panel' });
  release(); await first;
  assert.deepEqual(current.manifest.inputs, ['mouse', 'keyboard']); assert.equal(current.manifest.display, 'panel');
  assert.equal(current.manifest.name, 'Demo'); assert.equal(max, 1); assert.equal(writer.entry('bundled:demo').error, null);
});

test('rebases only classified stale revisions; same-field conflicts stay pending for explicit retry or reload', async () => {
  let current: any = { manifest: { name: 'External name', inputs: [], plugins: { tracker: { unrelated: 5 } } }, manifestRevision: '1' };
  let calls = 0;
  const writer = new SettingsWriter({ read: async () => clone(current), write: async (_id: string, manifest: any) => {
    if (++calls === 1) { current.manifest.description = 'Another editor'; throw { status: 409, data: { details: { stale: 'manifest' } } }; }
    current = { manifest, manifestRevision: String(calls) }; return clone(current);
  } });
  await writer.enqueue('demo', { name: 'Old name', inputs: [], plugins: {} }, { name: 'Old name', inputs: ['mouse'], plugins: { tracker: { quality: 2 } } });
  assert.equal(current.manifest.name, 'External name'); assert.equal(current.manifest.description, 'Another editor');
  assert.deepEqual(current.manifest.plugins.tracker, { unrelated: 5, quality: 2 });
  const before = clone(current.manifest); current.manifest.inputs = ['keyboard'];
  await writer.enqueue('demo', before, { ...before, inputs: ['replay'] });
  assert.match(writer.entry('demo').error.message, /another editor/);
  assert.deepEqual(current.manifest.inputs, ['keyboard']); assert.deepEqual(writer.overlay('demo', current.manifest).inputs, ['replay']);
  await writer.retry('demo'); assert.deepEqual(current.manifest.inputs, ['replay']);
  current.manifest.inputs = ['simulated'];
  await writer.enqueue('demo', { ...current.manifest, inputs: [] }, { ...current.manifest, inputs: ['mouse'] });
  writer.discard('demo'); assert.deepEqual(writer.overlay('demo', current.manifest).inputs, ['simulated']);
});

test('pending overlay survives refresh and completion never leaks into another selected project', async () => {
  let release!: () => void;
  const gate = new Promise<void>(r => release = r), saved: string[] = [];
  const writer = new SettingsWriter({ read: async () => ({ manifest: { inputs: [], name: 'Authoritative' } }), write: async (_id: string, manifest: any) => { await gate; return { manifest }; }, saved: (id: string) => saved.push(id) });
  const pending = writer.enqueue('original', { inputs: [] }, { inputs: ['mouse'] });
  assert.deepEqual(writer.overlay('original', { name: 'SSE refresh', inputs: [] }), { name: 'SSE refresh', inputs: ['mouse'] });
  assert.deepEqual(writer.overlay('selected-next', { inputs: [] }), { inputs: [] });
  release(); await pending; assert.deepEqual(saved, ['original']);
});

test('busy, schema, validation and consent failures are not stale-retried; projects stay isolated', async () => {
  for (const error of [{ status: 409, data: { details: { needsConfirm: 'publication-route' } } }, { status: 409 }, { status: 400 }]) {
    let writes = 0;
    const writer = new SettingsWriter({ read: async () => ({ manifest: { inputs: [] } }), write: async () => { writes++; throw error; } });
    await writer.enqueue('one', { inputs: [] }, { inputs: ['mouse'] });
    assert.equal(writes, 1); assert.equal(writer.entry('one').error, error);
    assert.deepEqual(writer.overlay('two', { inputs: [] }), { inputs: [] });
  }
});
test('an edit replaces queued edits of its parent or child paths, so quick on/off/on of a last default ends on', async () => {
  let current = { manifest: { name: 'Demo' } as any, manifestRevision: '0' };
  let release!: () => void, entered!: () => void;
  const started = new Promise<void>(r => entered = r), gate = new Promise<void>(r => release = r);
  let writes = 0;
  const writer = new SettingsWriter({ read: async () => clone(current), write: async (_id: string, manifest: any) => {
    if (++writes === 1) { entered(); await gate; }
    current = { manifest: clone(manifest), manifestRevision: String(writes) }; return clone(current);
  } });
  const off = { name: 'Demo' }, on = { name: 'Demo', headset: { handRay: true } };
  let shown: any = off;
  const press = (next: any) => { const saving = writer.enqueue('bundled:demo', shown, next); shown = writer.overlay('bundled:demo', current.manifest); return saving; };
  const first = press(on); await started;
  assert.deepEqual(shown, on);
  press(off); assert.deepEqual(shown, off, 'off removes the whole object');
  press(on); assert.deepEqual(shown, on, 'on again is not undone by the queued removal');
  press(off); press(on);
  release(); await first; await writer.entry('bundled:demo')?.running;
  assert.deepEqual(current.manifest, on, 'the last press is saved'); assert.equal(writer.entry('bundled:demo').error, null);
  // Pressed while a write is in flight, against the value that write is saving: the last press still wins.
  for (let round = 0; round < 3; round++) {
    const last = shown, flip = equal(shown, on) ? off : on;
    let hold!: () => void; const held = new Promise<void>(r => hold = r); let inFlight!: () => void; const sent = new Promise<void>(r => inFlight = r);
    const write = writer.write; writer.write = async (...args: any[]) => { inFlight(); await held; writer.write = write; return write(...args); };
    const saving = press(flip); await sent;
    press(last); hold(); await saving; await writer.entry('bundled:demo')?.running;
    assert.deepEqual(current.manifest, last); assert.deepEqual(shown, last); assert.equal(writer.entry('bundled:demo').error, null);
  }
});

test('a queued parent removal merged with a later child edit keeps the sibling change (Controllers on, then Hand ray on)', async () => {
  let current = { manifest: { name: 'Before', headset: { controllers: false } } as any, manifestRevision: '0' };
  let release!: () => void, entered!: () => void;
  const started = new Promise<void>(r => entered = r), gate = new Promise<void>(r => release = r);
  let writes = 0;
  const writer = new SettingsWriter({ read: async () => clone(current), write: async (_id: string, manifest: any) => {
    if (++writes === 1) { entered(); await gate; }
    current = { manifest: clone(manifest), manifestRevision: String(writes) }; return clone(current);
  } });
  const first = writer.enqueue('app', current.manifest, { ...clone(current.manifest), name: 'After' });
  await started;
  let shown = writer.overlay('app', current.manifest);
  writer.enqueue('app', shown, { ...clone(shown), headset: undefined });   // Controllers on: the last default removes the object
  shown = writer.overlay('app', current.manifest);
  writer.enqueue('app', shown, { ...clone(shown), headset: { handRay: true } });   // then Hand ray on
  assert.deepEqual(writer.overlay('app', current.manifest), { name: 'After', headset: { handRay: true } });
  release(); await first; await writer.entry('app')?.running;
  assert.deepEqual(current.manifest, { name: 'After', headset: { handRay: true } }, 'Controllers stay on');
  assert.equal(writer.entry('app').error, null);
});

// Migrated verbatim case name from settings-writer-cross-field-browser.test.ts. The real writer consumes
// settings-save-state.js; run-switch-instant-browser retains the page-to-writer wiring smoke.
test('changing Controllers while a Hand ray write is held keeps both last choices', async () => {
  let current = { manifest: { name: 'Demo', headset: { controllers: false } } as any, manifestRevision: '0' };
  let release!: () => void, entered!: () => void, writes = 0;
  const started = new Promise<void>(resolve => entered = resolve), held = new Promise<void>(resolve => release = resolve);
  const writer = new SettingsWriter({ read: async () => clone(current), write: async (_id: string, manifest: any) => {
    if (++writes === 1) { entered(); await held; }
    current = { manifest: clone(manifest), manifestRevision: String(writes) };
    return clone(current);
  } });
  const base = clone(current.manifest);
  const first = writer.enqueue('app', base, { name: 'Demo', headset: { controllers: false, handRay: true } });
  await started;
  let shown = writer.overlay('app', current.manifest);
  writer.enqueue('app', shown, { name: 'Demo', headset: { controllers: false } }); // Hand ray off
  shown = writer.overlay('app', current.manifest);
  writer.enqueue('app', shown, { name: 'Demo' }); // Controllers on removes the last nondefault flag
  shown = writer.overlay('app', current.manifest);
  writer.enqueue('app', shown, { name: 'Demo', headset: { handRay: true } });
  assert.deepEqual(writer.overlay('app', current.manifest), { name: 'Demo', headset: { handRay: true } }, 'both choices are visible while the first write is held');
  assert.deepEqual(current.manifest, base, 'nothing is confirmed until the held write completes');
  release(); await first;
  assert.notEqual(current.manifest.headset?.controllers, false, 'the last Controllers choice (on) is saved');
  assert.equal(current.manifest.headset?.handRay, true, 'the last Hand ray choice (on) is saved');
  assert.deepEqual(current.manifest, { name: 'Demo', headset: { handRay: true } });
  assert.equal(writes, 2, 'one held write and one coalesced final write');
  assert.equal(writer.entry('app').edits.size, 0);
  assert.equal(writer.entry('app').running, null);
  assert.equal(writer.entry('app').error, null);
});

test('a stale-manifest 409 is re-read and retried at most three times; a conflict names its field', async () => {
  const stale = { status: 409, data: { details: { stale: 'manifest' } } };
  let reads = 0, writes = 0;
  const writer = new SettingsWriter({ read: async () => { reads++; return { manifest: { inputs: [] } }; }, write: async () => { writes++; throw stale; } });
  await writer.enqueue('app', { inputs: [] }, { inputs: ['mouse'] });
  assert.deepEqual({ reads, writes, error: writer.entry('app').error, size: writer.entry('app').edits.size }, { reads: 3, writes: 3, error: stale, size: 1 });
  const conflicted = new SettingsWriter({ read: async () => ({ manifest: { inputs: ['keyboard'] } }), write: async () => { throw Error('not reached'); } });
  await conflicted.enqueue('app', { inputs: [] }, { inputs: ['mouse'] });
  const error = conflicted.entry('app').error;
  assert.equal(error.field, 'inputs');
  assert.equal(error.message, 'Not saved: inputs changed in another editor. Retry to apply your choice, or Reload to use saved settings.');
});

test('the entry object stays the same across transitions and running clears after the drain', async () => {
  const changed: string[] = [];
  const writer = new SettingsWriter({ read: async () => ({ manifest: { inputs: [] } }), write: async (_id: string, manifest: any) => ({ manifest }), changed: (id: string) => changed.push(id) });
  const saving = writer.enqueue('app', { inputs: [] }, { inputs: ['mouse'] });
  const entry = writer.entry('app');
  assert.ok(entry.running); await saving;
  assert.equal(writer.entry('app'), entry); assert.equal(entry.running, null); assert.equal(entry.edits.size, 0);
  assert.deepEqual(entry.base, { inputs: ['mouse'] }); assert.deepEqual(changed, ['app', 'app']);
  writer.discard('app'); assert.equal(writer.entry('app'), undefined); assert.deepEqual(changed, ['app', 'app', 'app']);
});
