// The real menu adapter over the real page settings (run-settings-state.js), replacing only the DOM menu at the import
// boundary and the panel behind `request` by its documented rules: every write names the revision it was made from.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createRunSettings, runFieldValues } from '../ui/shared/models/run-settings-state.ts';
import { matchingPortablePreset } from '../ui/shared/models/portable-run-adapter.ts';

const file = new URL('../ui/features/apps/run-presets.js', import.meta.url);
const menu = 'data:text/javascript,' + encodeURIComponent(`export function mountPresetMenu(slot, options) {
  slot.options = options; return { refresh() { slot.refreshed = (slot.refreshed ?? 0) + 1; }, close() { slot.closed = true; }, dispose() { slot.disposed = true; } };
}`);
const source = (await readFile(file, 'utf8')).replace(/from '(\.{1,2}\/[^']+)'/g, (_, specifier) => `from '${specifier === '../shell/preset-menu.js' ? menu : new URL(specifier, file).href}'`);
const { mountRunPresets, runPresetNameProblem } = await import('data:text/javascript,' + encodeURIComponent(source));
const clone = (value: any) => structuredClone(value);
const stale = () => Object.assign(new Error('changed elsewhere'), { status: 409 });

/** One app on one platform, with that platform's library. Another platform's presets are never served to it. */
function fixture(platform: string, { presets = [{ id: 'a', name: 'A', values: { general: { fullscreen: true } } }, { id: 'b', name: 'B', values: { general: { fullscreen: false } } }] as any[], values = { general: { fullscreen: true } } as any } = {}) {
  const trace: any[] = [], slot: any = {};
  let work = 1, library = 1, made = 0, locked = false, previous: string | undefined;
  const view = () => {
    const preset = matchingPortablePreset(presets, values, previous, null);
    return clone({ platform, values, presets, previousPresetId: previous, libraryRevision: `lib${library}`, workingRevision: `w${work}`, receipt: { platform, revision: `r${work}.${library}` }, choice: preset ? { kind: 'preset', id: preset.id, name: preset.name } : { kind: 'custom' } });
  };
  const find = (id: string) => { const preset = presets.find(item => item.id === id); if (!preset) throw Object.assign(new Error('Run preset is missing'), { status: 404 }); return preset; };
  const hooks: { afterLibrary?: () => void; afterRead?: () => void } = {};
  const request = async (method: string, route: string, body?: any) => {
    if (method === 'GET') { const shown = view(); hooks.afterRead?.(); return shown; }
    trace.push(clone(body));
    if (route === '/api/portable-presets') {
      assert.equal(body.platform, platform);
      if (body.revision !== `lib${library}`) throw stale();
      const { edit } = body; let createdId: string | undefined;
      if (edit.action === 'add') presets = [...presets, { id: createdId = `new${++made}`, name: edit.name, values: edit.values }];
      else if (edit.action === 'overwrite') find(edit.id).values = edit.values;
      else if (edit.action === 'rename') find(edit.id).name = edit.name;
      else if (edit.action === 'delete') { find(edit.id); presets = presets.filter(item => item.id !== edit.id); }
      else presets = edit.order.map(find);
      library++; hooks.afterLibrary?.(); return clone({ createdId, revision: `lib${library}` });
    }
    if (body.revision !== `w${work}` || body.action === 'apply' && body.libraryRevision !== `lib${library}`) throw stale();
    if (route.endsWith('/portable-run/overlay')) values = { ...values, debug: { ...values.debug, overlay: body.enabled } };
    else if (body.action === 'apply') { values = clone(find(body.presetId).values); previous = body.presetId; }
    else if (body.action === 'clear') { values = {}; previous = undefined; } else values = body.values;
    work++; return view();
  };
  const settings = createRunSettings({ request, route: (id: string) => `/api/projects/${id}`, changed: () => {} });
  let after = 0;
  const mounted = mountRunPresets(slot, { projectId: 'app', settings, onError: () => {}, after: () => { after++; }, locked: () => locked });
  return { trace, slot, settings, mounted, saved: () => clone(values), list: () => clone(presets), after: () => after, lock: () => { locked = true; },
    show: () => slot.options.load(), mutate: async (operation: string, args: any, state?: any) => slot.options.mutate(operation, args, state ?? await slot.options.load()),
    elsewhere: (edit: () => void) => { edit(); library++; }, hooks,
    /** Another client writes the app's values. */
    writeElsewhere: (next: any) => { values = clone(next); previous = undefined; work++; } };
}
const HEADSET = [{ id: 'both', name: 'Both', values: { general: { inputs: ['hand', 'controller'], handRay: true } } }, { id: 'hands', name: 'Hands', values: { general: { inputs: ['hand'] } } }];

for (const platform of ['desktop', 'browser']) test(`${platform}: the list, the one in use, selecting and resetting`, async () => {
  const f = fixture(platform);
  const shown = await f.show();
  assert.deepEqual([shown.presets.map((p: any) => p.id), shown.revision, shown.selected], [['a', 'b'], 'lib1', 'a']);
  assert.equal((await f.mutate('select', { id: 'b' })).selected, 'b');
  assert.deepEqual(f.trace, [{ action: 'apply', platform, revision: 'w1', presetId: 'b', libraryRevision: 'lib1' }], 'a preset is applied by its id and the two revisions, never by values');
  f.trace.length = 0; await f.slot.options.reset();
  assert.deepEqual(f.trace, [{ action: 'clear', platform, revision: 'w2' }]);
  assert.equal((await f.show()).selected, '~custom'); assert.deepEqual(f.saved(), {});
  assert.equal(f.after(), 2);
});

test('saving makes a new preset of the values shown, and only a deliberate save overwrites one', async () => {
  const f = fixture('desktop');
  await f.settings.edit('app', (view: any) => runFieldValues(view, 'inputs', ['mouse']));
  assert.deepEqual(f.list()[0].values, { general: { fullscreen: true } }, 'editing a value changes no preset');
  assert.equal((await f.show()).selected, '~custom');
  f.trace.length = 0;
  const values = { general: { fullscreen: true, inputs: ['mouse'] } };
  assert.equal((await f.mutate('save', { name: 'New' })).selected, 'new1');
  assert.deepEqual(f.trace, [{ platform: 'desktop', revision: 'lib1', edit: { action: 'add', name: 'New', values } }], 'the saved values are already the ones in use');
  await f.mutate('save', { id: 'b' });
  assert.deepEqual(f.list().find((p: any) => p.id === 'b').values, values);
  assert.equal((await f.show()).selected, 'b', 'of two equal presets the one just saved is in use');
});

test('duplicating, renaming and reordering leave the app\'s values alone', async () => {
  const f = fixture('desktop');
  assert.equal((await f.mutate('duplicate', { id: 'b', name: 'Copy' })).selected, 'a');
  await f.mutate('rename', { id: 'b', name: 'Renamed' });
  await f.mutate('reorder', { id: 'new1', index: 0, order: ['new1', 'a', 'b'] });
  assert.deepEqual(f.list().map((p: any) => p.name), ['Copy', 'A', 'Renamed']);
  assert.ok(f.trace.every(body => body.edit), 'only the library was written');
  assert.deepEqual(f.saved(), { general: { fullscreen: true } });
});

test('deleting the preset in use keeps its values as Custom', async () => {
  const f = fixture('desktop');
  const left = await f.mutate('delete', { id: 'a' });
  assert.deepEqual([left.presets.map((p: any) => p.id), left.selected], [['b'], '~custom']);
  assert.deepEqual(f.saved(), { general: { fullscreen: true } });
});

test('a list that changed since it was shown is refused, for applying and for saving, and nothing is applied', async () => {
  const f = fixture('desktop'), shown = await f.show();
  f.elsewhere(() => { f.slot.seen = true; });
  await assert.rejects(f.mutate('select', { id: 'b' }, shown), { status: 409 });
  await assert.rejects(f.mutate('save', { id: 'a' }, shown), { status: 409 });
  assert.deepEqual(f.saved(), { general: { fullscreen: true } });
  assert.equal((await f.show()).revision, 'lib2', 'the new list shows');
  assert.equal((await f.mutate('select', { id: 'b' })).selected, 'b');
});

test('a preset that is not in the list is refused before anything is sent', async () => {
  const f = fixture('desktop');
  await assert.rejects(f.mutate('select', { id: 'gone' }), /^Error: Run preset is missing$/);
  await assert.rejects(f.mutate('save', { id: 'gone' }), /^Error: Run preset is missing$/);
  assert.deepEqual(f.trace, []);
});

test('while the app runs its values stay: a preset can be saved, not applied or reset', async () => {
  const f = fixture('desktop'); await f.show(); f.lock();
  await assert.rejects(f.mutate('select', { id: 'b' }), /Stop the app/);
  await assert.rejects(f.slot.options.reset(), /Stop the app/);
  assert.deepEqual(f.trace, []);
  await f.mutate('save', { name: 'While running' });
  assert.equal(f.trace.length, 1);
});

test('Headset inputs switch off and on again without losing the ray choice saved beside them', async () => {
  const f = fixture('headset', { presets: clone(HEADSET), values: clone(HEADSET[0].values) });
  assert.equal((await f.show()).selected, 'both');
  for (const inputs of [['hand'], ['controller'], [], ['hand', 'controller']]) {
    await f.settings.edit('app', (view: any) => runFieldValues(view, 'inputs', inputs));
    assert.deepEqual(f.saved(), { general: { inputs, handRay: true } });
  }
  assert.equal((await f.show()).selected, 'both', 'the same values again are the same preset again');
});

test('the menu redraws, closes and goes away with its page', () => {
  const f = fixture('desktop');
  f.mounted.refresh(); f.mounted.close(); f.mounted.dispose();
  assert.deepEqual([f.slot.refreshed, f.slot.closed, f.slot.disposed], [2, true, true]);
});

test('the menu refuses a name without a visible character before anything is sent', () => {
  const { slot } = fixture('browser');
  assert.equal(slot.options.nameProblem, runPresetNameProblem);
  for (const name of ['\u200b', '\u200d\u200c', '\u00a0', '\u0301']) assert.match(runPresetNameProblem(name), /visible character/, JSON.stringify(name));
  for (const name of ['A', '\u200bWall', 'Ü']) assert.equal(runPresetNameProblem(name), null, name);
});

test('the icon needs current-platform data and is locked while the app runs', async () => {
  const f = fixture('desktop');
  assert.match(f.slot.options.disabledReason(), /not available yet/);
  await f.show();
  assert.equal(f.slot.options.disabledReason(), null);
  f.lock(); assert.equal(f.slot.options.disabledReason(), 'Stop the app to change its Run presets');
});
test('after Save, a queued change of the values skips the Apply, the Debug overlay switch included', async () => {
  let f = fixture('desktop'); await f.show();
  // Each write is queued while the Save's library write is under way, so it is still pending when the Save decides on its Apply.
  let switched: Promise<unknown> = Promise.resolve();
  f.hooks.afterLibrary = () => { f.hooks.afterLibrary = undefined; switched = f.settings.overlay('app', true); };
  await f.mutate('save', { name: 'Mine' }); await switched;
  assert.deepEqual(f.trace.map((body: any) => body.action ?? (body.edit ? `library:${body.edit.action}` : 'overlay')), ['library:add', 'overlay'], 'the switch wins and nothing undoes it');
  assert.equal(f.trace[1].revision, 'w1', 'fenced by the working revision like any write of the values');
  assert.deepEqual(f.saved(), { general: { fullscreen: true }, debug: { overlay: true } });
  f = fixture('desktop'); await f.show();
  const edited = { general: { fullscreen: true, perspective: true } };
  let edit: Promise<unknown> = Promise.resolve();
  f.hooks.afterLibrary = () => { f.hooks.afterLibrary = undefined; edit = f.settings.edit('app', () => edited); };
  await f.mutate('save', { name: 'Mine' }); await edit;
  assert.deepEqual(f.trace.map((body: any) => body.action ?? `library:${body.edit.action}`), ['library:add', 'write'], 'the queued edit wins and nothing undoes it');
  assert.deepEqual(f.saved(), edited);
});
test('another client\'s write between Save and its Apply makes the fenced Apply stale, which is ignored and undoes nothing', async () => {
  const f = fixture('desktop'); await f.show();
  const theirs = { general: { fullscreen: false, perspective: true } };
  // The Save lands and the page reads its view; right after that read another client writes the app's values.
  f.hooks.afterLibrary = () => { f.hooks.afterLibrary = undefined; f.hooks.afterRead = () => { f.hooks.afterRead = undefined; f.writeElsewhere(theirs); }; };
  const shown = await f.mutate('save', { name: 'Mine' });
  const apply = f.trace.find((body: any) => body.action === 'apply');
  assert.ok(apply, 'the Apply was sent'); assert.equal(apply.revision, 'w1', 'fenced by the working revision read with the Save');
  assert.deepEqual(f.saved(), theirs, 'the other client\'s values stay');
  assert.notEqual(shown.selected, 'new1');
  assert.equal(f.list().at(-1).name, 'Mine', 'the preset itself was saved');
});
