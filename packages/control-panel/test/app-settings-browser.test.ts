import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import type { RunState } from '../src/host-runner.ts';
import { HttpError } from '../src/http.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

const appSettings = [
  { id: 'palette', label: 'Palette', type: 'enum', choices: [{ id: 'warm', label: 'Warm' }, { id: 'cool', label: 'Cool' }], default: 'warm' },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
  { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 1, step: 0.1, default: 0.5 },
];

test('generated App controls save idle values and overlay only the active run', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings }, bundled: { name: 'Locked', appSettings }, plain: { appSettings: [] } });
  const runner = f.server.panel.runner as any, idle = runner.state();
  t.after(() => { runner.s = idle; });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    const open = async (id: string) => {
      await navigate(f.server.url, `!!document.querySelector('[data-id="${id}"]')`);
      await evaluate(`document.querySelector('[data-id="${id}"]').click()`);
      await until(`!!document.querySelector('#component-settings') && document.querySelector('[data-id="${id}"]').getAttribute('aria-current') !== 'false'`, 'Settings opened');
    };
    const field = (id: string) => `document.querySelector('[name="appSettings.${id}"]')`;
    const card = `document.querySelector('.app-settings-card')`;
    const change = (id: string, value: string) => evaluate(`(() => { const input = ${field(id)}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await open('launcher');
    await until(`!!${card} && !!${field('palette')}`, 'App card generated');
    assert.deepEqual(await evaluate(`[${field('palette')}.value, ${field('music')}.checked, ${field('volume')}.type, ${field('volume')}.value, ${field('volume')}.step]`), ['warm', true, 'number', '0.5', '0.1']);
    assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs [data-tab="render"]')`), true);
    assert.deepEqual(await evaluate(`(() => { const app = document.querySelector('[data-settings-key="app"]'), parts = [...app.querySelectorAll('#app-sections > .settings-subgroup')];
      return { headings: [...app.querySelectorAll('h2')].map(h => h.textContent), parts: parts.map(g => [g.classList.contains('app-own-settings') ? 'own' : g.dataset.settingsLibrary, g.querySelector(':scope > h3')?.textContent ?? null, getComputedStyle(g).borderTopWidth]),
        own: !!parts[0]?.querySelector('[name="appSettings.palette"]'), theme: !!parts[1]?.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'), tabs: [...document.querySelectorAll('.settings-section-tabs [role="tab"]')].filter(t => /ui kit|left|right/i.test(t.textContent)).length }; })()`),
      { headings: ['App'], parts: [['own', null, '0px'], ['bundled:ui-kit', 'UI Kit', '1px'], [null, 'AI', '1px']], own: true, theme: true, tabs: 0 });
    assert.deepEqual(await evaluate(`(() => {
      const kit = document.querySelector('.app-settings-card .app-own-settings + .settings-subgroup');
      return [kit.getBoundingClientRect().top - kit.previousElementSibling.getBoundingClientRect().bottom, getComputedStyle(kit).paddingTop];
    })()`), [16, '12px'], 'the App divider has the same insets as plugin settings');
    await change('palette', 'cool');
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.palette !== 'cool'; i++) await sleep(30);
    assert.deepEqual((await f.get()).manifest.appSettingValues, { palette: 'cool' });
    await open('launcher');
    await until(`${field('palette')}?.value === 'cool'`, 'idle setting survives reload');
    const run = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
    runner.s = run; f.server.hub.send('run', run);
    await until(`!!document.querySelector('[data-run-locked]') && !${field('volume')}.disabled`, 'run is active and App remains editable');
    await evaluate(`(${field('music')}.click(), undefined)`);
    await change('volume', '0.8');
    for (let i = 0; i < 100 && f.server.panel.runtimeSettings('launcher')?.appSettings?.volume !== 0.8; i++) await sleep(30);
    assert.deepEqual(f.server.panel.runtimeSettings('launcher')?.appSettings, { music: false, volume: 0.8 });
    await open('launcher');
    await until(`${field('music')}?.checked === false && ${field('volume')}?.value === '0.8'`, 'live values hydrate after reload');
    runner.s = idle; f.server.hub.send('run', idle);
    await until(`${field('music')}?.checked === true && ${field('volume')}?.value === '0.5'`, 'Stop restores the saved defaults');
    assert.deepEqual((await f.get()).manifest.appSettingValues, { palette: 'cool' });

    await open('plain');
    await until(`!!${card} && JSON.stringify([...document.querySelectorAll('#app-sections > section')].map(s => s.dataset.appSection)) === '["ai"]' && !document.querySelector('[data-settings-key="app"] [name="domain"]') && !document.querySelector('[data-settings-key="app"] .settings-empty, [data-settings-key="app"] [name^="appSettings."]')`, 'an App without declared settings shows AI alone: Domain lives in Other');
    await open('bundled:launcher');
    await until(`!!${card} && ${field('volume')}?.disabled === false`, 'embedded App controls are editable');
    assert.equal(await evaluate(`${field('palette')}.parentElement.querySelector('button').disabled || ${field('music')}.disabled`), false);
    assert.equal((await f.get('bundled:launcher')).readOnly, true);
    await change('volume', '0.8');
    await until(`fetch('/api/projects/bundled%3Alauncher').then(r=>r.json()).then(p=>!p.readOnly && p.manifest.appSettingValues?.volume===0.8)`, 'idle save creates an editable working copy');
    assert.equal(JSON.parse(await fs.readFile(path.join(f.source, 'xrb-project.json'), 'utf8')).appSettingValues, undefined);
    const p = await f.get();
    const headset = await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset' }, mtimeMs: p.manifestMtimeMs });
    assert.equal(headset.status, 200);
    await open('launcher');
    await until(`!!${card} && !document.querySelector('.settings-section-tabs [data-tab="render"]')`, 'Headset App card is independent of Render');
  });
});

test('a bounded App slider reads, steps, saves, and edits only the active run', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const settings = [...appSettings,
    { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, default: 60, control: 'slider', unit: '%' },
    { id: 'fixed', label: 'Fixed', type: 'number', min: 3, max: 3, step: 1, default: 3, control: 'slider' },
    { id: 'oneStep', label: 'No second value', type: 'number', min: 0, max: 1, step: 2, default: 0, control: 'slider' },
    { id: 'fraction', label: 'Fraction', type: 'number', min: 0.1, max: 0.3, step: 0.2, default: 0.3, control: 'slider' },
  ];
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings: settings }, bundled: { name: 'Locked', appSettings: settings } });
  const { panel, server, hub } = f.server;
  const runner = panel.runner as unknown as { s: RunState; state(): RunState };
  const idle = runner.state();
  const setRun = (run: RunState) => { runner.s = run; hub.send('run', run); };
  t.after(() => setRun(idle));
  let manifestWrites = 0, liveWrites = 0, refuseLive = false;
  const liveRejection = Promise.withResolvers<void>();
  server.on('request', req => {
    if (req.method === 'PUT' && req.url === '/api/projects/launcher/manifest') manifestWrites++;
    if (req.method === 'PUT' && req.url === '/api/projects/launcher/runtime-settings') liveWrites++;
  });
  const setRunSettings = panel.setRunSettings.bind(panel);
  panel.setRunSettings = async (project, run, body) => {
    if (refuseLive) {
      await liveRejection.promise;
      throw new HttpError(409, 'Rejected fixture value');
    }
    return setRunSettings(project, run, body);
  };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (check: () => Promise<unknown>, message: string) => {
      for (let i = 0; i < 140; i++) { if (await check()) return; await sleep(50); }
      assert.fail(message);
    };
    const field = (id: string) => `document.querySelector('[name="appSettings.${id}"]')`;
    const number = field('masterVolume');
    const range = (id: string) => `${field(id)}?.closest('.app-setting-range-row').querySelector('[type="range"]')`;
    const slider = range('masterVolume'), readout = `${slider}.parentElement.querySelector('[data-app-setting-value]')`;
    const open = async (id: string) => {
      const app = `document.querySelector('#projects [data-id="${id}"]')`;
      await navigate(f.server.url, `!!${app}`);
      await evaluate(`${app}.click()`);
      await until(() => evaluate(`!!${slider}?.getClientRects().length && document.body.dataset.panelLoaded !== undefined`), 'App settings visible');
    };
    // Requested: the stepper already shows the number, so the slider's end shows only the unit ('%', not '60%').
    const see = (value: number) => evaluate(`${slider}?.value === '${value}' && ${number}.value === '${value}' && ${readout}.textContent === '%' && ${slider}.getAttribute('aria-valuetext') === '${value}%'`);
    const arrow = async (key: 'ArrowLeft' | 'ArrowRight') => {
      const info = { key, code: key, windowsVirtualKeyCode: key === 'ArrowLeft' ? 37 : 39 };
      await send('Input.dispatchKeyEvent', { ...info, type: 'keyDown' });
      await send('Input.dispatchKeyEvent', { ...info, type: 'keyUp' });
    };
    await open('launcher');
    assert.deepEqual(await evaluate(`[${number}.type, ${slider}.type, ${slider}.name, ${slider}.min, ${slider}.max, ${slider}.step, ${field('volume')}.type, ${field('fixed')}.type]`),
      ['number', 'range', '', '0', '100', '1', 'number', 'number']);
    assert.equal(await see(60), true);
    const { nodes }: { nodes: { role?: { value: string }; name?: { value: string }; value?: { value: number } }[] } = await send('Accessibility.getFullAXTree');
    assert.ok(nodes.some(node => node.role?.value === 'slider' && node.name?.value === 'Master volume' && node.value?.value === 60));
    await evaluate(`${number}.closest('.ds-number-control').querySelector('[data-number-step="up"]').click()`);
    assert.equal(await see(61), true);
    await until(async () => (await f.get()).manifest.appSettingValues?.masterVolume === 61, 'stepper edit saves the shared value');
    await evaluate(`${number}.value = '101'; ${number}.dispatchEvent(new Event('change', { bubbles: true }))`);
    assert.equal(await see(61), true, 'invalid number restores the current value');
    await evaluate(`${slider}.focus()`);
    await arrow('ArrowLeft');
    assert.equal(await see(60), true);
    await arrow('ArrowRight');
    assert.equal(await see(61), true);
    await arrow('ArrowRight');
    assert.equal(await see(62), true, 'focus survives repeat keyboard edits');
    await until(async () => (await f.get()).manifest.appSettingValues?.masterVolume === 62, 'keyboard edit saved as a number');

    await open('launcher');
    assert.equal(await see(62), true, 'idle slider and stepper hydrate from the saved value');
    const savedWrites = manifestWrites;
    // Hold the real initial hydration snapshot until a live pointer edit has already reached the server.
    await evaluate(`(() => {
      const realFetch = window.fetch;
      const gate = new Promise(resolve => { window.releaseSliderHydration = resolve; });
      window.fetch = async (url, init) => {
        const response = await realFetch(url, init);
        if (url !== '/api/projects/launcher/runtime-settings' || init?.method !== 'GET') return response;
        window.fetch = realFetch;
        window.sliderHydrationWaiting = true;
        await gate;
        return response; // Keep the discovery headers read by the panel's API client.
      };
    })()`);
    setRun({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
    await until(() => evaluate(`window.sliderHydrationWaiting && !!document.querySelector('[data-run-locked]') && !${slider}.disabled`), 'run is active and initial hydration is waiting');
    await evaluate(`${slider}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    const { x, y, width } = await evaluate(`(() => { const r = ${slider}.getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, width: r.width }; })()`);
    assert.equal(await evaluate(`document.elementFromPoint(${x + width * 0.62}, ${y}) === ${slider}`), true, 'the thumb is in the viewport');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x + width * 0.62), y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x + width * 0.8), y, button: 'left', buttons: 1 });
    await until(() => evaluate(`Number(${slider}.value) > 62`), 'the pointer moved the slider');
    const beforeHydration = await evaluate(`Number(${slider}.value)`);
    await until(async () => panel.runtimeSettings('launcher')?.appSettings?.masterVolume === beforeHydration, 'the first move reaches the app');
    await evaluate(`(async () => {
      window.capturedVolumeSlider = ${slider};
      window.releaseSliderHydration();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    assert.equal(await evaluate(`window.capturedVolumeSlider === ${slider}`), true, 'hydration must not replace the input during capture');
    const endX = Math.round(x + width * 0.93);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: endX, y, button: 'left', buttons: 1 });
    await until(() => evaluate(`Number(${slider}.value) > ${beforeHydration}`), 'the same gesture keeps moving the slider after hydration');
    const dragged = await evaluate(`Number(${slider}.value)`);
    assert.equal(await see(dragged), true);
    await until(async () => panel.runtimeSettings('launcher')?.appSettings?.masterVolume === dragged, 'post-hydration move reaches the app before release');
    const dragWrites = liveWrites;
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: endX, y, button: 'left', clickCount: 1 });
    await until(() => evaluate(`window.capturedVolumeSlider !== ${slider}`), 'the deferred hydration redraw runs after release');
    assert.equal(await see(dragged), true);
    assert.deepEqual(await evaluate(`[${field('oneStep')}.type, ${range('fraction')}.type, ${field('fraction')}.value]`), ['number', 'range', '0.3'], 'range requires a reachable second value, including exact decimal steps');
    assert.equal(await evaluate(`!!${range('fraction')}.parentElement.querySelector('[data-app-setting-value]')`), false, 'a slider without a unit repeats nothing after it');
    assert.equal(liveWrites, dragWrites, 'change does not duplicate the live input');
    assert.equal(manifestWrites, savedWrites, 'the drag writes no manifest');

    await open('launcher');
    await until(() => see(dragged), 'live range and stepper hydrate during the same run');
    refuseLive = true;
    await evaluate(`${slider}.focus()`);
    await arrow('ArrowLeft');
    await until(async () => liveWrites > dragWrites, 'live edit awaiting refusal');
    await evaluate(`${number}.focus(); ${number}.select()`);
    await send('Input.insertText', { text: '73' });
    liveRejection.resolve();
    await until(() => evaluate(`${slider}.value === '${dragged}' && ${slider}.getAttribute('aria-valuetext') === '${dragged}%'`), 'a refused live edit restores the last accepted value');
    assert.deepEqual(await evaluate(`[${number}.value, document.activeElement === ${number}]`), ['73', true], 'live rollback keeps newer typing');
    await evaluate(`${number}.select()`);
    await send('Input.insertText', { text: '101' });
    await evaluate(`${number}.blur()`);
    assert.equal(await see(dragged), true, 'rejecting the draft restores the accepted live number');
    refuseLive = false;
    setRun(idle);
    await until(() => see(62), 'Stop restores the saved slider and stepper');
    assert.deepEqual((await f.get()).manifest.appSettingValues, { masterVolume: 62 });
    await open('bundled:launcher');
    assert.equal(await evaluate(`${slider}.disabled || ${number}.disabled`), false);
    assert.equal(await see(60), true);
    const bundledId = 'bundled:launcher';
    setRun({ ...idle, projectId: bundledId, phase: 'running', startedMs: Date.now() });
    try {
      await until(() => evaluate(`!!document.querySelector('[data-run-locked]')`), 'the embedded app is running');
      await evaluate(`(() => { const range = ${slider}; range.value = '75'; range.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await until(async () => panel.runtimeSettings(bundledId)?.appSettings?.masterVolume === 75, 'slider input reaches the embedded run before change');
      const bundled = await f.get(bundledId);
      assert.equal(bundled.readOnly, true);
      assert.equal(bundled.manifest.appSettingValues, undefined);
    } finally { setRun(idle); }
    await until(() => see(60), 'Stop restores the embedded app default');
  });
});

test('App slider number drafts survive project refresh and late rejection; a valid commit clears the error', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const volume = { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 100, step: 1, default: 60, control: 'slider', unit: '%' };
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings: [volume] } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const number = `document.querySelector('[name="appSettings.volume"]')`;
    const slider = `document.querySelector('[data-app-setting-range]')`;
    const until = async (js: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(js);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!${number}?.closest('.app-settings-card') && !${number}.disabled && document.body.dataset.panelLoaded !== undefined`);
    await evaluate(`(() => {
      const actual = window.fetch;
      window.writes = [];
      window.fetch = async (url, init) => {
        if (init?.method === 'PUT' && url === '/api/projects/launcher/manifest') {
          window.writes.push(JSON.parse(init.body).manifest.appSettingValues.volume);
          if (window.writes.length === 1) {
            await new Promise(resolve => { window.rejectStep = resolve; });
            return Response.json({ error: 'Rejected', fields: [{ field: 'appSettingValues.volume', message: 'Rejected volume' }] }, { status: 400 });
          }
        }
        return actual(url, init);
      };
    })()`);
    const type = async (text: string) => {
      await evaluate(`${number}.focus(); ${number}.select()`);
      await send('Input.insertText', { text });
    };
    await type('7');
    await evaluate(`window.originalRow = document.querySelector('#projects [data-id="launcher"]'); void 0`);
    f.server.hub.send('projects-changed', {});
    await until('!window.originalRow.isConnected');
    assert.deepEqual(await evaluate(`[document.activeElement === ${number}, ${number}.value, ${slider}.value, window.writes]`), [true, '7', '7', []]);
    await type('101');
    await evaluate(`${number}.blur()`);
    assert.equal(await evaluate(`${number}.value`), '60', 'invalid draft rejected without a write');
    await evaluate(`${number}.closest('.ds-number-control').querySelector('[data-number-step="up"]').click()`);
    await until('!!window.rejectStep');
    assert.deepEqual(await evaluate('window.writes'), [61]);
    await type('73');
    await evaluate('window.rejectStep()');
    await until(`${number}.getAttribute('aria-invalid') === 'true'`);
    assert.deepEqual(await evaluate(`[document.activeElement === ${number}, ${number}.value, ${slider}.value, ${slider}.getAttribute('aria-valuetext')]`), [true, '73', '60', '60%']);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until('window.writes.length === 2');
    assert.deepEqual(await evaluate('window.writes'), [61, 73]);
    assert.deepEqual(await evaluate(`[${slider}.value, ${slider}.getAttribute('aria-valuetext'), ${number}.hasAttribute('aria-invalid'), !!${number}.closest('.ds-field-label').querySelector('.field-error')]`), ['73', '73%', false, false]);
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.volume !== 73; i++) await sleep(30);
    assert.equal((await f.get()).manifest.appSettingValues?.volume, 73);
  });
});

test('an invalidated manifest removes Start without discarding a draft or blocking Stop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings } });
  const runner = f.server.panel.runner as unknown as { s: RunState; state(): RunState; stop(): Promise<void> };
  const idle = runner.state();
  const setRun = (run: RunState) => { runner.s = run; f.server.hub.send('run', run); };
  runner.stop = async () => { setRun(idle); };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const volume = `document.querySelector('[name="appSettings.volume"]')`;
    const button = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const modal = `Array.from(document.querySelectorAll('dialog[open]')).find(dialog => dialog.textContent.includes('Something went wrong'))`;
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      document.addEventListener('ds-events', event => { window.appsEvents = event.detail; });
      const realFetch = window.fetch;
      window.startAttempts = 0;
      window.fetch = async (url, init) => {
        if (init?.method === 'POST' && /^\\/api\\/projects\\/.*\\/(run|preview)$/.test(new URL(url, location.href).pathname)) {
          window.startAttempts++;
          throw new Error('Unexpected Start for the invalid app');
        }
        return realFetch(url, init);
      };` });
    const launcher = `document.querySelector('#projects [data-id="launcher"]')`;
    await navigate(f.server.url, `!!${launcher}`);
    await evaluate(`${launcher}.click()`);
    await until(`!!${volume} && !${button}.disabled && window.appsEvents?.readyState === EventSource.OPEN && document.body.dataset.panelLoaded !== undefined`, 'app settings and event stream are ready');
    await evaluate(`${volume}.focus(); ${volume}.select();`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await evaluate(`${volume}.blur()`);
    await until(`document.querySelector('#detail').textContent.includes('Enter a finite number')`, 'invalid draft stays editable');

    await fs.writeFile(path.join(f.local, 'xrb-project.json'), 'null');
    f.server.hub.send('projects-changed', {});
    await until(`${launcher}.textContent.includes('Error')`, 'inventory shows the invalid manifest');
    assert.deepEqual(await evaluate(`[${volume}.value, ${button}.hidden, ${button}.disabled]`), ['', true, true]);
    // Even an event from stale enabled UI must not dispatch Start against the current manifest.
    await evaluate(`${button}.disabled = false; ${button}.click();`);
    assert.equal(await evaluate(`${modal}?.textContent ?? null`), null);
    assert.equal(await evaluate('window.startAttempts'), 0);

    setRun({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
    await until(`!${button}.hidden && !${button}.disabled && ${button}.getAttribute('aria-label') === 'Stop'`, 'the active run can still be stopped');
    await evaluate(`${button}.click()`);
    await until(`!!document.querySelector('#detail .errors') && ${button}.hidden`, 'Stop returns to the project-local error');
    assert.equal(runner.state().phase, 'idle');
    assert.equal(await evaluate(`${modal}?.textContent ?? null`), null);
  });
});

test('a rejected App number shows one sentence-cased error drawn by the card, with aria-invalid, until a valid value is entered', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // Intent: the App card is React's, so a field error comes from the card's model and is never a node the page inserts into it.
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const volume = `document.querySelector('[name="appSettings.volume"]')`;
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    const key = async (name: string, code: string, windowsVirtualKeyCode: number) => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode });
    };
    await navigate(f.server.url, `!!document.querySelector('#projects [data-id="launcher"]')`);
    await evaluate(`document.querySelector('#projects [data-id="launcher"]').click()`);
    await until(`!!${volume} && document.body.dataset.panelLoaded !== undefined`, 'the App card shows Volume');
    await evaluate(`${volume}.focus(); ${volume}.select();`);
    await key('Backspace', 'Backspace', 8);
    await evaluate(`${volume}.blur()`);
    const errors = `[...document.querySelectorAll('.app-settings-card .field-error')].map(e => e.textContent)`;
    await until(`${errors}.length > 0`, 'the rejected value shows an error');
    assert.deepEqual(await evaluate(errors), ['Enter a finite number.'], 'one error, sentence-cased');
    assert.equal(await evaluate(`${volume}.getAttribute('aria-invalid')`), 'true');
    // The error sits in the field's own label and was drawn by React, not inserted beside the input.
    assert.equal(await evaluate(`!!${volume}.closest('label')?.querySelector('.field-error')`), true);
    await evaluate(`${volume}.focus(); ${volume}.select();`);
    await send('Input.insertText', { text: '0.4' });
    await evaluate(`${volume}.blur()`);
    await until(`${errors}.length === 0`, 'a valid value clears the error');
    assert.equal(await evaluate(`${volume}.hasAttribute('aria-invalid')`), false);
  });
});

test('an App field focused while the panel is still loading keeps its focus, caret and typed keys through the plugin read redraw', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // Intent: a person can click into a field before the panel's startup reads finish and type into it at once. The
  // startup plugin read redraws the cards; that redraw used to drop the focus, so the first keys went nowhere.
  const settings = [
    { id: 'caption', label: 'Caption', type: 'text', default: 'Hello', maxLength: 40 },
    { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 100, step: 1, default: 60 },
  ];
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings: settings } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    // Each page load holds its first plugin read until the test releases it, so the field is focused inside that window.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const fetch = window.fetch;
      let held = false;
      window.fetch = (url, init) => {
        if (held || String(url) !== '/api/plugins') return fetch(url, init);
        held = true;
        return new Promise(resolve => { window.releasePlugins = () => resolve(fetch(url, init)); });
      };
    }` });
    const focusThenRedraw = async (field: string, focus: string) => {
      await navigate(f.server.url, `!!document.querySelector('#projects [data-id="launcher"]')`);
      await evaluate(`document.querySelector('#projects [data-id="launcher"]').click()`);
      await until(`!!${field} && !!window.releasePlugins`, 'the App card is drawn while the plugin read is held');
      assert.equal(await evaluate('document.body.dataset.panelLoaded'), undefined, 'the startup reads have not finished');
      await evaluate(`window.card = document.querySelector('.app-settings-card'); ${field}.focus(); ${focus}; window.releasePlugins()`);
      await until(`!window.card.isConnected && document.body.dataset.panelLoaded !== undefined`, 'a redraw replaced the cards and the startup reads finished');
    };
    const caption = `document.querySelector('[name="appSettings.caption"]')`;
    await focusThenRedraw(caption, `${caption}.setSelectionRange(2, 2)`);
    assert.deepEqual(await evaluate(`[document.activeElement === ${caption}, ${caption}.selectionStart, ${caption}.selectionEnd]`), [true, 2, 2]);
    await send('Input.insertText', { text: 'XY' });
    assert.equal(await evaluate(`${caption}.value`), 'HeXYllo');

    const volume = `document.querySelector('[name="appSettings.volume"]')`;
    await focusThenRedraw(volume, `${volume}.select()`);
    assert.equal(await evaluate(`document.activeElement === ${volume}`), true);
    await send('Input.insertText', { text: '7' });
    assert.equal(await evaluate(`${volume}.value`), '7');
  });
});

test('a Runtime heading button focused while the panel is still loading keeps its focus through the plugin read redraw, so Tab goes on from it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // Intent: a keyboard user on the Runtime card's Collapse, section tab or Run presets button keeps that focus when a
  // startup answer redraws the card, so the next Tab continues from it. The redraw used to drop focus from controls
  // with no id or name, and Tab then started again inside the new card.
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable' } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    const tab = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); };
    // Each page load holds its first plugin read until the test releases it, so the button is focused inside that window.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const fetch = window.fetch;
      let held = false;
      window.fetch = (url, init) => {
        if (held || String(url) !== '/api/plugins') return fetch(url, init);
        held = true;
        return new Promise(resolve => { window.releasePlugins = () => resolve(fetch(url, init)); });
      };
    }` });
    const heading = (selector: string) => `document.querySelector('#component-settings .settings-owner-heading ${selector}')`;
    const collapse = heading('[data-collapse="settings"]'), presets = heading('[data-presets-button]'), general = heading('[role="tab"][data-tab="general"]');
    const focusThenRedraw = async (button: string, { collapsed }: { collapsed: boolean }) => {
      await navigate(f.server.url, `!!document.querySelector('#projects [data-id="launcher"]')`);
      await evaluate(`localStorage.setItem('panel.appSettingsCollapsed', '${collapsed ? 1 : 0}')`);
      await navigate(f.server.url, `!!document.querySelector('#projects [data-id="launcher"]')`);
      await evaluate(`document.querySelector('#projects [data-id="launcher"]').click()`);
      await until(`!!${button} && !!window.releasePlugins`, 'the Runtime card is drawn while the plugin read is held');
      assert.equal(await evaluate('document.body.dataset.panelLoaded'), undefined, 'the startup reads have not finished');
      await evaluate(`window.card = document.querySelector('#component-settings'); ${button}.focus(); window.releasePlugins()`);
      // Tab skips Display while it refreshes, so the focus journey waits for the dropdown to be usable.
      await until(`document.body.dataset.panelLoaded !== undefined && !document.querySelector('#component-settings .dropdown-btn[aria-busy="true"]')`,
        'the startup reads finished and no Runtime dropdown is refreshing');
      assert.equal(await evaluate(`window.card.isConnected && document.activeElement === ${button}`), true, 'the Runtime heading keeps focus through the redraw');
    };

    await focusThenRedraw(collapse, { collapsed: false });
    await tab();
    assert.equal(await evaluate(`document.activeElement.name`), 'domain', 'Tab goes on to Domain, the first control below the heading, in the Other tab');

    await focusThenRedraw(presets, { collapsed: false });
    await tab();
    assert.equal(await evaluate(`document.activeElement === ${collapse}`), true, 'Tab goes on to Collapse');

    await focusThenRedraw(general, { collapsed: true });
    await tab();
    assert.equal(await evaluate(`document.activeElement === ${presets}`), true, 'Tab goes on from the selected tab to Run presets');
  });
});

test('Browser Dev opens with saved near-limit Unicode App text settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const names = ['one', 'two', 'three'];
  const appSettings = names.map(id => ({ id, label: id, type: 'text', default: '', maxLength: 400 }));
  const values = Object.fromEntries(names.map(id => [id, '界'.repeat(400)]));
  assert.equal(JSON.stringify(values).length, 1230);
  const f = await componentSettingsFixture(t, { launcher: { target: 'webxr', scripts: { dev: 'fixture' }, inputs: ['mouse'], appSettings } });
  const saved = await f.get();
  const write = await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...saved.manifest, appSettingValues: values }, mtimeMs: saved.manifestMtimeMs });
  assert.equal(write.status, 200, JSON.stringify(write.json));
  assert.deepEqual((await f.get()).manifest.appSettingValues, values);

  const origin = new URL(f.server.url).origin;
  const dev = createServer((_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<script>parent.postMessage({kind:'preview-settings', settings:JSON.parse(new URL(location.href).searchParams.get('app-settings'))},${JSON.stringify(origin)});</script>`);
  });
  dev.listen(0, '127.0.0.1');
  await once(dev, 'listening');
  const devUrl = `http://127.0.0.1:${(dev.address() as AddressInfo).port}/?present=1#entry`;
  try {
    // Substitute the child-process handoff, not preview admission, URL generation or the browser iframe.
    let opened = '';
    f.server.panel.ensureInstalled = async () => {};
    f.server.panel.runner.startPreview = async (_options, mode, launch) => { assert.equal(mode, 'dev'); await launch(devUrl); };
    f.server.panel.launchBrowser = async url => { opened = url; return {} as ChildProcess; };
    const launch = await runSettingsClient(f.server.url).act('launcher', 'preview', { mode: 'dev', token: 'unicode-preview-token' });
    assert.equal(launch.status, 200, JSON.stringify(launch.json));
    assert.ok(opened);
    const response = await fetch(opened);
    await response.body?.cancel();
    assert.equal(response.status, 200, 'the real panel must serve the generated preview wrapper');
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('message', event => {
        if (event.origin === ${JSON.stringify(new URL(devUrl).origin)} && event.source === document.querySelector('#preview')?.contentWindow && event.data?.kind === 'preview-settings') window.received = event.data.settings;
      });` });
      await navigate(opened, '!!window.received');
      assert.deepEqual(await evaluate('window.received'), values);
      assert.equal(await evaluate('document.querySelector("#preview").src'), launch.json.url, 'the inner query and fragment survive the wrapper');
      const wrapper = new URL(opened);
      wrapper.searchParams.set('case', 'invalid-target'); // Force a new document instead of a fragment-only navigation.
      wrapper.hash = 'https://remote.example/app';
      await navigate(wrapper.href, `document.body?.textContent === 'Invalid preview address.'`);
      assert.equal(await evaluate(`!!document.querySelector('#preview')`), false);
    });
  } finally { await new Promise<void>(resolve => dev.close(() => resolve())); }
});

test('text App inputs commit once on blur or Enter, preserve spaces and reject an invalid URL', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const settings = [
    { id: 'caption', label: 'Caption', type: 'text', default: '', maxLength: 40 },
    { id: 'learnMore', label: 'Learn more URL', type: 'text', default: 'https://example.test/', format: 'url' },
  ];
  const f = await componentSettingsFixture(t, { launcher: { name: 'Editable', appSettings: settings }, bundled: { name: 'Locked', appSettings: settings } });
  let writes = 0;
  f.server.server.on('request', req => { if (req.method === 'PUT' && req.url === '/api/projects/launcher/manifest') writes++; });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const field = (id: string) => `document.querySelector('[name="appSettings.${id}"]')`;
    const caption = field('caption'), url = field('learnMore');
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    const open = async (id: string) => {
      await navigate(f.server.url, `!!document.querySelector('[data-id="${id}"]')`);
      await evaluate(`document.querySelector('[data-id="${id}"]').click()`);
      await until(`!!${caption}?.getClientRects().length && document.body.dataset.panelLoaded !== undefined`, 'text settings visible');
    };
    const type = async (selector: string, text: string) => {
      await evaluate(`(() => { const input = ${selector}; input.focus(); input.select(); })()`);
      await send('Input.insertText', { text });
    };
    const enter = async () => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    };
    await open('launcher');
    assert.deepEqual(await evaluate(`[${caption}.type, ${caption}.maxLength, ${url}.inputMode, ${url}.getAttribute('aria-label')]`), ['text', 40, 'url', 'Learn more URL']);
    const text = `  café & "<b>"  `;
    await type(caption, text);
    assert.equal(writes, 0); assert.equal((await f.get()).manifest.appSettingValues, undefined);
    await enter();
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.caption !== text; i++) await sleep(30);
    assert.equal((await f.get()).manifest.appSettingValues?.caption, text); assert.equal(writes, 1);
    const link = 'https://example.test/learn?x=1&y=2#more';
    await type(url, link);
    assert.equal(writes, 1);
    await evaluate(`${url}.blur()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.learnMore !== link; i++) await sleep(30);
    assert.equal((await f.get()).manifest.appSettingValues?.learnMore, link); assert.equal(writes, 2);
    await open('launcher');
    assert.deepEqual(await evaluate(`[${caption}.value, ${url}.value]`), [text, link]);
    await evaluate(`(() => {
      const actual = window.fetch;
      window.fetch = async (input, init) => {
        const response = await actual(input, init);
        if (init?.method === 'PUT' && new URL(input, location.href).pathname === '/api/projects/launcher/manifest' && response.status === 400)
          await new Promise(resolve => { window.__releaseTextRejection = resolve; });
        return response;
      };
    })()`);
    await type(url, 'ftp://example.test/'); await enter();
    await until('!!window.__releaseTextRejection', 'held validation response');
    await type(caption, 'unfinished caption');
    await evaluate('window.__releaseTextRejection()');
    await until(`document.body.textContent.includes('absolute HTTP or HTTPS URL')`, 'validation feedback');
    assert.deepEqual(await evaluate(`[${url}.value, ${caption}.value, document.activeElement === ${caption}]`), [link, 'unfinished caption', true]);
    assert.deepEqual((await f.get()).manifest.appSettingValues, { caption: text, learnMore: link });
    await open('bundled:launcher');
    assert.equal(await evaluate(`${caption}.disabled || ${url}.disabled`), false);
  });
});

// Source: the captain's report that closing the error of a refused Browser launch showed it again. One Play that the
// panel refuses is one dialog; closing it ends the matter, and the run bar reads the same before and after.
test('a refused Browser launch shows its error once and closing it leaves the run bar as it was', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { target: 'webxr', scripts: { dev: 'fixture' }, inputs: ['mouse'] } });
  let attempts = 0;
  f.server.panel.preview = async () => { attempts++; throw new HttpError(409, 'Screen 2: the browser window opened on a different monitor, so it was closed. Try again, or choose another monitor.', { reason: 'preview-window-misplaced' }); };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const button = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const until = async (js: string, message: string) => {
      for (let i = 0; i < 140; i++) { if (await evaluate(js)) return; await sleep(50); }
      assert.fail(message);
    };
    const bar = () => evaluate(`document.querySelector('.ds-run-status')?.textContent.trim()`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.shown = 0; const show = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { if (this.matches('[data-ds-error-dialog]')) window.shown++; return show.call(this); };` });
    await navigate(f.server.url, `!!document.querySelector('#projects [data-id="launcher"]')`);
    await evaluate(`document.querySelector('#projects [data-id="launcher"]').click()`);
    await until(`!${button}.disabled && !!document.querySelector('[data-choice="webxr:"][aria-pressed="true"]')`, 'Browser is chosen and Run is ready');
    const before = await bar();
    await evaluate(`${button}.click()`);
    await until(`!!document.querySelector('dialog[open][data-ds-error-dialog]')?.textContent.includes('different monitor')`, 'the refusal is shown');
    await evaluate(`document.querySelector('dialog[open][data-ds-error-dialog] [data-error-close]').click()`);
    await sleep(1500);
    assert.equal(await evaluate('document.querySelectorAll("dialog[open][data-ds-error-dialog]").length'), 0, 'closing the error ends it');
    assert.equal(await evaluate('window.shown'), 1, 'one refused launch is one dialog');
    assert.equal(attempts, 1);
    assert.equal(await bar(), before);
  });
});
