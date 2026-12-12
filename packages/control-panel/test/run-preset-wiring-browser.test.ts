import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Real page/menu/transport wiring, not another behavioral matrix: exhaustive operation traces are pure/adapter tests.
test('Desktop preset menu selects, deletes to Custom and resets through the declared lifecycle', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, display: 'desktop', inputs: ['mouse'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  const store = (await f.request('GET', '/api/run/presets')).json;
  const saved = await f.request('POST', '/api/run/presets', { name: 'Desk', values: { display: 'desktop', monitor: 0, inputs: ['mouse'], fullscreen: false, flat: false }, revision: store.revision });
  assert.equal(saved.status, 200);
  const id = saved.json.id;
  assert.ok(id);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${JSON.stringify(await evaluate(`({text:document.querySelector('#detail')?.textContent,menu:[...document.querySelectorAll('.run-presets [data-preset-id]')].map(e=>({id:e.dataset.presetId,checked:e.getAttribute('aria-checked')})),prefs:{...localStorage}})`))}`);
    };
    const openMenu = async () => {
      await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
      await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
      await until(`document.querySelector('.run-presets [data-presets-button]').getAttribute('aria-expanded')==='true'`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('.run-presets [data-presets-button]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('button.proj[data-id="launcher"]').getAttribute('aria-current')==='true' && !!document.querySelector('#act-fullscreen') && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await until(`document.querySelector('#act-fullscreen').checked`);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-id="${id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='${id}' && !document.querySelector('#act-fullscreen').checked`);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse']);

    await openMenu();
    await until(`document.querySelector('.run-presets [data-preset-id="${id}"]')?.getAttribute('aria-checked')==='true'`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:500,clientY:200}))`);
    await until(`!!document.querySelector('.run-presets [data-preset-action="delete"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-action="delete"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    assert.deepEqual((await f.request('GET', '/api/run/presets')).json.presets, []);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse'], 'delete keeps current values');

    await evaluate(`document.querySelector('#act-fullscreen').click();document.querySelector('#act-flat').click()`);
    await until(`document.querySelector('#act-fullscreen').checked && document.querySelector('#act-flat').checked`);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-reset]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-reset]').click()`);
    await until(`!document.querySelector('#act-fullscreen').checked && !document.querySelector('#act-flat').checked && JSON.parse(document.querySelector('#settings [name="inputs"]').value).join(',')==='mouse,keyboard'`);
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), 'custom');
    await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard']);
  });
});
