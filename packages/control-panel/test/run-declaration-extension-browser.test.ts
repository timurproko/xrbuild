import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { checkedExtension, EXTENSION_RUN, extensionPlatform } from './fixtures/run-declaration-extension.ts';

// Real public-contract discovery; only the declaration contributes these parameters. No injected packager or API data.
test('a public declaration extends Run fields and chips through real discovery', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  const dir = path.join(f.workspace, 'plugins/run-extension');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Run extension', type: 'platform', version: '0.1.0' }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'run-extension-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(dir, 'packager.mjs'), `export const packager = {
    name: 'lantern', label: 'Lantern', target: 'webxr', needs: { built: true }, identityFields: [],
    run: ${JSON.stringify(EXTENSION_RUN)}, validate: () => [],
    build: async () => { throw new Error('No builds in Run wiring'); }
  };`);
  await f.server.panel.loadPackagers();
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const plugins = (await f.request('GET', '/api/plugins')).json;
  assert.deepEqual(plugins.platformRuns.lantern, checkedExtension());
  assert.equal(plugins.platformRunOwners.lantern.runPlatform, extensionPlatform);
  assert.deepEqual(plugins.packagerProblems, []);
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'lantern' }, revision: p.manifestRevision })).status, 200);

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`);
    };
    const load = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click();document.querySelector('[data-surface="display"]').click()`);
      await until(`!!document.querySelector('#act-lantern-pulseEnabled') && !document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    };
    const values = () => evaluate(`({on:document.querySelector('#act-lantern-pulseEnabled').checked,style:document.querySelector('#settings [name="lanternPulseStyle"]')?.value??null})`);
    const chips = () => evaluate(`[...document.querySelectorAll('.run-settings-group .run-chips .state:not([aria-label="All values"])')].map(e=>e.textContent)`);
    const savedValues = async (on: boolean, style?: string) => {
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.plugins?.lantern?.run?.pulseEnabled===${on}${style ? `&&p.manifest.plugins.lantern.run.pulseStyle===${JSON.stringify(style)}` : ''})`);
    };
    const setStyle = async (style: string) => {
      await evaluate(`document.querySelector('#settings [name="lanternPulseStyle"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list [role="option"]')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>e.textContent.trim())`), ['Soft', 'Vivid']);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()===${JSON.stringify(style === 'vivid' ? 'Vivid' : 'Soft')}).click()`);
      await savedValues(true, style);
    };
    await load();
    assert.deepEqual(await values(), { on: false, style: null });
    assert.deepEqual(await chips(), []);
    assert.equal(await evaluate(`document.querySelector('label:has(#act-lantern-pulseEnabled)')?.textContent.trim() || document.getElementById(document.querySelector('#act-lantern-pulseEnabled').getAttribute('aria-labelledby')).textContent`), 'Pulse enabled');
    await evaluate(`document.querySelector('#act-lantern-pulseEnabled').click()`);
    await savedValues(true);
    assert.deepEqual(await values(), { on: true, style: 'soft' }, 'the newly visible dropdown uses its declared default');
    assert.deepEqual(await chips(), ['Soft', 'Pulse enabled']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings .runtime-settings [data-run-param]')].map(e=>e.dataset.runParam)`), ['pulseStyle', 'pulseEnabled']);
    assert.equal(await evaluate(`document.querySelector('[name="lanternPulseStyle"]').closest('label').textContent.trim().startsWith('Pulse style')`), true);
    await setStyle('vivid');
    assert.deepEqual(await chips(), ['Vivid', 'Pulse enabled']);

    // Such a platform has no Run presets: those belong to Desktop, Browser and Headset. Its fields are the app's own settings.
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').closest('.dropdown').dataset.options`), 'custom');
    assert.equal(await evaluate(`!!document.querySelector('.run-presets [data-presets-button]')`), false);
    await load();
    assert.deepEqual(await values(), { on: true, style: 'vivid' }, 'its values survive a reload');
    await evaluate(`document.querySelector('#act-lantern-pulseEnabled').click()`);
    await savedValues(false, 'vivid');
    assert.deepEqual(await values(), { on: false, style: null });
    assert.deepEqual(await chips(), [], 'no false switch chip or hidden dropdown chip');
    assert.deepEqual((await f.request('GET', '/api/projects/launcher/portable-run')).json.values, {}, 'nothing of it enters the Run settings');
  });
});
