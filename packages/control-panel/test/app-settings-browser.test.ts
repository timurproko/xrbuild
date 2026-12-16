import assert from 'node:assert/strict';
import { test } from 'node:test';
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
