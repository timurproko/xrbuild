import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { checkedExtension, EXTENSION_RUN, extensionPlatform } from './fixtures/run-declaration-extension.ts';

// Real public-contract discovery; only the declaration contributes these parameters. No injected packager or API data.
test('a public declaration extends Run fields, preset persistence, Custom and chips through real discovery', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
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

    // Run's preset adjustment modal uses the same fields. Save preset is the shared name/destination dialog above it.
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!document.querySelector('.run-adjust-dialog [name="lanternDialogPulseStyle"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-adjust-dialog [data-run-param]')].map(e=>[e.dataset.runParam,e.type==='checkbox'?e.checked:e.value])`), [['pulseStyle', 'vivid'], ['pulseEnabled', true]]);
    assert.equal(await evaluate(`document.querySelector('.run-adjust-dialog [name="lanternDialogPulseStyle"]').closest('label').textContent.trim().startsWith('Pulse style')`), true);
    await evaluate(`document.querySelector('.run-adjust-dialog [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-adjust-dialog [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-adjust-dialog [data-preset-store]').click()`);
    await until(`!!document.querySelector('[data-preset-save-name]')`);
    assert.equal(await evaluate(`document.querySelector('.xrb-preset-save h3').textContent`), 'Save preset');
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Evening';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/run/presets').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Evening'))`);
    await until(`!document.querySelector('.run-adjust-dialog [data-presets-button]').disabled`);
    const store = (await f.request('GET', '/api/run/presets')).json;
    const preset = store.presets.find((p: any) => p.name === 'Evening');
    assert.deepEqual(preset, { id: preset.id, name: 'Evening', runPlatform: extensionPlatform, parameters: { pulseStyle: 'vivid', pulseEnabled: true } });
    const disk = JSON.parse(await fs.readFile(path.join(f.workspace, 'config/run/presets.json'), 'utf8'));
    assert.deepEqual(disk.presets, [preset], 'the actual workspace store owns both values');
    await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click()`);
    await load();
    await until(`document.querySelector('.run-settings-group [name="runPreset"]')?.value===${JSON.stringify(preset.id)}`);
    assert.deepEqual(await values(), { on: true, style: 'vivid' });
    assert.deepEqual(await chips(), ['Vivid', 'Pulse enabled']);

    const apply = async () => {
      await evaluate(`(()=>{const input=document.querySelector('.run-settings-group [name="runPreset"]');input.value=${JSON.stringify(preset.id)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await savedValues(true, 'vivid');
      await until(`document.querySelector('.run-settings-group [name="runPreset"]')?.value===${JSON.stringify(preset.id)} && document.querySelector('[name="lanternPulseStyle"]')?.value==='vivid'`);
      assert.deepEqual(await values(), { on: true, style: 'vivid' });
      assert.deepEqual(await chips(), ['Vivid', 'Pulse enabled']);
    };
    await setStyle('soft');
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    await apply();
    await evaluate(`document.querySelector('#act-lantern-pulseEnabled').click()`);
    await savedValues(false, 'vivid');
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    assert.deepEqual(await values(), { on: false, style: null });
    assert.deepEqual(await chips(), [], 'no false switch chip or hidden dropdown chip');
    await apply();
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.workspace, 'config/run/presets.json'), 'utf8')).presets, [preset], 'editing/applying does not rewrite the saved preset');
  });
});
