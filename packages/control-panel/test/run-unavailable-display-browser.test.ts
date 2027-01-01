import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// A saved Display whose provider is not installed stays chosen and reads "<id> (not available)" in General, is never
// offered, and blocks Start with the reason until another display is chosen; nothing is saved in its place, even after a
// refresh. While the displays are not known yet it is not called missing.
test('a missing display provider reads "(not available)" in General, is not offered and blocks Start with its reason', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'missing-display' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', display: 'missing-display' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port }), client = runSettingsClient(panel.url);
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    const field = (root: string) => `(()=>{const d=document.querySelector('${root} [name="display"]')?.closest('.dropdown');return d&&d.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'?{label:d.querySelector('.ds-option-label').textContent,offered:d.dataset.options.split('|')}:null;})()`;
    const start = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const saved = async () => [await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8'), JSON.stringify((await client.view('sample')).values)];
    const before = await saved();
    for (const url of [panel.url, `${panel.url}?again`]) {
      await navigate(url, `!!document.querySelector('#component-settings [name="display"]')`);
      await until(`!!${field('#component-settings')}`);
      const run = await evaluate(field('#component-settings')) as any;
      assert.equal(run.label, 'missing-display (not available)', 'General names the missing provider');
      assert.equal(run.offered.includes('missing-display'), false, 'the missing provider is not offered');
      await until(`${start}?.disabled===true`);
      assert.equal(await evaluate(`${start}.dataset.tooltip`), 'missing-display (not available): choose another one in Runtime > General to run', 'Start says why it is blocked');
      assert.equal(await evaluate(`!!document.querySelector('dialog[open], [role="alertdialog"]')`), false, 'no confirmation offers to run anyway');
    }
    assert.deepEqual(await saved(), before, 'nothing was chosen in its place');
    const refused = await client.act('sample', 'run', { mode: 'built' }); assert.equal(refused.status, 409); assert.match(refused.json.error, /missing-display \(not available\)/);
    // Choosing an available display unblocks Start.
    await evaluate(`document.querySelector('#component-settings [name="display"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    const option = `[...document.querySelectorAll('[role="option"]')].find(e=>e.offsetParent&&!e.textContent.includes('not available'))`;
    await until(`!!${option}`); await evaluate(`${option}.click()`);
    await until(`${start}?.disabled===false && ${start}.dataset.tooltip==='Start'`);
  });
});

// The Display picker sends the short-lived handle of a screen, never its number. A screen that went stays chosen by its
// label, and Run refuses with it until another is picked; a preset that holds it is not changed by that.
test('a picked screen is sent by its handle, stays chosen while it is gone and is corrected without changing the preset', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'picked-screen' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(path.join(project, 'dist'), { recursive: true }); await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port }), core = panel.panel as any, client = runSettingsClient(panel.url);
  const screen = (index: number, letter: string) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: !index, width: 1920, height: 1080, targetKey: letter.repeat(64) });
  let screens = [screen(0, 'a'), screen(1, 'b')]; core.monitors = async () => screens; const writes: any[] = [], edit = core.runSettings.edit.bind(core.runSettings); core.runSettings.edit = (app: unknown, body: any) => { writes.push(body); return edit(app, body); };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve)); onTeardown(t, async () => { core.runner.s.phase = 'idle'; await panel.close(); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    const drop = `document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')`, label = `${drop}?.querySelector('.ds-option-label')?.textContent`;
    const start = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const choose = async (name: string) => { await evaluate(`${drop}.querySelector('.dropdown-btn').click()`); const option = `[...document.querySelectorAll('[role="option"]')].find(e=>e.offsetParent&&e.textContent.trim().startsWith('${name}'))`; await until(`!!${option}`); await evaluate(`${option}.click()`); };
    await navigate(panel.url, `!!document.querySelector('#component-settings [name="display"]')`); await until(`${label}==='Screen 1'&&${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'`);
    // The listed handle goes stale: the screen behind "Screen 2" changed after the page listed it. The pick is refused and
    // nothing is saved or bound in its place; after a refresh the current screen is chosen.
    const shown = await client.view('sample');
    screens = [screen(0, 'a'), screen(1, 'c')];
    await choose('Screen 2');
    await until(`document.body.innerText.includes('The list of screens changed; refresh it and choose again')`);
    assert.equal(writes[0]?.action, 'monitor', 'the stale pick was sent and refused');
    const after = await client.view('sample');
    assert.equal(after.workingRevision, shown.workingRevision, 'the stale pick changed nothing');
    assert.equal(after.values.general?.monitor, undefined, 'no screen and no primary fallback was saved');
    await until(`${label}==='Screen 1'`);
    writes.length = 0;
    await navigate(`${panel.url}?listed`, `!!document.querySelector('#component-settings [name="display"]')`); await until(`${label}==='Screen 1'&&${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'`);
    // Screen 2 was never chosen before: the list this page read names no slot for it yet.
    await evaluate(`window.labelsSeen = []; new MutationObserver(() => window.labelsSeen.push(${label})).observe(document.body, { subtree: true, childList: true, characterData: true })`);
    await choose('Screen 2'); await until(`${label}==='Screen 2'`);
    for (let i = 0; i < 100 && !(await client.view('sample')).values.general?.monitor; i++) await sleep(30);
    const [sent] = writes; assert.equal(sent.action, 'monitor'); assert.match(sent.handle, /^monitor-[0-9a-f-]{36}$/); assert.deepEqual(Object.keys(sent).sort(), ['action', 'handle', 'platform', 'revision']);
    const { values } = await client.view('sample'), slot = values.general.monitor; assert.match(slot, /^slot:/);
    const presetId = await client.addPreset('sample', 'desktop', 'Right', values);
    await evaluate(`document.querySelector('#act-flat').click()`); for (let i = 0; i < 100 && (await client.view('sample')).values.general.perspective !== false; i++) await sleep(30);
    const projected = await client.view('sample');
    assert.equal(projected.values.general.perspective, false, 'the projection edit was saved');
    assert.equal(projected.values.general.monitor, slot, 'Perspective off keeps the screen');
    await until(`${label}==='Screen 2' && ${start}?.disabled===false && ${start}.dataset.tooltip==='Start'`);
    assert.equal(await evaluate(`window.labelsSeen.some(seen => seen?.includes('not available'))`), false, 'a screen just chosen is never called not available');

    // Deliver the real inventory after keyboard focus moves off the body, the startup path that preserves the detail card.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      if (!new URLSearchParams(location.search).has('gone')) return;
      const fetchInventory = window.fetch;
      window.fetch = async (input, options) => {
        const response = await fetchInventory(input, options);
        if (new URL(input, location.href).pathname === '/api/monitors' && !window.releaseMonitorInventory) {
          await new Promise(resolve => { window.releaseMonitorInventory = resolve; });
        }
        return response;
      };
    })()` });
    screens = [screen(0, 'a')];
    await navigate(`${panel.url}?gone`, `!!${drop}`);
    await until(`!!window.releaseMonitorInventory`);
    const focused = `document.querySelector('#panel-menu-button')`;
    assert.equal(await evaluate(`${focused}.focus(); document.activeElement === ${focused}`), true);
    await evaluate('window.releaseMonitorInventory()');
    await until(`${label}==='Screen 2 (not available)'`);
    assert.equal(await evaluate(`document.activeElement === ${focused}`), true, 'the inventory update keeps keyboard focus');
    await until(`${start}?.disabled===true`);
    assert.match(await evaluate(`${start}.dataset.tooltip`), /^Screen 2 \(not available\): choose another one/, 'Start says why');
    await evaluate(`${drop}.querySelector('.dropdown-btn').click()`); assert.equal(await evaluate(`[...document.querySelectorAll('[role="option"]')].some(e=>e.offsetParent&&e.textContent.includes('Screen 2'))`), false, 'it is not offered'); await evaluate(`document.body.click()`);
    const refused = await client.act('sample', 'run', { mode: 'built' }); assert.equal(refused.status, 409); assert.match(refused.json.error, /Screen 2 \(not available\)/);
    await choose('Screen 1');
    await until(`${label}==='Screen 1' && ${start}?.disabled===false && ${start}.dataset.tooltip==='Start'`);
    for (let i = 0; i < 100 && (await client.view('sample')).values.general.monitor !== 'primary'; i++) await sleep(30);
    assert.equal((await client.view('sample')).values.general.monitor, 'primary');
    assert.equal((await client.presets('sample')).find((preset: any) => preset.id === presetId || preset.name === 'Right')!.values.general.monitor, slot, 'the preset still names its own screen');

    // The waiting page of a Browser run: empty until it is given the address, then it goes there.
    core.runner.s.phase = 'starting'; core.previewProjection = { route: '/preview/sample/', token: 'token-fixture', session: 'session-fixture', fullscreen: false, projection: 'perspective', projectId: 'sample', handPolicy: 'off' };
    await navigate(`${panel.url}pages/preview-hold.html?token=token-fixture&session=session-fixture`, `performance.getEntriesByType('resource').some(entry => entry.name.includes('/api/preview/hold?') && entry.responseEnd > 0)`);
    assert.equal(await evaluate('location.pathname'), '/pages/preview-hold.html'); assert.equal(await evaluate('document.body.innerText.trim()'), '');
    core.previewProjection.release = `${panel.url}preview/sample/?opened=1`; await until(`location.pathname==='/preview/sample/'`); core.previewProjection = null;
  });
});
