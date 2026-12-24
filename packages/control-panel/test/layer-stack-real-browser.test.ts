import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Intent (layer-stack part 3a): what the Layers tab saves, read back from the real panel's stored presets, on the real Hands
// page and in the real Apps Hands dialog, with a Hand mesh choice offered beside the Skeleton layers.
const smoothingKey = { owner: 'core', id: 'experimental-refiner' };
const meshManifest = { title: 'Example', type: 'plugin', version: '1.0.0', handMesh: { version: 1, id: 'surface', label: 'Example hand mesh', program: 'runtime.exe', settingsVersion: 1, settings: [] } };
type Evaluate = (expression: string) => Promise<any>;

async function start(t: import('node:test').TestContext, prefix: string, seed: (workspace: string) => Promise<void>) {
  const workspace = await temporaryDirectory(t, { prefix }); await seed(workspace);
  const port = await freePort(), app = createServer({ repo: REPO, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  return { port, workspace, app };
}
const base = async (workspace: string) => JSON.parse(await fs.readFile(path.join(workspace, 'config/hands/profile.json'), 'utf8').catch(() => '{}'));
const library = async (workspace: string) => JSON.parse(await fs.readFile(path.join(workspace, 'config/hands/presets.json'), 'utf8'));
const waitFor = async (what: string, ready: () => Promise<boolean>) => { for (let i = 0; i < 150; i++) { if (await ready()) return; await sleep(60); } assert.fail(what); };
// Opens the visible Add layer menu and reads what a person sees: group headings, separators and options in order.
const openMenu = async (evaluate: Evaluate) => {
  await evaluate(`document.querySelector('.hands-adjust-dialog[open] #hands-layer-picker .dropdown-btn, #hands-layer-picker .dropdown-btn').click()`);
  await sleep(300);
  return evaluate(`[...(document.querySelector('.dropdown-list')?.children ?? [])].map(e => e.tagName === 'HR' ? '---' : e.classList.contains('xrb-option-group') ? '#' + e.textContent.trim() : e.getAttribute('aria-label') + (e.disabled ? ' (greyed)' : ''))`) as Promise<string[]>;
};
const pick = async (evaluate: Evaluate, label: string) => {
  await waitFor(`${label} offered`, async () => { const menu = await openMenu(evaluate); if (menu.includes(label)) return true; await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); return false; });
  await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.getAttribute('aria-label') === ${JSON.stringify(label)}).click()`);
};

// Saves take a second; with `reads` the reads that follow the first save are slow too, which holds the editors on the saved preset
// while the second pick is made. Without it the second pick is made while the first save is still going.
const slowSaves = (evaluate: Evaluate) => evaluate(`(() => { const original = window.fetch; window.fetch = async (url, init) => { const hands = String(url).startsWith('/api/hands'), write = !!init?.method && init.method !== 'GET'; if (hands && write) { window.pending = (window.pending ?? 0) + 1; try { await new Promise(r => setTimeout(r, 1000)); window.wroteOnce = true; return await original(url, init); } finally { window.pending -= 1; window.writesDone = (window.writesDone ?? 0) + 1; } } else if (hands && window.wroteOnce) await new Promise(r => setTimeout(r, window.readDelay ? window.readDelay(String(url)) : 1500)); return original(url, init); }; })()`);
// Reads the stored files only once the page's writes are over: polling a file while the panel renames a new copy over it fails the rename on Windows.
const savesSettled = (evaluate: Evaluate, writes: number) => waitFor('saves settled', async () => { await sleep(500); return evaluate(`(window.writesDone ?? 0) >= ${writes} && !window.pending`) as Promise<boolean>; });
const secondPick = async (evaluate: Evaluate, late: boolean) => {
  if (late) { await waitFor('first save done', () => evaluate(`!!window.wroteOnce`)); await sleep(300); }
  await pick(evaluate, 'Skeleton: Constraints');
};

test('editing a populated format 1 Smoothing card saves the base settings as format 2 and leaves the saved preset as it was', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { port, workspace } = await start(t, 'layers-v1-save', async w => {
    await fs.mkdir(path.join(w, 'config/hands'), { recursive: true });
    const correction = { version: 1, selected: smoothingKey, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } } } };
    await fs.writeFile(path.join(w, 'config/hands/presets.json'), JSON.stringify({ version: 1, selected: 'p-old', presets: [{ id: 'p-old', name: 'Old', provider: null, profile: {}, postprocessing: { version: 1, selected: null, settings: {} }, correction }] }));
  });
    await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-correction-root [data-correction-layer]')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-mesh-field="predictionMs"]').value`), '20');
    await evaluate(`(()=>{const f=document.querySelector('#hands-correction-root [data-mesh-field="predictionMs"]');f.value='33';f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await waitFor('saved as format 2', async () => (await base(workspace)).correction?.version === 2);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
  // A Hands page edit never overwrites the selected preset: it lands in the base settings, and the saved format 1 preset stays as it was.
  assert.deepEqual((await base(workspace)).correction.layers.map((l: any) => [l.key.id, l.enabled, l.settings.values.predictionMs]), [['experimental-refiner', true, 33]]);
  assert.equal((await library(workspace)).presets[0].correction.version, 1, 'the saved preset is not rewritten');
});

test('the real Hands page offers Skeleton then Hand mesh and keeps a skeleton layer and a mesh choice together', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { port, workspace } = await start(t, 'layers-mesh-picker', async w => {
    await fs.mkdir(path.join(w, 'plugins/example'), { recursive: true });
    await fs.writeFile(path.join(w, 'plugins/example/runtime.exe'), 'inert discovery file, never executed');
    await fs.writeFile(path.join(w, 'plugins/example/xrb-plugin.json'), JSON.stringify(meshManifest));
  });
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-layer-picker')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    await waitFor('mesh choice listed', async () => String(await evaluate(`document.querySelector('#hands-layer-picker').dataset.groups`)).includes('workspace:example/surface'));
    const menu = await openMenu(evaluate);
    assert.deepEqual(menu, ['#Skeleton', 'Skeleton: Smoothing', 'Skeleton: Constraints', '---', '#Hand mesh', 'Hand mesh: Example'], 'what the open menu shows: Skeleton layers, a separator, then Hand mesh');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await pick(evaluate, 'Skeleton: Smoothing');
    await waitFor('smoothing card', async () => String(await evaluate(`document.querySelector('#hands-layer-picker').dataset.checked`)).includes('experimental-refiner'));
    await pick(evaluate, 'Hand mesh: Example');
    await waitFor('both checked', async () => await evaluate(`document.querySelector('#hands-layer-picker').dataset.checked`) === 'core/experimental-refiner|workspace:example/surface');
    await sleep(1500);
    assert.ok((await openMenu(evaluate)).includes('Skeleton: Smoothing (greyed)'), 'an added skeleton layer is greyed in the menu');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
  const settings = await base(workspace);
  assert.deepEqual(settings.correction.layers.map((l: any) => [l.key.owner, l.key.id, l.enabled]), [['core', 'experimental-refiner', true]], 'the stored correction holds exactly the added skeleton layer');
  assert.deepEqual(settings.postprocessing.selected, { owner: 'workspace:example', id: 'surface' }, 'the stored mesh choice is the picked one');
});

for (const late of [false, true]) test(`the real Apps Hands dialog adds Smoothing and Constraints quickly${late ? ', during the reads after the first save,' : ''} and stores both on the app own preset values`, { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const { workspace, app } = await start(t, 'layers-apps-dialog', async w => {
    const dir = path.join(w, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard', 'hand'] }));
    await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  });
  const post = (url: string, body: object) => fetch(app.url + url, { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const added = await post('api/hands/presets', { name: 'Showcase', revision: (await fetch(app.url + 'api/hands/presets').then(r => r.json())).revision });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
    await navigate(`${app.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await waitFor('display surface', () => evaluate(`!!document.querySelector('[data-surface="display"]')`));
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await waitFor('Hands gear', () => evaluate(`(()=>{const b=document.querySelector('[data-hands-adjust]');return !!b&&!b.disabled})()`));
    await evaluate(`document.querySelector('[data-hands-adjust]').click()`);
    await waitFor('dialog open', () => evaluate(`!!document.querySelector('.hands-adjust-dialog[open] [id$="-tab-mesh"]') && !document.querySelector('.hands-adjust-body.is-loading')`));
    await evaluate(`document.querySelector('.hands-adjust-dialog[open] [id$="-tab-mesh"]').click()`);
    await waitFor('picker', () => evaluate(`!!document.querySelector('.hands-adjust-dialog[open] #hands-layer-value')`));
    await slowSaves(evaluate);
    await pick(evaluate, 'Skeleton: Smoothing');
    await secondPick(evaluate, late);
    const custom = async () => ((await library(workspace)).presets.find((p: any) => p.owner === 'sample')?.correction?.layers ?? []).map((l: any) => l.key.id);
    await savesSettled(evaluate, 2);
    await waitFor('both stored', async () => (await custom()).length === 2);
    if (process.env.XRB_PROOF_DIR && !late) { await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true }); await sleep(400); await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'apps-dialog-layers.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
  const stored = await library(workspace);
  assert.deepEqual(stored.presets.find((p: any) => p.owner === 'sample').correction.layers.map((l: any) => l.key.id), ['experimental-refiner', 'constraints'], "both layers on the app's own values, in the order picked");
  assert.deepEqual(stored.presets.find((p: any) => p.id === added.selected).correction.layers, [], 'the workspace preset the app started from is untouched');
});

// Intent: two quick picks from a saved preset keep both layers (the captain asked for quick picks not to lose the first).
// Review of the layer stack: a preset chosen while the reads that follow an earlier save are still out must be the last thing the dialog adopts.
// Bug fix: a pick made after the click on a preset, while the choice still waited for the presets list read, was saved into the app's own values.
for (const mode of ['plain', 'held', 'retry']) test(`choosing a preset in the Apps Hands dialog ${mode === 'retry' ? 'and pressing Retry on a failed save before the chosen preset shows queues no write' : mode === 'held' ? 'and picking a layer before the chosen preset shows takes no edit' : 'while the reads after an earlier save are out leaves the chosen preset on screen'}`, { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const { app, workspace } = await start(t, 'layers-apps-choice', async w => {
    const dir = path.join(w, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard', 'hand'] }));
    await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  });
  const post = (url: string, body: object) => fetch(app.url + url, { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const revision = async () => (await fetch(app.url + 'api/hands/presets').then(r => r.json())).revision;
  const showcase = await post('api/hands/presets', { name: 'Showcase', revision: await revision() });
  await post('api/hands/presets', { name: 'Other', revision: await revision() });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
    await navigate(`${app.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await waitFor('display surface', () => evaluate(`!!document.querySelector('[data-surface="display"]')`));
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await waitFor('Hands gear', () => evaluate(`(()=>{const b=document.querySelector('[data-hands-adjust]');return !!b&&!b.disabled})()`));
    await evaluate(`document.querySelector('[data-hands-adjust]').click()`);
    await waitFor('dialog open', () => evaluate(`!!document.querySelector('.hands-adjust-dialog[open] [id$="-tab-mesh"]') && !document.querySelector('.hands-adjust-body.is-loading')`));
    await evaluate(`document.querySelector('.hands-adjust-dialog[open] [id$="-tab-mesh"]').click()`);
    await waitFor('picker', () => evaluate(`!!document.querySelector('.hands-adjust-dialog[open] #hands-layer-value')`));
    const held = mode !== 'plain';
    let writesBeforeDrain = -1;
    await slowSaves(evaluate);
    // The reads of the app's Custom values are the slow ones, so a choice made meanwhile reads faster and would be overtaken by them.
    await evaluate(`window.readDelay = url => url.includes('/presets') ? 200 : url.includes(${JSON.stringify(encodeURIComponent(showcase.selected))}) ? ${held ? 3500 : 200} : ${held ? 200 : 4500}`);
    // A choice first waits for the presets list read still out at its click, which on a loaded runner can take a second. Here that read
    // answers only once released below, so the pick or Retry is made in that wait as well as during the chosen preset's held reads.
    if (held) await evaluate(`(() => { const inner = window.fetch; window.listHeld = new Promise(r => { window.releaseList = r; }); window.fetch = async (url, init) => { if (String(url).startsWith('/api/hands/presets') && (init?.method ?? 'GET') === 'GET') await window.listHeld; return inner(url, init); }; })()`);
    if (mode === 'retry') {
      // The first save fails, which raises the Retry alert; reads are slow from here on, as after an answered save.
      await evaluate(`(() => { const inner = window.fetch; window.wroteOnce = true; window.failedOnce = false; window.fetch = (url, init) => String(url).startsWith('/api/hands') && init?.method && init.method !== 'GET' && !window.failedOnce ? (window.failedOnce = true, Promise.reject(new Error('offline'))) : inner(url, init); })()`);
      await pick(evaluate, 'Skeleton: Smoothing');
      await waitFor('Retry alert', () => evaluate(`!!document.querySelector('.xrb-toast-actions button')`));
    } else {
      await pick(evaluate, 'Skeleton: Smoothing');
      await waitFor('first save answered', () => evaluate(`(window.writesDone ?? 0) >= 1`));
    }
    await sleep(300);
    // In the other modes the first save has been answered and the dialog is reading the app's Custom values slowly; here its Retry alert is up. Choose Showcase meanwhile.
    const showcaseRow = `.hands-adjust-dialog[open] [data-preset-id=${JSON.stringify(showcase.selected)}]`;
    await evaluate(`document.querySelector('.hands-adjust-dialog[open] [data-presets-button]').click()`);
    await waitFor('Showcase offered', () => evaluate(`!!document.querySelector(${JSON.stringify(showcaseRow)})`));
    await evaluate(`document.querySelector(${JSON.stringify(showcaseRow)}).click()`);
    // Until the chosen preset shows, the old layer controls are still on screen: a pick now must take no edit, a Retry must send nothing.
    const meanwhile = async () => {
      if (mode === 'held') return pick(evaluate, 'Skeleton: Constraints');
      await evaluate(`[...document.querySelectorAll('.xrb-toast-actions button')].find(b => b.textContent === 'Retry').click()`);
      // A dismissed alert stays mounted for its leave animation, so the mark, not the button, shows the dismissal.
      assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="hands-correction"] .xrb-toast-actions button') && !document.querySelector('[data-toast-id="hands-correction"]').hasAttribute('data-leaving')`), true, 'the Smoothing Retry alert stays up while the preset is being chosen');
    };
    if (held) {
      if (mode === 'retry') writesBeforeDrain = await evaluate(`(window.pending ?? 0) + (window.writesDone ?? 0)`);
      // Once while the choice waits for the list read, once after the dialog names the chosen preset while its reads are held.
      await meanwhile();
      await evaluate(`window.releaseList()`);
      await waitFor('the switch begun', () => evaluate(`document.querySelector('.hands-adjust-dialog[open] [data-hands-adjust-preset]').textContent.trim() === 'Showcase'`));
      await meanwhile();
    }
    await sleep(7000);
    // The held reads have drained, so a write that Retry had queued behind the choice would have been sent by now.
    if (mode === 'retry') assert.equal(await evaluate(`(window.pending ?? 0) + (window.writesDone ?? 0)`), writesBeforeDrain, 'Retry during the switch queued no write');
    assert.equal(await evaluate(`document.querySelector('.hands-adjust-dialog[open] [data-hands-adjust-preset]').textContent.trim()`), 'Showcase', 'the dialog names the chosen preset');
    const menu = await openMenu(evaluate);
    assert.deepEqual(menu.filter(label => label.endsWith('(greyed)')), [], 'the chosen preset has no layers, so none shows as added');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
  const own = (await library(workspace)).presets.find((p: any) => p.owner === 'sample');
  assert.deepEqual((own?.correction?.layers ?? []).map((l: any) => l.key.id), mode === 'retry' ? [] : ['experimental-refiner'], "nothing made during the switch was written into the app's own values");
});

for (const late of [false, true]) test(`two quick layer picks${late ? ', the second during the reads after the first save,' : ''} from a saved preset on the real Hands page keep both layers`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { port, workspace } = await start(t, 'layers-quick-picks', async w => {
    await fs.mkdir(path.join(w, 'config/hands'), { recursive: true });
    await fs.writeFile(path.join(w, 'config/hands/presets.json'), JSON.stringify({ version: 1, selected: 'p-old', presets: [{ id: 'p-old', name: 'Old', provider: null, profile: {}, postprocessing: { version: 1, selected: null, settings: {} }, correction: { version: 2, layers: [] } }] }));
  });
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-layer-picker')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    await slowSaves(evaluate);
    await pick(evaluate, 'Skeleton: Smoothing');
    await secondPick(evaluate, late);
    await savesSettled(evaluate, 2);
    await waitFor('both stored', async () => ((await base(workspace)).correction?.layers ?? []).length === 2);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
  assert.deepEqual((await base(workspace)).correction.layers.map((l: any) => l.key.id), ['experimental-refiner', 'constraints'], 'both layers, in the order picked, on the workspace Custom values');
  assert.deepEqual((await library(workspace)).presets[0].correction.layers, [], 'the saved preset is untouched');
});
