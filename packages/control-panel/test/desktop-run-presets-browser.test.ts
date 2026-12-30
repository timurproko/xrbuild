import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { checkedRunPreset, runSettingsClient } from './run-settings.client.ts';

// One Desktop fields -> saved preset -> shared platform/surface wiring path. Combinations stay in pure models.
test('Desktop Run fields and saved preset survive reload and a Build surface switch', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`);
    };
    const load = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click();document.querySelector('[data-surface="display"]').click()`);
      await until(`!!document.querySelector('#component-settings #act-fullscreen') && !!document.querySelector('.component-settings-card .run-presets [data-presets-button]')`);
    };
    const shown = () => evaluate(checkedRunPreset());
    await load();
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#component-settings .runtime-settings [data-run-param]')].map(e=>e.dataset.runParam)`), ['display', 'inputs', 'fullscreen', 'flat']);
    assert.equal(await evaluate(`!!document.querySelector('[name="runPreset"], .run-chips')`), false, 'no preset dropdown or value chips');
    await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await until(`document.querySelector('#act-fullscreen')?.checked`);
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-custom][aria-checked="true"]')`);
    const presetButton = `document.querySelector('.component-settings-card .run-presets [data-presets-button]')`;
    const dot = `getComputedStyle(${presetButton}, '::after')`;
    const customRow = `document.querySelector('.run-presets [data-preset-custom][aria-checked="true"]')`;
    assert.equal(await evaluate(`${dot}.content`), '""', 'Custom draws a dot');
    assert.equal(await evaluate(`${dot}.backgroundColor`), await evaluate(`getComputedStyle(${customRow}).color`),
      'the Runtime Custom dot matches the accent of the checked Custom row');
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await until(`!!document.querySelector('[data-preset-save-name]')`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Desktop wall';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Desktop wall'))`);
    const preset = (await client.presets('launcher')).find(p => p.name === 'Desktop wall');
    assert.deepEqual(preset, { id: preset!.id, name: 'Desktop wall', values: { main: { domain: '' }, general: { fullscreen: true } } });
    for (let i = 0; i < 60 && await shown() !== preset!.id; i++) await sleep(50);
    assert.equal(await shown(), preset!.id, 'the saved preset is checked');
    assert.equal(await evaluate(`${dot}.content`), 'none', 'a saved preset still has no dot');
    await load();
    for (let i = 0; i < 60 && await shown() !== preset!.id; i++) await sleep(50);
    assert.equal(await shown(), preset!.id, 'and still after a reload');
    assert.equal(await evaluate(`document.querySelector('#act-fullscreen').checked`), true);
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`document.querySelector('[data-surface="build"][aria-selected="true"]') && !!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
    await until(`!!document.querySelector('.component-settings-card .run-presets [data-presets-button]')`);
    assert.equal(await shown(), preset!.id, 'Build shows the same checked preset');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`!!document.querySelector('#act-fullscreen')`);
    assert.equal(await evaluate(`document.querySelector('#act-fullscreen').checked`), true);
    assert.equal(await shown(), preset!.id);
  });
});
