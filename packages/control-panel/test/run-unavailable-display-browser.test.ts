import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// A saved Display whose provider is not installed stays chosen and reads "<id> (not available)" in the Run field and in
// the Run dialog, and is never offered in either menu (the renderer carries the field's selected-value label).
test('a missing display provider reads "(not available)" in Run and the Run dialog without being offered', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'missing-display' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', display: 'missing-display' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    const field = (root: string) => `(()=>{const d=document.querySelector('${root} [name="display"]')?.closest('.dropdown');return d&&d.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'?{label:d.querySelector('.xrb-option-label').textContent,offered:d.dataset.options.split('|')}:null;})()`;
    await navigate(panel.url, `!!document.querySelector('#settings [name="display"]')`);
    await until(`!!${field('#settings')}`);
    const run = await evaluate(field('#settings')) as any;
    assert.equal(run.label, 'missing-display (not available)', 'Run names the missing provider');
    assert.equal(run.offered.includes('missing-display'), false, 'the missing provider is not offered');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), ['missing-display', 'Mouse, Keyboard', 'Fullscreen', '3D'], 'chips retain their own fallback text and forced Fullscreen, not the unavailable field label');
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!${field('.run-adjust-dialog')}`);
    const dialog = await evaluate(field('.run-adjust-dialog')) as any;
    assert.equal(dialog.label, 'missing-display (not available)', 'the Run dialog names it the same way');
    assert.equal(dialog.offered.includes('missing-display'), false);
  });
});

// The Display picker sends the short-lived handle of a screen, never its number. A screen that went stays chosen by its
// label, and Run refuses with it until another is picked; a preset that holds it is not changed by that.
test('a picked screen is sent by its handle, stays chosen while it is gone and is corrected without changing the preset', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'picked-screen' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(path.join(project, 'dist'), { recursive: true }); await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port }), core = panel.panel as any, client = runSettingsClient(panel.url);
  const screen = (index: number, letter: string) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: !index, width: 100, height: 100, targetKey: letter.repeat(64) });
  let screens = [screen(0, 'a'), screen(1, 'b')]; core.monitors = async () => screens; const writes: any[] = [], edit = core.runSettings.edit.bind(core.runSettings); core.runSettings.edit = (app: unknown, body: any) => { writes.push(body); return edit(app, body); };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve)); onTeardown(t, async () => { core.runner.s.phase = 'idle'; await panel.close(); });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    const drop = `document.querySelector('#settings [name="display"]')?.closest('.dropdown')`, label = `${drop}?.querySelector('.xrb-option-label')?.textContent`;
    const choose = async (name: string) => { await evaluate(`${drop}.querySelector('.dropdown-btn').click()`); const option = `[...document.querySelectorAll('[role="option"]')].find(e=>e.offsetParent&&e.textContent.trim().startsWith('${name}'))`; await until(`!!${option}`); await evaluate(`${option}.click()`); };
    await navigate(panel.url, `!!document.querySelector('#settings [name="display"]')`); await until(`${label}==='Screen 1'&&${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'`);
    await choose('Screen 2'); await until(`${label}==='Screen 2'`);
    for (let i = 0; i < 100 && !(await client.view('sample')).values.general?.monitor; i++) await sleep(30);
    const [sent] = writes; assert.equal(sent.action, 'monitor'); assert.match(sent.handle, /^monitor-[0-9a-f-]{36}$/); assert.deepEqual(Object.keys(sent).sort(), ['action', 'handle', 'platform', 'revision']);
    const { values } = await client.view('sample'), slot = values.general.monitor; assert.match(slot, /^slot:/);
    const presetId = await client.addPreset('sample', 'desktop', 'Right', values);
    await evaluate(`document.querySelector('#act-flat').click()`); for (let i = 0; i < 100 && (await client.view('sample')).values.general.perspective !== false; i++) await sleep(30);
    assert.equal((await client.view('sample')).values.general.monitor, slot, 'Perspective off keeps the screen');

    // The screen is disconnected: another tab first, then Run.
    screens = [screen(0, 'a')]; await navigate(`${panel.url}?gone`, `!!document.querySelector('#settings [name="display"]')`); await until(`${label}==='Screen 2 (not available)'`);
    await evaluate(`${drop}.querySelector('.dropdown-btn').click()`); assert.equal(await evaluate(`[...document.querySelectorAll('[role="option"]')].some(e=>e.offsetParent&&e.textContent.includes('Screen 2'))`), false, 'it is not offered'); await evaluate(`document.body.click()`);
    const refused = await client.act('sample', 'run', { mode: 'built' }); assert.equal(refused.status, 409); assert.match(refused.json.error, /Screen 2 \(not available\)/);
    await choose('Screen 1'); await until(`${label}==='Screen 1'`); for (let i = 0; i < 100 && (await client.view('sample')).values.general.monitor !== 'primary'; i++) await sleep(30);
    assert.equal((await client.view('sample')).values.general.monitor, 'primary');
    assert.equal((await client.presets('sample')).find((preset: any) => preset.id === presetId || preset.name === 'Right')!.values.general.monitor, slot, 'the preset still names its own screen');

    // The waiting page of a Browser run: empty until it is given the address, then it goes there.
    core.runner.s.phase = 'starting'; core.previewProjection = { route: '/preview/sample/', token: 'token-fixture', session: 'session-fixture', fullscreen: false, projection: 'perspective', projectId: 'sample', handPolicy: 'off' };
    await navigate(`${panel.url}preview-hold.html?token=token-fixture&session=session-fixture`, `document.title==='XR Build Preview'`); await sleep(500);
    assert.equal(await evaluate('location.pathname'), '/preview-hold.html'); assert.equal(await evaluate('document.body.innerText.trim()'), '');
    core.previewProjection.release = `${panel.url}preview/sample/?opened=1`; await until(`location.pathname==='/preview/sample/'`); core.previewProjection = null;
  });
});
