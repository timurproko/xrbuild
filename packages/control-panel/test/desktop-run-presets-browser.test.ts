import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

// One Desktop fields -> saved preset -> shared platform/surface wiring path. Combinations stay in pure models.
test('Desktop Run fields and saved preset survive reload and a Build surface switch', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
      await until(`!!document.querySelector('#act-fullscreen') && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    };
    const chips = () => evaluate(`[...document.querySelectorAll('.run-settings-group .run-chips .state:not([aria-label="All values"])')].map(e=>e.textContent)`);
    await load();
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings .runtime-settings [data-run-param]')].map(e=>e.dataset.runParam)`), ['display', 'inputs', 'fullscreen', 'flat']);
    assert.deepEqual(await chips(), ['Primary monitor', 'Mouse, Keyboard', '3D']);
    await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await until(`document.querySelector('#act-fullscreen')?.checked && document.querySelector('.run-chips').textContent.includes('Fullscreen')`);
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await until(`!!document.querySelector('[data-preset-save-name]')`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Desktop wall';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Desktop wall'))`);
    const preset = (await client.presets('launcher')).find(p => p.name === 'Desktop wall');
    assert.deepEqual(preset, { id: preset!.id, name: 'Desktop wall', values: { general: { fullscreen: true } } });
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value===${JSON.stringify(preset!.id)}`);
    await load();
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value===${JSON.stringify(preset!.id)}`);
    assert.deepEqual(await chips(), ['Primary monitor', 'Mouse, Keyboard', 'Fullscreen', '3D']);
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`document.querySelector('[data-surface="build"][aria-selected="true"]') && !!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), preset!.id);
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`!!document.querySelector('#act-fullscreen')`);
    assert.equal(await evaluate(`document.querySelector('#act-fullscreen').checked`), true);
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), preset!.id);
  });
});
