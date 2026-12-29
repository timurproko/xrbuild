import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

test('Render shows actual inherited values, matches presets, restores sparse settings and keeps a run\'s FXAA temporary', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { renderingDefaults: { antialias: 'msaa-2', ambientOcclusion: 'half', renderScale: 1, eyeWidth: 'panel' } } }), client = runSettingsClient(f.server.url);
  const browserValues = { general: { perspective: false } };
  await client.platform('launcher', 'browser');
  await client.choose('launcher', browserValues);
  await client.platform('launcher', 'desktop');
  await client.addPreset('launcher', 'desktop', 'Saved quality', { render: { preset: 'high' } });
  const presets = await client.presets('launcher');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const proof = process.env.XRB_PROOF_DIR;
    if (proof) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 914, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    }
    const go = async (id: string) => {
      await navigate(f.server.url, '!!document.querySelector("nav .proj")');
      await evaluate(`{const row=[...document.querySelectorAll('nav .proj')].find(e=>e.textContent.trim()===${JSON.stringify(id)}); row.click()}`);
      await evaluate(`document.querySelector('#settings-tab-render')?.click()`);
    };
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const labels = () => evaluate(`[...document.querySelectorAll('.rendering-settings-group .dropdown-btn .ds-option-label')].map(e=>e.textContent.trim()).slice(0, 4)`);
    const expect = async (values: string[]) => {
      for (let i = 0; i < 80; i++) { if (JSON.stringify(await labels()) === JSON.stringify(values)) return; await sleep(50); }
      assert.deepEqual(await labels(), values);
    };
    const pick = async (field: string, value: string) => {
      await evaluate(`document.querySelector('[name="rendering.${field}"]').closest('.dropdown').querySelector('button').click()`);
      return evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(value)})?.click()`);
    };
    // The app's saved Render choice: only what was chosen, the app's own files untouched.
    const persisted = async (expected: object | undefined, id = 'launcher') => {
      for (let i = 0; i < 80; i++) { if (isDeepStrictEqual((await client.view(id)).values.render, expected)) return; await sleep(50); }
      assert.deepEqual((await client.view(id)).values.render, expected);
    };
    const menuButton = `document.querySelector('.settings-owner-heading .run-presets [data-presets-button]')`;
    const resetDefaults = async () => {
      await until(`${menuButton} && !${menuButton}.disabled`);
      await evaluate(`${menuButton}.click()`);
      await until(`!!document.querySelector('.run-presets [data-preset-reset]')`);
      await evaluate(`document.querySelector('.run-presets [data-preset-reset]').click()`);
      await persisted(undefined);
      await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    };
    await go('launcher');
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(undefined);
    await pick('quality', 'Medium');
    await persisted({ preset: 'medium' });
    assert.equal(await evaluate(`document.querySelector('.rendering-settings-group').querySelectorAll('button:not(.dropdown-btn, [data-number-step])').length`), 0, 'only Render dropdowns and steppers, no separate reset');
    await resetDefaults();
    await pick('ambientOcclusion', 'Off');
    await expect(['Custom', 'Off', 'MSAA 2x', '100%']);
    await persisted({ ambientOcclusion: 'off' });
    await go('launcher');
    await expect(['Custom', 'Off', 'MSAA 2x', '100%']);
    await evaluate(`document.querySelector('[name="rendering.quality"]').closest('.dropdown').querySelector('button').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o=>o.textContent.trim())`), ['Low', 'Medium', 'High']);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()==='Medium').click()`);
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted({ preset: 'medium' });
    await pick('quality', 'High');
    await expect(['High', 'Full', 'MSAA 2x', '100%']);
    await persisted({ preset: 'high' });
    await pick('ambientOcclusion', 'Off');
    await persisted({ preset: 'high', ambientOcclusion: 'off' });
    await evaluate(`document.querySelector('#act-flat').click()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(view=>view.values.general?.perspective===false)`);
    await resetDefaults();
    assert.deepEqual((await client.view('launcher')).values, {}, 'reset clears the whole working copy, not just rendering');
    assert.deepEqual(await client.presets('launcher'), presets, 'the saved preset is not changed');
    await go('launcher');
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(undefined);
    // Saved MSAA 2x, live FXAA: while the app runs the screen can show FXAA, a choice of that run only; nothing is saved and
    // the saved value is back when it stops (Build packages the saved one: package-run-parity.test.ts).
    const panel = f.server.panel as any, idle = panel.runner.state();
    const run = { ...idle, projectId: 'launcher', phase: 'running', flat: false, startedMs: Date.now(), channelUrl: 'ws://127.0.0.1:9/' };
    panel.runner.s = run; f.server.hub.send('run', run);
    try {
      await until(`!!document.querySelector('[data-run-locked]') && ${menuButton}?.disabled`);
      await pick('antialias', 'FXAA');
      await expect(['Custom', 'Half', 'FXAA', '100%']);
      for (let i = 0; i < 80 && panel.runtimeSettings('launcher')?.rendering?.antialias !== 'fxaa'; i++) await sleep(50);
      assert.equal(panel.runtimeSettings('launcher')?.rendering?.antialias, 'fxaa', 'the run shows FXAA');
      await pick('antialias', 'Default');
      await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
      await pick('antialias', 'FXAA');
      await expect(['Custom', 'Half', 'FXAA', '100%']);
      await sleep(300);
      await persisted(undefined);
    } finally { panel.runner.s = { ...run, phase: 'idle', projectId: null, startedMs: null, channelUrl: null }; f.server.hub.send('run', panel.runner.s); }
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(undefined);
    await go('plain');
    // Missing values show the requested defaults without creating a preset or saving overrides.
    await expect(['Custom', 'Off', 'Off', '100%']);
    await persisted(undefined, 'plain');
    if (proof) {
      await evaluate(`(async () => { await document.fonts.ready; document.querySelector('.rendering-settings-group').scrollIntoView({ block: 'center' }); })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, 'render-defaults.png'), Buffer.from(data, 'base64'));
    }
    const plain = await f.get('plain');
    assert.equal((await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...plain.manifest,
      rendering: { quality: 'high', ambientOcclusion: 'off', antialias: 'auto', renderScale: .75 } }, mtimeMs: plain.manifestMtimeMs })).status, 200);
    await go('plain');
    await expect(['Custom', 'Off', 'Auto', '75%']);
    await pick('quality', 'Low');
    await expect(['Low', 'Off', 'Off', '75%']);
    await persisted({ preset: 'low' }, 'plain');
  });
  await client.platform('launcher', 'browser');
  assert.deepEqual((await client.view('launcher')).values, browserValues, 'the other platform retains its own choices');
});

test('a read-only embedded app saves idle Render choices and can edit only its active run while playing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const id = 'bundled:launcher', f = await componentSettingsFixture(t, { bundled: { renderingDefaults: { antialias: 'msaa-2' } } });
  const client = runSettingsClient(f.server.url), panel = f.server.panel as any, idle = panel.runner.state();
  const manifest = path.join(f.source, 'xrb-project.json'), original = await fs.readFile(manifest, 'utf8');
  assert.equal((await f.get(id)).readOnly, true);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (check: () => Promise<boolean>) => {
      for (let i = 0; i < 100; i++) { if (await check()) return; await sleep(50); } assert.fail('Render selection did not settle');
    };
    await navigate(f.server.url, `!!document.querySelector('[data-id="bundled:launcher"]')`);
    await evaluate(`document.querySelector('[data-id="bundled:launcher"]').click(); document.querySelector('#settings-tab-render').click()`);
    const control = (key: string) => `document.querySelector('[name="rendering.${key}"]')?.closest('.dropdown').querySelector('.dropdown-btn')`;
    const pick = async (value: string) => {
      await until(() => evaluate(`${control('antialias')}?.disabled === false`));
      await evaluate(`${control('antialias')}.click()`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(value)}).click()`);
    };
    assert.equal(await evaluate(`${control('upscaler')}.disabled`), true, 'resolution Off still disables upscaler Type');
    await pick('SMAA');
    await until(async () => (await client.view(id)).values.render?.antialias === 'smaa');
    assert.equal((await f.get(id)).readOnly, true, 'idle Render does not create a working copy');

    const running = { ...idle, projectId: id, phase: 'running', startedMs: Date.now() };
    panel.runner.s = running; f.server.hub.send('run', running);
    try {
      await until(() => evaluate(`${control('eyeWidth')}?.disabled === true`));
      await pick('FXAA');
      await until(async () => panel.runtimeSettings(id)?.rendering?.antialias === 'fxaa');
      assert.deepEqual((await client.view(id)).values.render, { antialias: 'smaa' });
      assert.equal((await f.get(id)).readOnly, true, 'live Render also leaves the app unmaterialized');
    } finally { panel.runner.s = idle; f.server.hub.send('run', idle); }
    await until(() => evaluate(`${control('antialias')}?.textContent.trim() === 'SMAA'`));
  });
  assert.equal(await fs.readFile(manifest, 'utf8'), original);
});

test('a report does not replace a text draft, and one field can follow an unknown or nonstandard app value', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: {
    rendering: { antialias: 'fxaa' }, appSettings: [{ id: 'caption', label: 'Caption', type: 'text', default: '', maxLength: 40 }],
  } });
  const client = runSettingsClient(f.server.url), chosen = async () => (await client.view('launcher')).values.render?.renderScale;
  const panel = f.server.panel as any, idle = panel.runner.state();
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (check: () => Promise<boolean>) => {
        for (let i = 0; i < 80; i++) { if (await check()) return; await sleep(50); }
        assert.fail('Expected Render state was not reached');
      };
      const scale = `document.querySelector('[name="rendering.renderScale"]').closest('.dropdown').querySelector('.ds-option-label').textContent.trim()`;
      const caption = `document.querySelector('[name="appSettings.caption"]')`;
      const pickScale = async (value: string) => {
        await evaluate(`document.querySelector('[name="rendering.renderScale"]').closest('.dropdown').querySelector('button').click()`);
        await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(value)}).click()`);
      };
      await navigate(f.server.url, '!!document.querySelector(\'[data-id="launcher"]\')');
      await evaluate(`document.querySelector('[data-id="launcher"]').click(); document.querySelector('#settings-tab-render').click()`);
      await until(async () => await evaluate(scale) === '100%');
      await pickScale('125%');
      await until(async () => await chosen() === 1.25);
      await pickScale('Default');
      await until(async () => await chosen() === undefined && await evaluate(scale) === '100%');
      assert.deepEqual((await f.get()).manifest.rendering, { antialias: 'fxaa' });

      const run = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
      panel.runner.s = run;
      panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'render-draft' }, close() {} };
      // Use a fresh page so the earlier idle save's final redraw or the run transition cannot race the draft.
      await navigate(f.server.url, `!!document.querySelector('[data-run-locked]') && !!${caption}`);
      assert.ok(await evaluate(`${caption}.getClientRects().length`), 'App field is visible alongside Render');
      await until(async () => await evaluate(`${caption}.getBoundingClientRect().width > 0`));
      await evaluate(`${caption}.focus()`);
      await send('Input.insertText', { text: 'unfinished caption' });
      assert.deepEqual(await evaluate(`[${caption}.value, document.activeElement === ${caption}]`), ['unfinished caption', true]);
      const endpoint = new URL('/api/app-rendering?project=launcher&run=render-draft', f.server.url);
      assert.equal((await fetch(endpoint, { method: 'POST', headers: { origin: 'https://app.local' }, body: JSON.stringify({ authored: {}, legacyScale: .8 }) })).status, 204);
      await sleep(250);
      assert.deepEqual(await evaluate(`[${caption}.value, document.activeElement === ${caption}]`), ['unfinished caption', true]);
      await evaluate(`${caption}.blur(); document.querySelector('#settings-tab-render').click()`);
      await until(async () => await evaluate(scale) === '80%');
      await pickScale('125%');
      await until(async () => panel.runtimeSettings('launcher')?.rendering?.renderScale === 1.25);
      await pickScale('Default');
      await until(async () => await evaluate(scale) === '80%' && panel.runtimeSettings('launcher')?.rendering?.renderScale === undefined);
      assert.deepEqual(panel.runtimeSettings('launcher').rendering, { antialias: 'fxaa' });
      assert.deepEqual((await f.get()).manifest.rendering, { antialias: 'fxaa' });
    });
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; }
});

// Intent: Upscale and Upscaler sit in their own Upscaler section after Eye width and before FPS, labelled Resolution
// and Type; Type waits for Resolution. Resolution offers shares below 50% and a run that does not use Upscale carries no
// "Not used by this app" label, all as the owner asked.
test('Render\'s Upscaler section shows Resolution down to 25% and Type, with no label for a run that does not use Upscale',{ skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const panel = f.server.panel as any, idle = panel.runner.state();
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
      const dropdown = (field: string) => `document.querySelector('[name="rendering.${field}"]').closest('.dropdown')`;
      const shown = (field: string) => evaluate(`${dropdown(field)}.querySelector('.ds-option-label').textContent.trim()`);
      const disabled = (field: string) => evaluate(`${dropdown(field)}.querySelector('button').disabled`);
      const options = `[...document.querySelectorAll('.dropdown-list [role="option"]')]`;
      const unrunnable = `${dropdown('upscaler')}.dataset.disabled ?? ''`;
      await navigate(f.server.url, '!!document.querySelector(\'[data-id="launcher"]\')');
      await evaluate(`document.querySelector('[data-id="launcher"]').click(); document.querySelector('#settings-tab-render').click()`);
      await until(`!!document.querySelector('[name="rendering.upscaler"]')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.rendering-settings-group [name^="rendering."]')].map(e=>e.name).slice(-4)`),
        ['rendering.renderScale', 'rendering.eyeWidth', 'rendering.upscale', 'rendering.upscaler'], 'Eye width, Upscale and Upscaler follow Render scale');
      // Each section of Render in order, with its heading (none for the first) and its field labels.
      assert.deepEqual(await evaluate(`[...document.querySelector('.rendering-settings-group [name="rendering.quality"]').closest('.settings-grid').parentElement.children]
        .filter(e => e.matches('.settings-grid, section')).map(e => [e.querySelector(':scope > h3')?.textContent.trim() ?? '',
          [...e.querySelectorAll('.dropdown')].map(d => d.closest('.ds-field-label')?.firstChild?.textContent.trim())])`), [
        ['', ['Quality', 'Ambient Occlusion', 'Anti-aliasing', 'Render scale', 'Eye width']],
        ['Upscaler', ['Resolution', 'Type']],
        ['FPS', []],
      ], 'Resolution and Type sit in their own Upscaler section, between the other Render fields and FPS');
      assert.deepEqual([await shown('upscale'), await shown('upscaler'), await disabled('upscaler')], ['Off', 'FSR1', true], 'Type waits for Resolution');
      await evaluate(`${dropdown('upscale')}.querySelector('button').click()`);
      assert.deepEqual(await evaluate(`${options}.map(o=>o.textContent.trim())`), ['Off', '75%', '67%', '50%', '40%', '33%', '25%']);
      await evaluate(`${options}.find(o=>o.textContent.trim()==='25%').click()`);
      await until(`!${dropdown('upscaler')}.querySelector('button').disabled`);
      for (let i = 0; i < 80 && (await client.view('launcher')).values.render?.upscale !== '25'; i++) await sleep(50);
      assert.deepEqual((await client.view('launcher')).values.render, { upscale: '25' });

      const run = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
      panel.runner.s = run; f.server.hub.send('run', run);
      panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'upscale-run' }, close() {} };
      const endpoint = new URL('/api/app-rendering?project=launcher&run=upscale-run', f.server.url);
      const report = async (upscale: object) => assert.equal((await fetch(endpoint, { method: 'POST', headers: { origin: 'https://app.local' },
        body: JSON.stringify({ authored: {}, upscale }) })).status, 204);
      // A route disables the Upscaler types it cannot run: an app that applies Upscale itself with only Linear disables FSR1,
      // one that runs none disables both. The unused report after it enables them again in the redraw that used to add the label.
      await report({ applied: 'app', types: ['linear'] });
      await until(`${unrunnable} === 'fsr1'`);
      await report({ applied: 'app', types: [] });
      await until(`${unrunnable} === 'linear|fsr1'`);
      await report({ applied: 'unused', types: [] });
      await until(`${unrunnable} === ''`);
      assert.doesNotMatch(await evaluate(`document.querySelector('.rendering-settings-group').textContent`), /Not used by this app/);
    });
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; f.server.hub.send('run', idle); }
});

// Intent: Eye width offers Full and Panel before a run, and a run on a display that does not squeeze shows the one value.
// The owner asked that it list no Default beside Panel, so picking the value its preset or app gives stops choosing it.
test('Eye width shows Full and Panel and no Default, idle and running, and one value when the run reports a display that does not squeeze', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const panel = f.server.panel as any, idle = panel.runner.state();
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
      const dropdown = `document.querySelector('[name="rendering.eyeWidth"]').closest('.dropdown')`;
      const shown = () => evaluate(`${dropdown}.querySelector('.ds-option-label').textContent.trim()`);
      const options = async () => {
        await evaluate(`${dropdown}.querySelector('button').click()`);
        const labels = await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o=>o.textContent.trim())`);
        await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
        return labels;
      };
      await navigate(f.server.url, '!!document.querySelector(\'[data-id="launcher"]\')');
      await evaluate(`document.querySelector('[data-id="launcher"]').click(); document.querySelector('#settings-tab-render').click()`);
      await until(`!!document.querySelector('[name="rendering.eyeWidth"]')`);
      assert.equal(await shown(), 'Full');
      assert.deepEqual(await options(), ['Full', 'Panel'], 'no run: the display is unknown, so both stay');
      const pick = (value: string) => evaluate(`${dropdown}.querySelector('button').click(); [...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(value)}).click()`);
      const saved = async (expected: object | undefined) => {
        for (let i = 0; i < 80 && !isDeepStrictEqual((await client.view('launcher')).values.render, expected); i++) await sleep(50);
        assert.deepEqual((await client.view('launcher')).values.render, expected);
      };
      await pick('Panel');
      await saved({ eyeWidth: 'panel' });
      await until(`${dropdown}.querySelector('.ds-option-label').textContent.trim() === 'Panel'`);
      assert.deepEqual(await options(), ['Full', 'Panel'], 'Panel chosen: no Default');
      await pick('Full');
      await saved(undefined);
      await until(`${dropdown}.querySelector('.ds-option-label').textContent.trim() === 'Full'`);
      await pick('Panel');
      await saved({ eyeWidth: 'panel' });

      const run = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
      panel.runner.s = run; f.server.hub.send('run', run);
      panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'eye-width-run' }, close() {} };
      const endpoint = new URL('/api/app-rendering?project=launcher&run=eye-width-run', f.server.url);
      const report = async (eyeWidth: object) => assert.equal((await fetch(endpoint, { method: 'POST', headers: { origin: 'https://app.local' },
        body: JSON.stringify({ authored: {}, eyeWidth }) })).status, 204);
      await report({ page: 3840, shown: 1920 });
      await until(`${dropdown}.querySelector('button') && !${dropdown}.querySelector('button').disabled`);
      assert.equal(await shown(), 'Panel');
      assert.deepEqual(await options(), ['Full', 'Panel'], 'a display that squeezes keeps both, with no Default beside the chosen Panel');
      await pick('Full');
      for (let i = 0; i < 80 && !panel.runtimeSettings('launcher')?.rendering; i++) await sleep(50);
      assert.deepEqual(panel.runtimeSettings('launcher')?.rendering, {}, 'Full during the run keeps no Eye width choice for it: the run follows the app again');
      await until(`${dropdown}.querySelector('.ds-option-label').textContent.trim() === 'Full'`);
      await saved({ eyeWidth: 'panel' });
      await report({ page: 1920, shown: 1920 });
      await until(`${dropdown}.querySelector('button').disabled`);
      assert.equal(await shown(), 'Full', 'a display that does not squeeze shows the one value');
    });
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; f.server.hub.send('run', idle); }
});

// Intent: while no app runs, picking the value a Render field's preset or app already gives keeps no choice for it, for every
// field, as a run drops it; Default leaves that field's list once nothing is chosen.
test('Picking the value a Render field\'s preset or app gives saves no choice for it while no app runs', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { rendering: { antialias: 'fxaa' }, renderingDefaults: { ambientOcclusion: 'half', antialias: 'msaa-2', renderScale: 1 } } });
  const client = runSettingsClient(f.server.url);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const dropdown = (field: string) => `document.querySelector('[name="rendering.${field}"]').closest('.dropdown')`;
    const shows = (field: string, label: string) => until(`${dropdown(field)}.querySelector('.ds-option-label').textContent.trim() === ${JSON.stringify(label)}`);
    const pick = (field: string, label: string) => evaluate(`${dropdown(field)}.querySelector('button').click(); [...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(label)}).click()`);
    const options = async (field: string) => {
      await evaluate(`${dropdown(field)}.querySelector('button').click()`);
      const labels = await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o=>o.textContent.trim())`);
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
      return labels;
    };
    const saved = async (expected: object | undefined) => {
      for (let i = 0; i < 80 && !isDeepStrictEqual((await client.view('launcher')).values.render, expected); i++) await sleep(50);
      assert.deepEqual((await client.view('launcher')).values.render, expected);
    };
    await navigate(f.server.url, '!!document.querySelector(\'[data-id="launcher"]\')');
    await evaluate(`document.querySelector('[data-id="launcher"]').click(); document.querySelector('#settings-tab-render').click()`);
    await until(`!!document.querySelector('[name="rendering.upscale"]')`);
    // Inherited from the app's defaults (Half, 100%), its own app.json choice (FXAA over its default MSAA 2x) and the panel's
    // defaults (Full, Off).
    for (const [field, other, value, inherited] of [['ambientOcclusion', 'Off', 'off', 'Half'], ['antialias', 'Off', 'off', 'FXAA'],
      ['renderScale', '125%', 1.25, '100%'], ['eyeWidth', 'Panel', 'panel', 'Full'], ['upscale', '50%', '50', 'Off']] as const) {
      await shows(field, inherited);
      await pick(field, other);
      await saved({ [field]: value });
      await shows(field, other);
      await pick(field, inherited);
      await saved(undefined);
      await shows(field, inherited);
      assert.ok(!(await options(field)).includes('Default'), `${field}: nothing is chosen, so its list has no Default`);
    }
    // A saved preset replaces the app's own choices, so a field inherits the preset's value.
    await pick('quality', 'High');
    await saved({ preset: 'high' });
    await pick('antialias', 'FXAA');
    await saved({ preset: 'high', antialias: 'fxaa' });
    await shows('quality', 'Custom');
    await pick('antialias', 'MSAA 2x');
    await saved({ preset: 'high' });
    await shows('quality', 'High');
  });
});
