import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import type { RunState } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const appSettings = [
  { id: 'palette', label: 'Palette', type: 'enum', choices: [{ id: 'warm', label: 'Warm' }, { id: 'cool', label: 'Cool' }], default: 'warm' },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
  { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 1, step: 0.1, default: 0.5 },
];

test('generated App controls save idle values and overlay only the active run', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
    const tab = `document.querySelector('.settings-section-tabs [data-tab="app"]')`;
    const change = (id: string, value: string) => evaluate(`(() => { const input = ${field(id)}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await open('launcher');
    await until(`!!${tab} && !!${field('palette')}`, 'App tab generated');
    assert.deepEqual(await evaluate(`[${field('palette')}.value, ${field('music')}.checked, ${field('volume')}.type, ${field('volume')}.value, ${field('volume')}.step]`), ['warm', true, 'number', '0.5', '0.1']);
    assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs [data-tab="render"]')`), true);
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
    await until(`!${tab}`, 'empty declaration hides App');
    await open('bundled:launcher');
    await until(`!!${tab} && ${field('volume')}?.disabled`, 'read-only App controls are locked');
    assert.equal(await evaluate(`${field('palette')}.parentElement.querySelector('button').disabled && ${field('music')}.disabled`), true);
    const p = await f.get();
    const headset = await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset' }, mtimeMs: p.manifestMtimeMs });
    assert.equal(headset.status, 200);
    await open('launcher');
    await until(`!!${tab} && !document.querySelector('.settings-section-tabs [data-tab="render"]')`, 'Headset App tab is independent of Render');
  });
});

test('an invalidated manifest removes Start without discarding a draft or blocking Stop', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
      document.addEventListener('xrb-events', event => { window.appsEvents = event.detail; });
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
    await until(`!!${volume} && !${button}.disabled && window.appsEvents?.readyState === EventSource.OPEN`, 'app settings and event stream are ready');
    await evaluate(`document.querySelector('.settings-section-tabs [data-tab="app"]').click();
      ${volume}.focus(); ${volume}.select();`);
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

test('Browser Dev opens with saved near-limit Unicode App text settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
    const launch = await f.request('POST', '/api/projects/launcher/preview', { mode: 'dev', token: 'unicode-preview-token' });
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

test('text App inputs commit once on blur or Enter, preserve spaces and reject an invalid URL', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
      await until(`!!${caption}`, 'text settings opened');
      await evaluate(`document.querySelector('.settings-section-tabs [data-tab="app"]')?.click()`);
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
    assert.equal(await evaluate(`${caption}.disabled && ${url}.disabled`), true);
  });
});
