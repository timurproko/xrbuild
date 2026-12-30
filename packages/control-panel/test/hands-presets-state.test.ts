import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { readHandPreset, readHandPresetsState, readSelectedHandPreset, mutateHandPresets, handPresetsList, appHandPresetsList, resolveAppHandPreset, detachHandPreset, copyIntoAppPreset } from '../src/hands-presets-state.ts';
import { readHandsState, saveHandAdjustments } from '../src/hands-state.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: test.TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'presets' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  return { core, workspace };
}
test('passive Default, stable ids, copies, missing fallback and revision conflicts', async t => {
  const { core, workspace } = await fixture(t);
  assert.equal((await readHandPresetsState(core, workspace)).selected, 'default');
  assert.equal((await readHandPreset(core, workspace)).profile.sizeFactor, 1);
  assert.deepEqual(appHandPresetsList(await readHandPresetsState(core, workspace)), []);
  assert.equal((await resolveAppHandPreset(core, workspace, {})).presetId, 'default');
  assert.equal((await resolveAppHandPreset(core, workspace, { handPreset: 'default' })).presetId, 'default');
  await assert.rejects(fs.stat(workspace), /ENOENT/);
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.2 }, (await readHandsState(core, workspace)).revision);
  const original = await fs.readFile(path.join(workspace, 'config/hands/profile.json'), 'utf8');
  let store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Showcase', revision: (await readHandPresetsState(core, workspace)).revision });
  const id = store.selected;
  assert.equal((await readHandPreset(core, workspace, id)).profile.sizeFactor, 1.2);
  await assert.rejects(mutateHandPresets(core, workspace, 'rename', id, { name: 'Stale', revision: 'stale' }), /changed/);
  store = await mutateHandPresets(core, workspace, 'rename', id, { name: 'Renamed', revision: store.revision });
  assert.equal(store.selected, id);
  for (const action of ['rename', 'delete'] as const) await assert.rejects(mutateHandPresets(core, workspace, action, 'default', { name: 'Oops', revision: store.revision }), /Default/);
  store = await mutateHandPresets(core, workspace, 'delete', id, { revision: store.revision });
  assert.equal(store.selected, 'default');
  const missing = await readHandPreset(core, workspace, id);
  assert.equal(missing.missing, true); assert.equal(missing.id, 'default'); assert.equal(missing.profile.sizeFactor, 1.2);
  // Deleting the selected preset keeps its values as Custom (the same values here, so Custom still reads 1.2).
  assert.equal((await readSelectedHandPreset(core, workspace)).profile.sizeFactor, 1.2);
  assert.notEqual(original, '');
});
test('preset order is revisioned, preserves selection and makes the first preset the app fallback', async t => {
  const {core,workspace}=await fixture(t);
  let store=await mutateHandPresets(core,workspace,'add',undefined,{name:'First',revision:(await readHandPresetsState(core,workspace)).revision});
  const first=store.selected;
  store=await mutateHandPresets(core,workspace,'add',undefined,{name:'Second',revision:store.revision});const selected=store.selected;
  const order=[first,'default',selected],before=store.revision;
  store=await mutateHandPresets(core,workspace,'reorder',undefined,{order,revision:before});
  assert.deepEqual(handPresetsList(await readHandPresetsState(core,workspace)).presets.map(p=>p.id),order);assert.equal(store.selected,selected);
  assert.equal((await resolveAppHandPreset(core,workspace,{})).presetId,first);
  assert.deepEqual(appHandPresetsList(store).map(p=>p.id),[first,selected]);
  assert.equal((await resolveAppHandPreset(core,workspace,{handPreset:'default'})).presetId,first,'legacy Default follows the visible Hands order');
  assert.equal((await resolveAppHandPreset(core,workspace,{handPreset:'p-missing'})).presetId,first);
  await assert.rejects(mutateHandPresets(core,workspace,'reorder',undefined,{order:order.toReversed(),revision:before}),/changed/);
  for(const invalid of [[first,first,selected],[first,'default'],[first,'unknown',selected]])await assert.rejects(mutateHandPresets(core,workspace,'reorder',undefined,{order:invalid,revision:store.revision}),/exactly once/);
  store=await mutateHandPresets(core,workspace,'delete',first,{revision:store.revision});assert.equal(handPresetsList(store).presets[0].id,'default');assert.equal(store.selected,selected);
  const file=path.join(workspace,'config/hands/presets.json'),bytes=await fs.readFile(file,'utf8'),legacy={handPreset:'default'};
  for(const reference of [{},legacy,{handPreset:'p-missing'}])assert.equal((await resolveAppHandPreset(core,workspace,reference)).presetId,selected,'the hidden base entry never changes the visible first-preset fallback');
  assert.equal(legacy.handPreset,'default');assert.equal(await fs.readFile(file,'utf8'),bytes,'resolution never writes preset storage');
});
test('import handles names and flattened browser values; invalid store is never replaced and Default stays usable', async t => {
  const { core, workspace } = await fixture(t);
  let store = await readHandPresetsState(core, workspace);
  store = await mutateHandPresets(core, workspace, 'import', undefined, { revision: store.revision, presets: [
    { name: 'Default', values: { adjust: { 'offsetMm.x': 12, sizeFactor: 1.1, 'appearance.opacity': .4 } } },
    { name: 'Default', values: { mesh: { layer: 'workspace:example/surface', settings: { quality: 2 } } } },
  ] });
  assert.deepEqual(store.presets.map(p => p.name), ['Default 2', 'Default 3']);
  assert.equal(store.presets[0].profile.offsetMm.x, 12); assert.equal(store.presets[0].profile.appearance.opacity, .4);
  assert.deepEqual(store.presets[1].postprocessing.selected, { owner: 'workspace:example', id: 'surface' });
  const file = path.join(workspace, 'config/hands/presets.json');
  for (const bytes of ['{broken', 'x'.repeat(512 * 1024 + 1), JSON.stringify({ version: 1, selected: 'p-missing', presets: [] })]) {
    await fs.writeFile(file, bytes);
    await assert.rejects(readHandPresetsState(core, workspace));
    await assert.rejects(mutateHandPresets(core, workspace, 'add', undefined, { revision: store.revision, name: 'New' }));
    assert.equal((await readSelectedHandPreset(core, workspace)).id, 'default');
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  }
});
test('exclusive writers, locks and unsafe records preserve the winning bytes', async t => {
  const { core, workspace } = await fixture(t);
  const state = await readHandPresetsState(core, workspace);
  const results = await Promise.allSettled(['A', 'B'].map(name => mutateHandPresets(core, workspace, 'add', undefined, { name, revision: state.revision })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const saved = await readHandPresetsState(core, workspace), file = path.join(workspace, 'config/hands/presets.json'), bytes = await fs.readFile(file);
  await fs.writeFile(`${file}.lock`, 'foreign writer');
  await assert.rejects(mutateHandPresets(core, workspace, 'rename', saved.selected, { name: 'No', revision: saved.revision }), /lock exists/);
  assert.deepEqual(await fs.readFile(file), bytes); await fs.unlink(`${file}.lock`);
  const raw = JSON.parse(bytes.toString()); raw.presets[0].profile.sizeFactor = 2;
  await fs.writeFile(file, JSON.stringify(raw));
  await assert.rejects(readHandPresetsState(core, workspace), /invalid/);
  await fs.writeFile(file, bytes); await fs.link(file, `${file}.copy`);
  await assert.rejects(readHandPresetsState(core, workspace), /link|opening/);
  assert.equal((await readSelectedHandPreset(core, workspace)).id, 'default');
  assert.deepEqual(await fs.readFile(file), bytes);
});

test('preset routes list, copy, rename, select, import and delete with stale-save protection', async t => {
  const { core, workspace } = await fixture(t), port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening'); onTeardown(t, () => app.close());
  const origin = `http://127.0.0.1:${port}`;
  const request = async (method = 'GET', suffix = '', body?: unknown) => fetch(`${origin}/api/hands/presets${suffix}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let list = await (await request()).json(); assert.deepEqual(list.presets, [{ id: 'default', name: 'Default' }]);
  let response = await request('POST', '', { name: 'Named', from: 'default', revision: list.revision }); assert.equal(response.status, 200);
  const old = list.revision; list = await response.json(); const id = list.selected;
  assert.equal((await request('PATCH', `/${id}`, { name: 'Stale', revision: old })).status, 409);
  list = await (await request('PATCH', `/${id}`, { name: 'Renamed', revision: list.revision })).json();
  assert.equal(list.presets[1].name, 'Renamed');
  list = await (await request('PUT', '/selected', { id: 'default', revision: list.revision })).json(); assert.equal(list.selected, 'default');
  list = await (await request('PUT', '/order', { order: [id, 'default'], revision: list.revision })).json();assert.equal(list.presets[0].id,id);assert.equal(list.selected,'default');
  assert.equal((await request('PUT','/order',{order:[id,id],revision:list.revision})).status,400);
  list = await (await request('POST', '/import', { presets: [{ name: 'Imported', values: {} }], revision: list.revision })).json(); assert.equal(list.presets.length, 3);
  for (const method of ['PATCH', 'DELETE']) assert.equal((await request(method, '/default', { name: 'No', revision: list.revision })).status, 400);
  list = await (await request('DELETE', `/${id}`, { revision: list.revision })).json(); assert.equal(list.presets.length, 2);
  const file = path.join(workspace, 'config/hands/presets.json'); await fs.writeFile(file, '{broken');
  assert.equal((await request()).status, 409);
  const fallback = await fetch(`${origin}/api/hands`).then(r => r.json());
  assert.equal(fallback.presetId, 'default'); assert.match(fallback.presetProblem, /invalid/);
  assert.equal(fallback.profile.sizeFactor, 1); assert.equal(await fs.readFile(file, 'utf8'), '{broken');
});
test('editing a selected preset moves to Custom and leaves the preset; Save preset overwrites it explicitly', async t => {
  const { core, workspace } = await fixture(t);
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.2 }, (await readHandsState(core, workspace)).revision);
  let store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Showcase', revision: (await readHandPresetsState(core, workspace)).revision });
  const id = store.selected;
  await assert.rejects(detachHandPreset(core, workspace, id, 'stale'), /changed/);
  const base = await detachHandPreset(core, workspace, id, store.revision);
  assert.equal((await readHandPresetsState(core, workspace)).selected, 'default');
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.5 }, base.revision);
  assert.equal((await readHandPreset(core, workspace, id)).profile.sizeFactor, 1.2);
  assert.equal((await readSelectedHandPreset(core, workspace)).profile.sizeFactor, 1.5);
  await assert.rejects(mutateHandPresets(core, workspace, 'overwrite', 'default', { revision: (await readHandPresetsState(core, workspace)).revision }), /Default/);
  store = await mutateHandPresets(core, workspace, 'overwrite', id, { revision: (await readHandPresetsState(core, workspace)).revision });
  assert.equal(store.selected, id);
  assert.equal((await readHandPreset(core, workspace, id)).profile.sizeFactor, 1.5);
  // Saving while another preset is in use copies that preset, not the stale custom values.
  await saveHandAdjustments(core, workspace, { sizeFactor: 0.7 }, (await readHandsState(core, workspace)).revision);
  store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Other', from: id, revision: (await readHandPresetsState(core, workspace)).revision });
  const other = store.selected;
  store = await mutateHandPresets(core, workspace, 'overwrite', other, { from: id, revision: store.revision });
  assert.equal((await readHandPreset(core, workspace, other)).profile.sizeFactor, 1.5);
  await assert.rejects(mutateHandPresets(core, workspace, 'overwrite', other, { from: 'p-00000000-0000-0000-0000-000000000000', revision: store.revision }), /missing/);
  // An app on `custom` reads the Custom values (the base settings); legacy Default still follows the first preset.
  const custom = await resolveAppHandPreset(core, workspace, { handPreset: 'custom' });
  assert.equal(custom.presetId, 'default'); assert.equal(custom.presetName, 'Custom'); assert.equal(custom.profile.sizeFactor, 0.7);
  assert.notEqual((await resolveAppHandPreset(core, workspace, { handPreset: 'default' })).presetId, 'default');
});

test('deleting the preset in use keeps its values as Custom, and the last preset can be deleted', async t => {
  const { core, workspace } = await fixture(t);
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.3 }, (await readHandsState(core, workspace)).revision);
  let store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Only', revision: (await readHandPresetsState(core, workspace)).revision });
  const only = store.selected;
  await saveHandAdjustments(core, workspace, { sizeFactor: 0.6 }, (await readHandsState(core, workspace)).revision);
  store = await mutateHandPresets(core, workspace, 'delete', only, { revision: (await readHandPresetsState(core, workspace)).revision });
  assert.equal(store.selected, 'default');
  assert.deepEqual(store.presets.filter(p => p.id !== 'default'), [], 'no saved preset is left');
  assert.equal((await readSelectedHandPreset(core, workspace)).profile.sizeFactor, 1.3, 'Custom holds the deleted preset values');
});

// An app's Hands dialog changes only that app: deleting its preset, its first edit, Save preset and Save as new keep
// every other app's values, the workspace's Custom values and the workspace's selected preset where they were.
test("an app keeps a deleted preset as its own Custom values; no one else's Custom values or selection move", async t => {
  const { core, workspace } = await fixture(t);
  const presets = async () => (await readHandPresetsState(core, workspace)).revision;
  const base = async () => (await readHandsState(core, workspace)).revision;
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.1 }, await base());
  let store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'App', revision: await presets() });
  const app = store.selected;
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.4 }, await base());
  store = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Work', revision: await presets() });
  const work = store.selected;
  // The workspace uses Work; its Custom values (the base settings) are 0.6, which another app on `custom` reads.
  await saveHandAdjustments(core, workspace, { sizeFactor: 0.6 }, await base());
  assert.equal((await readHandPresetsState(core, workspace)).selected, work);
  assert.equal((await resolveAppHandPreset(core, workspace, { handPreset: 'custom' })).profile.sizeFactor, 0.6);
  const untouched = async (message: string) => {
    assert.equal((await readHandPresetsState(core, workspace)).selected, work, `${message}: the workspace keeps Work`);
    assert.equal((await resolveAppHandPreset(core, workspace, { handPreset: 'custom' })).profile.sizeFactor, 0.6, `${message}: Custom values stay 0.6`);
    assert.equal((await readHandPreset(core, workspace, work)).profile.sizeFactor, 1.4, `${message}: Work is unchanged`);
    assert.deepEqual(handPresetsList(await readHandPresetsState(core, workspace)).presets.map(p => p.name).filter(name => name !== 'Default').sort(), names.sort(), `${message}: the lists show no app's own values`);
  };
  let names = ['App', 'Work'];

  // Deleting App from an app that uses it: the app keeps App's values (1.1) as its own Custom preset.
  const deleted = await mutateHandPresets(core, workspace, 'delete', app, { keepValues: true, app: 'demo', revision: await presets() });
  names = ['Work'];
  await untouched('delete');
  assert.ok(deleted.kept, 'the app gets its own Custom preset');
  const own = await resolveAppHandPreset(core, workspace, { handPreset: deleted.kept });
  assert.deepEqual([own.presetId, own.presetName, own.profile.sizeFactor], [deleted.kept, 'Custom', 1.1], "the app runs the deleted preset's values as Custom");
  await assert.rejects(mutateHandPresets(core, workspace, 'select', undefined, { id: deleted.kept, revision: await presets() }), /missing/, "the workspace cannot select an app's own values");

  // Another app's first edit of Work copies Work into that app's own preset; Work and the workspace stay.
  const other = await copyIntoAppPreset(core, workspace, work, 'other', (await readHandPreset(core, workspace, work)).state.revision);
  assert.notEqual(other, deleted.kept);
  await untouched('first edit');
  assert.equal((await readHandPreset(core, workspace, other)).profile.sizeFactor, 1.4);
  assert.equal((await readHandPreset(core, workspace, deleted.kept!)).profile.sizeFactor, 1.1, "the first app's own values stay");
  // An app on the workspace's Custom values (`custom`) editing them gets its own copy too.
  const legacy = await copyIntoAppPreset(core, workspace, 'default', 'legacy', await base());
  await untouched('first edit of Custom');
  assert.equal((await readHandPreset(core, workspace, legacy)).profile.sizeFactor, 0.6);

  // Save preset and Save as new from an app do not select anything for the workspace.
  await mutateHandPresets(core, workspace, 'overwrite', work, { from: work, app: 'demo', revision: await presets() });
  await untouched('save preset');
  const added = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Saved', from: deleted.kept, app: 'demo', revision: await presets() });
  names = ['Work', 'Saved'];
  await untouched('save as new');
  assert.equal((await readHandPreset(core, workspace, added.created!)).profile.sizeFactor, 1.1);
});

// Over HTTP, as the app's Hands dialog sends it: the first edit of the app's preset lands in the app's own Custom
// values; the saved preset, the workspace's Custom values and its selected preset stay.
test('an edit from an app’s Hands dialog lands in that app’s own Custom values', async t => {
  const { core, workspace } = await fixture(t), port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening'); onTeardown(t, () => app.close());
  const origin = `http://127.0.0.1:${port}`;
  await saveHandAdjustments(core, workspace, { sizeFactor: 1.2 }, (await readHandsState(core, workspace)).revision);
  const work = (await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Work', revision: (await readHandPresetsState(core, workspace)).revision })).selected;
  await saveHandAdjustments(core, workspace, { sizeFactor: 0.6 }, (await readHandsState(core, workspace)).revision);
  const edit = async (presetId: string, sizeFactor: number) => {
    const state = await (await fetch(`${origin}/api/hands?presetId=${presetId}`)).json();
    const response = await fetch(`${origin}/api/hands/apply`, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-ds-preset-edit': 'custom', 'x-ds-preset-app': encodeURIComponent('bundled:demo') },
      body: JSON.stringify({ presetId, revision: state.revision, registryRevision: state.registryRevision, profile: { sizeFactor } }) });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).presetId as string;
  };
  const own = await edit(work, 0.9);
  assert.notEqual(own, work, 'the edit moved to the app’s own values');
  assert.equal(await edit(own, 0.95), own, 'later edits stay in them');
  assert.equal((await readHandPreset(core, workspace, own)).profile.sizeFactor, 0.95);
  assert.equal((await readHandPreset(core, workspace, work)).profile.sizeFactor, 1.2, 'Work is unchanged');
  assert.equal((await readHandPresetsState(core, workspace)).selected, work, 'the workspace keeps Work');
  assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, 0.6, 'the workspace’s Custom values stay');
  assert.deepEqual((await (await fetch(`${origin}/api/hands/presets`)).json()).presets.map((p: { name: string }) => p.name), ['Default', 'Work'], 'no list shows the app’s own values');
});

// Apps' own Custom values are in no list, so they are in no order and count toward no preset cap: reordering from the
// visible list works after an app's first edit, and an app's first edit works with the workspace at its cap.
test("apps' own Custom values stay out of the order and the preset cap", async t => {
  const { core, workspace } = await fixture(t);
  const revision = async () => (await readHandPresetsState(core, workspace)).revision;
  const a = (await mutateHandPresets(core, workspace, 'add', undefined, { name: 'A', revision: await revision() })).selected;
  const b = (await mutateHandPresets(core, workspace, 'add', undefined, { name: 'B', revision: await revision() })).selected;
  const own = await copyIntoAppPreset(core, workspace, a, 'demo', (await readHandPreset(core, workspace, a)).state.revision);
  const visible = handPresetsList(await readHandPresetsState(core, workspace)).presets.map(p => p.id);
  assert.deepEqual(visible, ['default', a, b]);
  const reordered = await mutateHandPresets(core, workspace, 'reorder', undefined, { order: ['default', b, a], revision: await revision() });
  assert.deepEqual(handPresetsList(reordered).presets.map(p => p.id), ['default', b, a], 'the visible list reorders');
  await assert.rejects(mutateHandPresets(core, workspace, 'reorder', undefined, { order: ['default', b, a, own], revision: await revision() }), /exactly once/, "an app's own values are not in the order");
  assert.equal((await readHandPreset(core, workspace, own)).profile.sizeFactor, (await readHandPreset(core, workspace, a)).profile.sizeFactor, "the app's own values stay");
  // The cap: 100 listed presets, then an app's first edit and a Delete that keeps values still work.
  for (let i = 0; i < 98; i++) await mutateHandPresets(core, workspace, 'add', undefined, { name: `P${i}`, revision: await revision() });
  await assert.rejects(mutateHandPresets(core, workspace, 'add', undefined, { name: 'One too many', revision: await revision() }), 'the workspace keeps its cap of 100');
  const second = await copyIntoAppPreset(core, workspace, b, 'other', (await readHandPreset(core, workspace, b)).state.revision);
  const kept = await mutateHandPresets(core, workspace, 'delete', a, { keepValues: true, app: 'third', revision: await revision() });
  assert.ok(second && kept.kept, 'apps get their own values with the workspace at its cap');
  assert.equal(handPresetsList(await readHandPresetsState(core, workspace)).presets.length, 100, 'Default and 99 listed presets');
});

// A project shows Custom only for its own values; a copied manifest pointing at another app's values does not. Hand
// availability answers for an app's own values too.
test("apps' own Custom values show as Custom wherever a manifest points at them; availability covers them", async t => {
  const f = await componentSettingsFixture(t);
  const revision = async () => (await readHandPresetsState(f.core, f.workspace)).revision;
  const work = (await mutateHandPresets(f.core, f.workspace, 'add', undefined, { name: 'Work', revision: await revision() })).selected;
  const p = await f.get();
  const mine = await copyIntoAppPreset(f.core, f.workspace, work, p.id, (await readHandPreset(f.core, f.workspace, work)).state.revision);
  const theirs = await copyIntoAppPreset(f.core, f.workspace, work, 'someone-else', (await readHandPreset(f.core, f.workspace, work)).state.revision);
  const custom = async (handPreset: string) => {
    const current = await f.get();
    const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(current.id)}/manifest`, { manifest: { ...current.manifest, handPreset }, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    return (await f.get()).handCustomPreset;
  };
  assert.equal(await custom(mine), mine, 'its own values are its Custom values');
  assert.equal(await custom(theirs), theirs, "another app's own values, which a run would use, show as Custom too");
  const plugins = (await f.request('GET', '/api/plugins')).json;
  assert.ok(plugins.handAvailability[mine] && plugins.handAvailability[theirs], "availability answers for apps' own values");
});

// A manifest can point at another app's own Custom values (a copied app, an edited file). Runs, previews and packages
// resolve that owned preset, so Settings shows it as Custom too: both agree on which values the app uses.
test('Settings and runs agree on a manifest that points at another app\'s own Custom values', async t => {
  const f = await componentSettingsFixture(t);
  const revision = async () => (await readHandPresetsState(f.core, f.workspace)).revision;
  const work = (await mutateHandPresets(f.core, f.workspace, 'add', undefined, { name: 'Work', revision: await revision() })).selected;
  const theirs = await copyIntoAppPreset(f.core, f.workspace, work, 'someone-else', (await readHandPreset(f.core, f.workspace, work)).state.revision);
  const current = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(current.id)}/manifest`, { manifest: { ...current.manifest, inputs: ['hand'], handPreset: theirs }, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const p = await f.get();
  const run = await resolveAppHandPreset(f.core, f.workspace, p.manifest);
  assert.equal(run.presetId, theirs, 'a run uses the owned preset the manifest names');
  assert.equal(run.presetName, 'Custom');
  assert.equal(p.handCustomPreset, theirs, 'Settings shows those same values as Custom');
  assert.equal(p.handPresets.some((preset: { id: string }) => preset.id === theirs), false, 'they stay out of the preset list');
});

// Intent (bug fix): a save renames a new store over presets.json, so a read can inspect one file and open the next. With a named
// preset selected, the Hands page's cards read the store every second while another card saves, and such a read failed with 409.
test('a read that opens the preset store a save has just replaced returns the saved store', async t => {
  const { core, workspace } = await fixture(t);
  const before = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Showcase', revision: (await readHandPresetsState(core, workspace)).revision });
  const file = path.join(workspace, 'config/hands/presets.json'), open = fs.open;
  let replacing = false, replaced = false;
  // The save runs after the read looked at the store and before it opens it.
  t.mock.method(fs, 'open', async (target: Parameters<typeof open>[0], ...rest: unknown[]) => {
    if (!replacing && target === file) { replacing = true; await mutateHandPresets(core, workspace, 'rename', before.selected, { name: 'Renamed', revision: before.revision }); replaced = true; }
    return (open as (...args: unknown[]) => ReturnType<typeof open>)(target, ...rest);
  });
  const read = await readHandPresetsState(core, workspace);
  assert.ok(replaced, 'the save replaced the store during the read');
  assert.equal(read.presets.find(preset => preset.id === before.selected)?.name, 'Renamed');
});
