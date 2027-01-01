import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { validateManifest, type Manifest } from '../src/projects.ts';
import { refreshManifest } from '../src/embedded-source-refresh.ts';
import { validateRunOverrides } from '../src/project-run-settings.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { listedPresets } from '../ui/features/hands/hands-presets.js';
import { appSource } from './app-source.ts';

test('preset references are shape-validated and save without editing embedded sources', async t => {
  const f = await componentSettingsFixture(t);
  for (const value of ['default', 'p-deleted']) {
    assert.equal(validateManifest({ name: 'Example', kind: 'app', handPreset: value }, f.workspace).length, 0);
    assert.throws(() => validateRunOverrides({ handPreset: value }), /unsupported field/, 'the choice belongs to the saved Run settings');
  }
  for (const value of ['', '../escape', 'Default', 1, null]) {
    assert.ok(validateManifest({ name: 'Example', kind: 'app', handPreset: value }, f.workspace).some(e => e.field === 'handPreset'));
  }
  const plain = await f.get('plain');
  let r = await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...plain.manifest, handPreset: 'p-missing' }, mtimeMs: plain.manifestMtimeMs }); assert.equal(r.status, 200);
  assert.equal((await f.get('plain')).manifest.handPreset, 'p-missing');
  const before = await fs.readFile(`${f.source}/xrb-project.json`, 'utf8');
  const embedded = await f.get('bundled:launcher'); assert.equal(embedded.readOnly, true);
  r = await f.request('PUT', '/api/projects/bundled%3Alauncher/run-settings', { revision: embedded.runSettings.revision, overrides: { handPreset: 'p-missing' } }); assert.equal(r.status, 400);
  const client = runSettingsClient(f.server.url); await client.choose('bundled:launcher', { hands: { presetId: 'p-missing' } });
  assert.match(JSON.stringify(await client.view('bundled:launcher')), /p-missing/, 'a reference to a missing preset is kept, not replaced');
  assert.equal(await fs.readFile(`${f.source}/xrb-project.json`, 'utf8'), before);
});

test('source refresh treats preset references as personal choices without weakening source conflicts', () => {
  const source: Manifest = { name: 'Example', kind: 'app', entry: 'dist' };
  for (const handPreset of ['default', 'p-personal', 'p-deleted']) {
    const local = { ...source, handPreset };
    assert.equal(refreshManifest(null, local, source, process.cwd())!.handPreset, handPreset, 'legacy snapshots retain their reference without a baseline');
    assert.equal(refreshManifest(source, local, { ...source, handPreset: 'p-product' }, process.cwd())!.handPreset, handPreset, 'personal choice wins over a concurrent upstream preset default');
    assert.throws(() => refreshManifest(null, { ...local, entry: 'personal-output' }, source, process.cwd()), /app\.json:entry.*conflicting/);
  }
  const base = { ...source, handPreset: 'p-old' }, next = { ...source, handPreset: 'p-new' };
  assert.equal(refreshManifest(base, base, next, process.cwd())!.handPreset, 'p-new', 'unchanged choices still follow the installed default');
  assert.equal(Object.hasOwn(refreshManifest(base, source, next, process.cwd())!, 'handPreset'), false, 'a local removal remains absent');
});

test('Apps lists exactly the Hands presets, resolves legacy defaults without writes and locks selection during a run', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const saved = async (id: string) => (await client.view(id)).values.hands?.presetId;
  let list = (await f.request('GET', '/api/hands/presets')).json;
  const ids: string[] = [];
  for (const name of ['First', 'Mesh A', 'Mesh B']) {
    list = (await f.request('POST', '/api/hands/presets', { name, revision: list.revision })).json; ids.push(list.selected);
  }
  list = (await f.request('PUT', '/api/hands/presets/order', { order: ['default', ...ids.toReversed()], revision: list.revision })).json;
  const expected = listedPresets(list).presets, first = ids[2], chosen = ids[1];
  const legacy = await f.get('launcher');
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...legacy.manifest, handPreset: 'default' }, mtimeMs: legacy.manifestMtimeMs })).status, 200);
  const projectBytes = (dir: string) => Promise.all(['app.json', 'xrb-project.json'].map(name => fs.readFile(`${dir}/${name}`, 'utf8').catch(error => { if (error.code === 'ENOENT') return null; throw error; })));
  const sourceBytes = await projectBytes(f.source);
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const show = async (id: string, value: string) => {
      await navigate(`${f.server.url}?project=${encodeURIComponent(id)}`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="${id}"]').click()`);
      await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='${id}'`);
      await wait(`document.querySelector('[name="handPreset"]')?.value==='${value}'`);
    };
    for (const id of ['plain', 'launcher']) {
      const dir = `${f.workspace}/projects/unsorted/${id}`, bytes = await projectBytes(dir);
      await show(id, first);
      assert.deepEqual((await f.get(id)).handPresets, expected);
      assert.deepEqual(await evaluate(`(()=>{const owner=document.querySelector('[name="handPreset"]').closest('.dropdown'),labels=JSON.parse(owner.dataset.labels);return owner.dataset.options.split('|').map(id=>({id,name:labels[id]}))})()`), expected);
      assert.deepEqual(await projectBytes(dir), bytes, 'opening legacy/unset settings never creates or rewrites a manifest');
    }
    await show('plain', first);
    await evaluate(`{const f=document.querySelector('[name="handPreset"]');f.value='${chosen}';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
    for (let i = 0; i < 100 && await saved('plain') !== chosen; i++) await sleep(50);
    assert.equal(await saved('plain'), chosen, 'an actual selection saves its stable preset id');
    await show('plain', chosen);
    (f.server.panel.runner as any).s = { ...f.server.panel.runner.state(), projectId: 'plain', phase: 'running' };
    f.server.hub.send('run', f.server.panel.runner.state());
    await wait(`document.querySelector('[name="handPreset"]').parentElement.querySelector('.dropdown-btn').disabled`);
    (f.server.panel.runner as any).s.phase = 'idle'; f.server.hub.send('run', f.server.panel.runner.state());
    await show('bundled:launcher', first);
    assert.equal(await saved('bundled:launcher'), undefined, 'showing the first preset saves no choice');
    await evaluate(`{const f=document.querySelector('[name="handPreset"]');f.value='${chosen}';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
    for (let i = 0; i < 100 && await saved('bundled:launcher') !== chosen; i++) await sleep(50);
    assert.equal(await saved('bundled:launcher'), chosen);
    assert.deepEqual(await projectBytes(f.source), sourceBytes, 'embedded source stays untouched');
    list = (await f.request('GET', '/api/hands/presets')).json;
    list = (await f.request('DELETE', `/api/hands/presets/${chosen}`, { revision: list.revision })).json;
    const plainDir = `${f.workspace}/projects/unsorted/plain`, savedBytes = await projectBytes(plainDir);
    await show('plain', chosen);
    assert.match(await evaluate(`document.querySelector('[name="handPreset"]').closest('.dropdown').querySelector('.dropdown-btn').textContent`), /\(not available\)/, 'a deleted preset stays chosen and says so');
    assert.equal(await saved('plain'), chosen, 'and is never replaced by another one');
    assert.deepEqual(await projectBytes(plainDir), savedBytes);
    for (const { id } of listedPresets(list).presets) list = (await f.request('DELETE', `/api/hands/presets/${id}`, { revision: list.revision })).json;
    await show('plain', chosen);
    assert.deepEqual((await f.get('plain')).handPresets, []);
    assert.equal(await evaluate(`document.querySelector('[name="handPreset"]').closest('.dropdown').dataset.options`), '');
    assert.equal(await evaluate(`document.querySelector('[name="handPreset"]').parentElement.querySelector('.dropdown-btn').disabled`), true);
    await client.choose('plain', {});
    await wait(`document.querySelector('[name="handPreset"]').parentElement.textContent.includes('No presets')`);
    assert.deepEqual(await projectBytes(plainDir), savedBytes);
  });
});

test('Settings shows Hands only for hand input, with the preset readiness beside its choice', async () => {
  const app = await appSource();
  // Settings reads the manifest and platform the tab shows (sm, sp: the saved Build choice while Build is locked).
  // The Hands section is the declaration's `hands` feature (Desktop/Browser: hand input that runs here; Headset: Hands ticked,
  // its preset's layers apply while WebXR tracks); run-declaration-parity.test.ts pins those answers.
  const declarations = await fs.readFile(new URL('../ui/shared/models/platform-declarations.ts', import.meta.url), 'utf8');
  assert.match(app, /const features = runSettingsFeatures\(projectRunView\(rp\)[\s\S]*?const usesHands = features\.includes\('hands'\);/, 'no Hands group where the platform declares no Hands tab or cannot run the hands');
  assert.match(declarations, /\{ feature: 'hands', visibleWhen: \{ all: \[\{ includes: \[\{ param: 'inputs' \}, 'hand'\] \}, \{ equals: \[\{ fact: 'handsRun' \}, true\] \}\] \} \}/);
  const section = await fs.readFile(new URL('../ui/features/settings/sections/hands.tsx', import.meta.url), 'utf8');
  assert.match(app, /hands: handsPart,/);
  assert.match(section, /when: \(features, model\) => features\.includes\('hands'\) && !!model\.hands/);
  assert.match(section, /<SelectField label="Preset" \{\.\.\.select\} after=\{presetId \? <StatusChips \{\.\.\.props\} \/> : undefined\} \/>/);
  assert.match(app, /\/api\/hands\/postprocessing\?presetId=\$\{encodeURIComponent\(id\)\}/);
});

test('the log names the tracker Hands', async () => {
  const consoleSource = await fs.readFile(new URL('../ui/features/console/console.ts', import.meta.url), 'utf8');
  assert.match(consoleSource, /const LOG_SOURCE_LABELS(?:: Record<string, string>)? = \{ tracker: 'Hands', hands: 'Hands', dev: 'App' \};/);
  assert.match(consoleSource, /e\.source = isHandsSource\(e\.src\) \? 'hands'/, 'hand plugin lines and their debug output are the one Hands source');
  assert.match(consoleSource, /const debugSourceLabel = \(source: string\) => \{ const name = logSourceLabel\(source\.replace\(\/ debug\$\/, ''\)\); return `\$\{name\.charAt\(0\)\.toUpperCase\(\)\}\$\{name\.slice\(1\)\} debug`; \};/);
});

test('the Hands dialog uses the shared editor with the app preset or its running copy', async () => {
  const app = await appSource();
  assert.match(app, /async function openHandsAdjust\(presetId, presetName\)/);
  assert.match(app, /mountHandAdjustments\(dialog\.querySelector\('#hands-adjust-root'\)/);
  // While the app runs, the running copy is edited (so changes show at once); otherwise the app's preset.
  assert.match(app, /projectRunning\(selected\(\)\) \? request\('GET', null, '\/api\/hands'\)/);
  const hands = await fs.readFile(new URL('../ui/features/hands/display.tsx', import.meta.url), 'utf8');
  assert.match(hands, /id="hands-display-show"/, 'the Hands Display tab mirrors the viewport Display switches');
});

test('the Hands dialog adds the Layers tab, and clearing the log is instant', async () => {
  const app = await appSource();
  assert.match(app, /mesh = mountHandLayers\(panel\.firstElementChild, \{/, 'the same Layers tab as the Hands page');
  assert.match(app, /editor\.addTab\(\{ key: 'mesh', label: 'Layers', panel \}\)/, 'the editor draws the tab; its key keeps a saved tab order');
  // Log clear: the list empties before the server answers, and comes back only if the request fails.
  const consoleSource = await fs.readFile(new URL('../ui/features/console/console.ts', import.meta.url), 'utf8');
  assert.match(consoleSource, /runLines = \[\]; activity = \[\]; cleared = Date\.now\(\);[^\n]*\r?\n    renderLogs\(\);\r?\n    try \{ await Promise\.all\(\[post\('\/api\/run\/clear-log'\), post\('\/api\/activity\/clear'\)\]\); \}/);
  const system = await fs.readFile(new URL('../ui/design-system/design-system.css', import.meta.url), 'utf8');
  assert.match(system, /button\.ds-dialog-close\.ds-dialog-close-corner[^{]*\{[^}]*align-self: flex-start;/);
});
