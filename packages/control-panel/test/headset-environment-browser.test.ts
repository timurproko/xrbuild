import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { headsetInputsOf, readProject } from '../src/projects.ts';
import { projectRunOperation } from '../src/run-operation-snapshot.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const headsetPackager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } };

// The real Display form of a Headset app: the Environment Color swatch sits under Output only in VR at laptop and narrow width,
// opens the shared picker from the keyboard, saves each edit as the portable Headset value, and MR offers Brightness and Tint in its place without discarding the Color.
test('Display shows the Environment Color under VR Output, saves each edit and keeps it across MR', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: headsetPackager as any, run: HEADSET_DECLARATION }], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (condition: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(condition); };
    const saved = async () => (await f.request('GET', '/api/projects/launcher/portable-run')).json.values?.general?.environment;
    const untilSaved = async (expected: object) => {
      for (let i = 0; i < 160; i++) { const value = await saved(); if (JSON.stringify(value) === JSON.stringify(expected)) return; await sleep(50); }
      assert.deepEqual(await saved(), expected);
    };
    const field = (name: string) => `document.querySelector('#component-settings [name="${name}"]')`;
    const choose = async (name: string, label: string) => {
      const listed = `[...document.querySelectorAll('.dropdown-list [role="option"]')].some(e => e.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!${field(name)}.closest('.dropdown').querySelector('.dropdown-btn').disabled`);
      await evaluate(`${field(name)}.closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(listed);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e => e.textContent.trim() === ${JSON.stringify(label)}).click()`);
    };
    let width = 1440;
    const capture = async (name: string) => {
      if (!process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY) return;
      const card = await evaluate(`(() => { const r = document.querySelector('#component-settings').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 900) }; })()`);
      const image = await send('Page.captureScreenshot', { format: 'png', clip: { ...card, scale: 1 } });
      await writeFile(path.join(process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY, `${name}-${width}.png`), Buffer.from(image.data, 'base64'));
    };
    const resize = async (next: number) => { width = next; await send('Emulation.setDeviceMetricsOverride', { width, height: 1100, deviceScaleFactor: 1, mobile: false }); await sleep(250); };
    const press = async (key: string, code: number, text?: string) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
    };
    const settle = () => until(`!document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('button.proj.selected')?.dataset.id === 'launcher' && !!${field('display')}`);
    await until(`!!document.querySelector('[data-choice="webxr:headset"]') && !document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    await sleep(100);
    await evaluate(`window.__headsetViewRead = false; document.addEventListener('run-settings-shown', e => { if (e.detail.id === 'launcher') window.__headsetViewRead = true; }); document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!${field('headsetMode')} && window.__headsetViewRead`);
    await settle();

    // MR is the default Output: Environment offers Brightness and Tint at their defaults, and no Color.
    assert.equal(await evaluate(`${field('headsetMode')}.value`), 'mr');
    assert.equal(await evaluate(`!!${field('environmentColor')}`), false, 'MR has no Color');
    assert.deepEqual(await evaluate(`['environmentBrightness', 'environmentTint', 'environmentTintStrength'].map(name => document.querySelector('#component-settings [name="' + name + '"]')?.value)`), ['100', '#ff9a4a', '0'], 'MR offers Brightness and Tint at their defaults');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [data-component-color="environmentTint"]')`), true, 'Tint has a swatch');

    await choose('headsetMode', 'VR');
    await until(`!!${field('environmentColor')}`);
    const geometry = () => evaluate(`(() => {
      const root = document.querySelector('#component-settings'), output = root.querySelector('[name="headsetMode"]').closest('.dropdown').getBoundingClientRect(),
        swatch = root.querySelector('[data-component-color="environmentColor"]'), round = swatch.getBoundingClientRect(),
        heading = [...root.querySelectorAll('.runtime-environment .label')].map(e => e.textContent.trim());
      return { under: round.top >= output.bottom - 1, inside: round.right <= document.documentElement.clientWidth + 1 && round.left >= 0, heading, noViewType: !root.querySelector('[name="environmentView"]') && !root.querySelector('[name="environmentPreset"]'), overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 };
    })()`);
    const laptop = await geometry();
    assert.deepEqual(laptop, { under: true, inside: true, heading: ['Environment'], noViewType: true, overflow: true }, 'laptop layout');
    await capture('display-color');
    await resize(390);
    await capture('display-color');
    assert.deepEqual(await geometry(), { under: true, inside: true, heading: ['Environment'], noViewType: true, overflow: true }, 'narrow layout');
    await resize(1440);

    // The keyboard reaches the Color swatch after Output, Enter opens the shared picker, and the picker edits the saved Color.
    await evaluate(`${field('headsetMode')}.closest('.dropdown').querySelector('.dropdown-btn').focus()`);
    await press('Tab', 9);
    assert.equal(await evaluate(`document.activeElement === document.querySelector('#component-settings [data-component-color="environmentColor"]')`), true, 'Tab from Output lands on the Color swatch');
    await press('Enter', 13, '\r');
    await until(`!!document.querySelector('.ds-color-popover') && document.activeElement?.closest('.ds-color-popover')`);
    await evaluate(`(() => { const hex = document.querySelector('.ds-color-popover .ds-color-hex'); hex.focus(); hex.select(); })()`);
    await send('Input.insertText', { text: '#336699' });
    await press('Enter', 13, '\r');
    await until(`!document.querySelector('.ds-color-popover')`);
    await untilSaved({ color: '#336699' });
    await settle();
    await capture('display-color-picked');

    const run = runSettingsClient(f.server.url);
    const admitted = async () => {
      const project = (await readProject(f.local, 'launcher', 'unsorted'))!, { receipt } = await run.view('launcher');
      return headsetInputsOf(projectRunOperation(project.manifest!, await f.server.panel.runSettings.capture(project, 'headset-run', receipt)));
    };
    assert.deepEqual((await admitted()).environment, { color: '#336699' }, 'the saved Color is what a Run is admitted with');
    assert.equal((await admitted()).mode, 'vr');
    // Save preset, Reset to defaults and Apply through the Run presets routes: reset clears the Environment, apply brings it back.
    const { platform, values } = await run.view('launcher');
    const presetId = await run.addPreset('launcher', platform, 'Blue backdrop', values);
    const edit = async (body: object) => { const { workingRevision, libraryRevision } = await run.view('launcher'); return run.request('PUT', '/api/projects/launcher/portable-run', { platform, revision: workingRevision, ...(body.action === 'apply' ? { libraryRevision } : {}), ...body }); };
    assert.equal((await edit({ action: 'clear' })).status, 200);
    assert.equal((await admitted()).environment, undefined, 'after Reset to defaults a Run is admitted with the app\'s own backdrop');
    assert.equal((await edit({ action: 'apply', presetId })).status, 200);
    assert.deepEqual((await admitted()).environment, { color: '#336699' }, 'Apply admits the saved preset\'s Environment');
    await choose('headsetMode', 'MR');
    await until(`!${field('environmentColor')} && !!${field('environmentBrightness')}`);
    await capture('display-mr');
    await resize(390);
    await capture('display-mr');
    await resize(1440);
    assert.deepEqual(await saved(), { color: '#336699' }, 'MR keeps the saved Environment');
    // Each MR value is saved beside the Color, Headset only, and left out again at its default.
    const type = async (name: string, value: string) => { await evaluate(`(() => { const input = ${field(name)}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
    await type('environmentBrightness', '60');
    await untilSaved({ color: '#336699', brightness: 60 });
    await type('environmentTintStrength', '40');
    await untilSaved({ color: '#336699', brightness: 60, tintStrength: 40 });
    assert.deepEqual((await admitted()).environment, { color: '#336699', mr: { brightness: 60, tint: '#ff9a4a', strength: 40 } }, 'a Run is admitted with the MR look beside the Color');
    await type('environmentBrightness', '100');
    await type('environmentTintStrength', '0');
    await untilSaved({ color: '#336699' });
    assert.deepEqual((await admitted()).environment, { color: '#336699' }, 'values at their defaults are not admitted');
    await type('environmentTint', '#445566');
    await untilSaved({ color: '#336699', tint: '#445566', tintStrength: 25 });
    await until(`${field('environmentTintStrength')}.value === '25'`);
    await type('environmentTintStrength', '0');
    await untilSaved({ color: '#336699', tint: '#445566' });
    await until(`!${field('environmentTint')}.disabled`);
    await type('environmentTint', '#ff9a4a');
    await untilSaved({ color: '#336699', tintStrength: 25 });
    await until(`!${field('environmentTintStrength')}.disabled`);
    await type('environmentTintStrength', '0');
    await untilSaved({ color: '#336699' });
    await choose('headsetMode', 'VR');
    await until(`!!${field('environmentColor')}`);
    assert.equal(await evaluate(`${field('environmentColor')}.value`), '#336699', 'VR brings the Color back');

    // The saved Environment is what the page shows again after a reload, and the form offered Environment only once VR was chosen.
    await untilSaved({ color: '#336699' });
    await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`${field('environmentColor')}?.value === '#336699'`);

    // Build shows the same Environment group, the same way at both widths, and MR shows Brightness and Tint there too.
    await evaluate(`localStorage.setItem('panel.surface', 'build')`);
    await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected') === 'true'`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`${field('environmentColor')}?.value === '#336699'`);
    assert.deepEqual(await geometry(), { under: true, inside: true, heading: ['Environment'], noViewType: true, overflow: true }, 'Build laptop layout');
    await capture('build-color');
    await resize(390);
    await capture('build-color');
    assert.deepEqual(await geometry(), { under: true, inside: true, heading: ['Environment'], noViewType: true, overflow: true }, 'Build narrow layout');
    await resize(1440);
    await choose('headsetMode', 'MR');
    await until(`!${field('environmentColor')}`);
    await capture('build-mr');
    await resize(390);
    await capture('build-mr');
  });
});

// The same synthetic draw report for Output MR: only the control whose value waits is disabled, saying Refreshing, and a Tint pick at Strength 0% sends Strength 25% with it.
test('Display MR controls while the app runs: only the waiting control is disabled, and a Tint pick at 0% raises Strength in the same request', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  panel.packagers = { found: [{ dir: f.core, packager: headsetPackager as any, run: HEADSET_DECLARATION }], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const run = runSettingsClient(f.server.url);
  await run.platform('launcher', 'headset');
  const { values } = await run.view('launcher');
  await run.choose('launcher', { ...values, general: { ...values.general, mode: 'mr' } });
  panel.runner.set({ projectId: 'launcher', platform: 'headset', phase: 'running', startedMs: Date.now(), headset: { stage: 'frame', pageLoaded: true, frameReady: true, frameDocument: '11111111-1111-4111-8111-111111111111', environmentSession: 1 } });
  panel.headsetStartup = { receive: () => 204 };
  const held = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset ?? {};
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } } } };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const control = (name: string) => `document.querySelector('#component-settings [name="${name}"]')`, settings = `document.querySelector('.runtime-settings').textContent`;
    const until = async (condition: string, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(`${condition}\n${await evaluate(`document.querySelector('.runtime-settings')?.innerText`)}`); };
    const open = async () => {
      await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
      await until(`!!${control('environmentBrightness')} && !${control('environmentBrightness')}.disabled`);
    };
    const enter = async (type: string) => send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    const pick = async (hex: string) => {
      const swatch = `document.querySelector('#component-settings [data-component-color="environmentTint"]')`;
      await until(`(document.querySelector('.ds-color-popover .ds-color-hex') || ${swatch}.click()) && !!document.querySelector('.ds-color-popover .ds-color-hex')`);
      await evaluate(`(() => { const hex = document.querySelector('.ds-color-popover .ds-color-hex'); hex.focus(); hex.select(); })()`);
      await send('Input.insertText', { text: hex });
      await enter('keyDown'); await enter('keyUp');
    };
    const pending = async () => { for (let i = 0; i < 100; i++) { const id = (await held()).environment?.requestId; if (id) return id as string; await sleep(50); } return assert.fail('no pick was held'); };
    // The headset confirmed Output MR for this page, which is what admits an MR look.
    panel.setRuntimeSettings('launcher', { headset: { ...((await held()) as object), confirmedMode: { requestId: '00000000-0000-4000-8000-000000000001', document: '11111111-1111-4111-8111-111111111111', mode: 'mr' } } });
    await open();
    const type = async (name: string, value: string) => { await evaluate(`(() => { const input = ${control(name)}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
    const disabled = async () => evaluate(`['environmentBrightness', 'environmentTint', 'environmentTintStrength'].map(name => document.querySelector('#component-settings [name="' + name + '"]').disabled)`);

    const shoot = async (name: string) => { if (!process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY) return; await evaluate(`${control('environmentBrightness')}.scrollIntoView({ block: 'center' })`); await writeFile(path.join(process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY, name), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    // A Brightness change waits for the frame: only Brightness is disabled, saying Refreshing; the other two stay usable.
    await type('environmentBrightness', '60');
    await until(`${settings}.includes('Refreshing')`);
    assert.deepEqual(await disabled(), [true, false, false], 'only the waiting control is disabled');
    await shoot('display-mr-refreshing.png');
    const first = await pending();
    assert.deepEqual((await held()).environment?.mr, { brightness: 60, tint: '#ff9a4a', strength: 0 });
    assert.equal(panel.headsetFrame('', { stage: `environment:${first}:ok` }), 204);
    await until(`!${settings}.includes('Refreshing')`);
    assert.deepEqual(await disabled(), [false, false, false]);

    // A Tint pick at Strength 0% sends the raised Strength with it, and the field shows it.
    await pick('#aa5522');
    await until(`${settings}.includes('Refreshing')`);
    assert.deepEqual((await held()).environment?.mr, { brightness: 60, tint: '#aa5522', strength: 25 }, 'the tint and the raised Strength are one request');
    await until(`${control('environmentTintStrength')}.value === '25'`);
    await shoot('display-mr-tint-pick.png');
    assert.equal((await run.view('launcher')).values.general.environment, undefined, 'nothing was saved');
  });
});

// A synthetic draw report exercises the real settings receipt, not a headset renderer: the swatch keeps the confirmed Color and is disabled
// saying Refreshing until that receipt arrives, and an unconfirmed pick, also one a reloaded panel adopts, warns at its original deadline.
test('Display swatch while the app runs: confirmed Color stays, Refreshing holds it, an unconfirmed pick warns, a reloaded panel adopts a pending pick', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  panel.packagers = { found: [{ dir: f.core, packager: headsetPackager as any, run: HEADSET_DECLARATION }], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const run = runSettingsClient(f.server.url);
  await run.platform('launcher', 'headset');
  const { values } = await run.view('launcher');
  await run.choose('launcher', { ...values, general: { ...values.general, mode: 'vr', environment: { color: '#336699' } } });
  panel.runner.set({ projectId: 'launcher', platform: 'headset', phase: 'running', startedMs: Date.now(), headset: { stage: 'frame', pageLoaded: true, frameReady: true, frameDocument: '11111111-1111-4111-8111-111111111111', environmentSession: 1 } });
  panel.headsetStartup = { receive: () => 204 };
  const held = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset ?? {};
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } } } };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const swatch = `document.querySelector('#component-settings [data-component-color="environmentColor"]')`, settings = `document.querySelector('.runtime-settings').textContent`;
    const until = async (condition: string, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(`${condition}\n${await evaluate(`document.querySelector('.runtime-settings')?.innerText`)}`); };
    const open = async (refreshing: boolean) => {
      await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
      await until(`!!${swatch} && ${settings}.includes('Refreshing') === ${refreshing} && ${swatch}.disabled === ${refreshing}`);
    };
    const enter = async (type: string) => send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    const pick = async (hex: string) => {
      await until(`(document.querySelector('.ds-color-popover .ds-color-hex') || ${swatch}.click()) && !!document.querySelector('.ds-color-popover .ds-color-hex')`);
      await evaluate(`(() => { const hex = document.querySelector('.ds-color-popover .ds-color-hex'); hex.focus(); hex.select(); })()`);
      await send('Input.insertText', { text: hex });
      await enter('keyDown'); await enter('keyUp');
    };
    const pending = async () => { for (let i = 0; i < 100; i++) { const id = (await held()).environment?.requestId; if (id) return id as string; await sleep(50); } return assert.fail('no pick was held'); };
    await open(false);

    // A first pick: Refreshing and disabled until the frame's report, then the new Color.
    await pick('#aa5522');
    await until(`${settings}.includes('Refreshing') && ${swatch}.disabled`);
    assert.equal(panel.headsetFrame('', { stage: `environment:${await pending()}:ok` }), 204);
    await until(`!${settings}.includes('Refreshing') && !${swatch}.disabled && ${swatch}.dataset.colorValue === '#aa5522'`);

    // A pick nothing confirms: the confirmed Color stays, then the warning shows and the swatch works again.
    await pick('#225588');
    await until(`${settings}.includes('Refreshing') && ${swatch}.disabled`);
    assert.equal(await evaluate(`${swatch}.dataset.colorValue`), '#aa5522');
    if (process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY) {
      await evaluate(`${swatch}.scrollIntoView({ block: 'center' })`);
      await writeFile(path.join(process.env.XRB_ENVIRONMENT_EVIDENCE_DIRECTORY, 'display-color-refreshing.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
    await until(`${settings}.includes('Could not confirm Environment') && !${swatch}.disabled`, 14000);
    assert.equal(await evaluate(`${swatch}.dataset.colorValue`), '#aa5522', 'the warning leaves the confirmed Color shown');

    // A reloaded panel adopts a pick that is still waiting: the confirmed Color stays, and the warning comes at the pick's original deadline, not a renewed one.
    await pick('#884422');
    for (let i = 0; i < 100 && (await held()).environment?.color !== '#884422'; i++) await sleep(50);
    const sent = (await held()).environment?.sent as number;
    assert.equal((await held()).environment?.color, '#884422', 'the host holds the pick before the panel reloads');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const read = fetch; window.fetch = async (...args) => { const response = await read(...args); if (String(args[0]).endsWith('/runtime-settings') && !args[1]?.method) response.clone().json().then(data => { if (data?.headset?.environment?.color === '#884422') setTimeout(() => { window.__adopted = true; }, 0); }); return response; };` });
    await sleep(3000);
    await open(true);
    await until(`window.__adopted === true`);
    assert.deepEqual(await evaluate(`[${swatch}.dataset.colorValue, ${swatch}.disabled, ${settings}.includes('Refreshing')]`), ['#aa5522', true, true], 'the reloaded panel keeps the confirmed Color while the adopted pick refreshes');
    await until(`${settings}.includes('Could not confirm Environment') && !${swatch}.disabled`, 14000);
    assert.ok(Date.now() - sent < 9500, 'the warning follows the original send deadline, not a new wait from the reload');
    assert.equal(await evaluate(`${swatch}.dataset.colorValue`), '#aa5522');
    assert.equal((await run.view('launcher')).values.general.environment?.color, '#336699', 'none of the live picks was saved');
  });
});
