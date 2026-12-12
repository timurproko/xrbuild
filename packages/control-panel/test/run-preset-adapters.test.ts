// Exercise the real transport/menu adapter, replacing only its DOM menu at the import boundary. File IO belongs in
// this ordinary Node suite, not test:run-model. The literal expectations were run against main before consumer edits.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { BASELINE_HEADSET_COPY, BASELINE_PRESET_LIFECYCLE, BASELINE_PRESET_ORDER } from './fixtures/run-model-baseline.ts';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';

const file = new URL('../ui/run-presets.js', import.meta.url);
const menu = 'data:text/javascript,' + encodeURIComponent(`export function mountPresetMenu(slot, options) {
  slot.options = options; return { refresh() { slot.refreshed = (slot.refreshed ?? 0) + 1; }, close() { slot.closed = true; }, dispose() { slot.disposed = true; } };
}`);
const source = (await readFile(file, 'utf8')).replace(/from '(\.\/[^']+)'/g, (_, specifier) => `from '${specifier === './preset-menu.js' ? menu : new URL(specifier, file).href}'`);
const { mountRunPresets, runPresetStore, runPresetKind } = await import('data:text/javascript,' + encodeURIComponent(source));
const registry = headsetRegistry();
const clone = (value: any) => structuredClone(value);

function fixture(row: any, presets: any[] = [row.record]) {
  const trace: any[] = [], slot: any = {};
  let chosen = row.chosen, current = clone(row.values), reply: any, fail: Error | undefined, applyError: Error | undefined;
  const store = runPresetStore({ api: async (...args: any[]) => { trace.push(['request', ...args]); if (fail) throw fail; return clone(reply); } });
  store.set({ presets: clone(presets), revision: 'store-revision' });
  const mounted = mountRunPresets(slot, { store, registry: () => registry,
    current: () => current, chosen: () => chosen,
    choose: (id: string) => { trace.push(['choose', id]); chosen = id; },
    apply: async (values: any) => { trace.push(['apply', clone(values)]); if (applyError) throw applyError; current = clone(values); },
    defaults: () => clone(row.defaults), runDefaults: () => row.runDefaults, compatible: (p: any) => runPresetKind(p, registry) === row.kind,
  });
  return { trace, slot, store, mounted, view: () => slot.options.load(),
    mutate: (operation: string, args: any, revision = 'menu-revision') => slot.options.mutate(operation, args, { revision }),
    reply: (presets: any[], extra = {}) => { reply = { presets: clone(presets), revision: 'next', ...extra }; },
    fail: (error: Error) => { fail = error; }, failApply: (error: Error) => { applyError = error; },
    chosen: () => chosen, current: () => clone(current), edit: (values: any) => { current = clone(values); },
  };
}

for (const row of BASELINE_PRESET_LIFECYCLE) {
  test(`baseline adapter ${row.kind}: selected, Custom, select and reset`, async () => {
    const f = fixture(row);
    assert.deepEqual(await f.view(), { presets: [row.record], revision: 'store-revision', selected: row.chosen });
    f.edit(row.defaults);
    assert.equal((await f.view()).selected, '~custom');
    assert.equal((await f.mutate('select', { id: row.chosen })).selected, row.chosen);
    assert.deepEqual(f.trace, [['choose', row.chosen], ['apply', row.values]]);
    f.trace.length = 0;
    await f.slot.options.reset();
    assert.deepEqual(f.trace, [['choose', ''], ['apply', row.defaults]]);
    assert.equal((await f.view()).selected, '~custom');
    f.mounted.dispose();
  });

  test(`baseline adapter ${row.kind}: create and overwrite choose only after the request`, async () => {
    const f = fixture(row), added = { ...row.record, id: 'new', name: 'New' };
    f.reply([row.record, added], { id: 'new' });
    assert.equal((await f.mutate('save', { name: 'New' })).selected, 'new');
    assert.deepEqual(f.trace, [['request', 'POST', '', { name: 'New', values: row.values, revision: 'menu-revision' }], ['choose', 'new']]);
    f.trace.length = 0;
    f.reply([row.record, added]);
    assert.equal((await f.mutate('save', { id: row.chosen })).selected, row.chosen);
    assert.deepEqual(f.trace, [['request', 'PUT', `/${row.chosen}/values`, { values: row.values, revision: 'menu-revision' }], ['choose', row.chosen]]);
    f.mounted.dispose();
  });

  test(`baseline adapter ${row.kind}: duplicate and rename do not apply or choose`, async () => {
    const f = fixture(row), copy = { ...row.record, id: 'copy', name: 'Copy' };
    f.edit(row.defaults); f.reply([row.record, copy]);
    assert.equal((await f.mutate('duplicate', { id: row.chosen, name: 'Copy' })).selected, '~custom');
    assert.deepEqual(f.trace, [['request', 'POST', '', { name: 'Copy', values: row.values, revision: 'menu-revision' }]]);
    f.trace.length = 0; f.reply([{ ...row.record, name: 'Renamed' }, copy]);
    await f.mutate('rename', { id: row.chosen, name: 'Renamed' });
    assert.deepEqual(f.trace, [['request', 'PATCH', `/${row.chosen}`, { name: 'Renamed', revision: 'menu-revision' }]]);
    assert.equal(f.chosen(), row.chosen);
    f.mounted.dispose();
  });

  test(`baseline adapter ${row.kind}: delete the selected last preset keeps values as Custom`, async () => {
    const f = fixture(row); f.reply([]);
    assert.deepEqual(await f.mutate('delete', { id: row.chosen }), { presets: [], revision: 'next', selected: '~custom' });
    assert.deepEqual(f.trace, [['request', 'DELETE', `/${row.chosen}`, { revision: 'menu-revision' }]]);
    assert.equal(f.chosen(), row.chosen, 'the remembered origin is not cleared by deletion');
    assert.deepEqual(f.current(), row.values);
    f.mounted.dispose();
  });

  test(`baseline adapter ${row.kind}: apply failure keeps choice timing and request failure never chooses`, async () => {
    const f = fixture(row), error = new Error('refused');
    f.edit(row.defaults); f.failApply(error);
    await assert.rejects(f.mutate('select', { id: row.chosen }), error);
    assert.deepEqual(f.trace, [['choose', row.chosen], ['apply', row.values]]);
    assert.deepEqual(f.current(), row.defaults);
    assert.equal((await f.view()).selected, '~custom');
    f.trace.length = 0; f.fail(error);
    await assert.rejects(f.mutate('save', { name: 'New' }), error);
    assert.deepEqual(f.trace, [['request', 'POST', '', { name: 'New', values: row.defaults, revision: 'menu-revision' }]]);
    assert.equal(f.store.get().revision, 'store-revision');
    f.mounted.dispose();
  });
}

test('baseline adapter: Duplicate preserves old-valid Headset host fields', async () => {
  const f = fixture({ ...BASELINE_PRESET_LIFECYCLE[2], record: BASELINE_HEADSET_COPY.record });
  f.reply([BASELINE_HEADSET_COPY.record]);
  await f.mutate('duplicate', { id: 'old-vr', name: 'Copy' });
  assert.deepEqual(f.trace, [['request', 'POST', '', { name: 'Copy', values: BASELINE_HEADSET_COPY.values, revision: 'menu-revision' }]]);
  f.mounted.dispose();
});

test('baseline adapter: reorder moves only the listed platform and preserves unavailable owners', async () => {
  const f = fixture(BASELINE_PRESET_LIFECYCLE[0], clone(BASELINE_PRESET_ORDER.records));
  f.reply([]);
  await f.mutate('reorder', { id: 'd3', index: 0 });
  assert.deepEqual(f.trace, [['request', 'PUT', '/order', { order: BASELINE_PRESET_ORDER.moved, revision: 'menu-revision' }]]);
  f.mounted.dispose();
});

test('baseline adapter: a missing selected record refuses without choose/apply/request', async () => {
  const f = fixture(BASELINE_PRESET_LIFECYCLE[0]);
  await assert.rejects(f.mutate('select', { id: 'gone' }), /^Error: Run preset is missing$/);
  assert.deepEqual(f.trace, []);
  f.mounted.dispose();
});

test('a stale platform menu still chooses before the application boundary refuses its old list', async () => {
  const desktop = BASELINE_PRESET_LIFECYCLE[0], browser = BASELINE_PRESET_LIFECYCLE[1];
  const f = fixture(desktop, [desktop.record, browser.record]);
  const error = new Error('Choose a Run preset for the selected platform'); f.failApply(error);
  await assert.rejects(f.mutate('select', { id: browser.chosen }), error);
  assert.deepEqual(f.trace, [['choose', browser.chosen], ['apply', browser.values]]);
  assert.equal((await f.view()).selected, '~custom');
  assert.deepEqual(f.current(), desktop.values);
  f.mounted.dispose();
});

test('store coalesces reads and menu subscription is disposed without changing transport', async () => {
  let resolve!: (value: any) => void, calls = 0;
  const store = runPresetStore({ api: () => { calls++; return new Promise(r => resolve = r); } });
  const a = store.ensure(), b = store.reload();
  const value = { presets: [], revision: 'r' };
  resolve(value); assert.equal(await a, value); assert.equal(await b, value); assert.equal(calls, 1);
  assert.equal(await store.ensure(), value); assert.equal(calls, 1);
  const slot: any = {}, mounted = mountRunPresets(slot, { store, registry: () => registry, current: () => BASELINE_PRESET_LIFECYCLE[0].values, chosen: () => '', choose() {}, apply() {}, defaults() {} });
  const reload = store.reload(); resolve(value); await reload;
  assert.equal(slot.refreshed, 1);
  mounted.close(); assert.equal(slot.closed, true); mounted.dispose(); assert.equal(slot.disposed, true);
  const again = store.reload(); resolve(value); await again;
  assert.equal(slot.refreshed, 1, 'disposed menus no longer refresh');
});
