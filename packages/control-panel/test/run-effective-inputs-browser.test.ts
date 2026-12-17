import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Review of PR 182: Desktop's tags and saved presets use the inputs its Input field offers, never a hidden saved Hands.
test('Desktop Run tags and a saved preset follow the visible Input, keeping an unavailable Hands saved', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard', 'hand'], 'the fixture saves Hands with no hand provider');
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } throw Error(expr); };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[name="inputs"]') && document.querySelector('[name="inputs"]').closest('.dropdown').dataset.options==='mouse|keyboard'`);
    assert.deepEqual(JSON.parse(await evaluate(`document.querySelector('[name="inputs"]').value`)), ['mouse', 'keyboard']);
    const tags = await evaluate(`document.querySelector('.run-chips')?.textContent ?? ''`);
    assert.match(tags, /Mouse, Keyboard/); assert.doesNotMatch(tags, /Hands/, 'tags do not claim the hidden Hands');
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Desk';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Desk'))`);
    const stored = (await client.presets('launcher')).find(preset => preset.name === 'Desk')!;
    assert.deepEqual(stored.values, {}, 'the preset holds only what was chosen: the inputs are the app\'s own');
    await sleep(500);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard', 'hand'], 'the inactive Hands preference stays saved');
    // Choosing the preset again (after a Custom change) applies its values without dropping the hidden Hands.
    await evaluate(`document.querySelector('#act-fullscreen')?.click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]')?.value==='custom'`);
    await evaluate(`(()=>{const input=document.querySelector('.run-settings-group [name="runPreset"]');input.value='${stored.id}';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]')?.value==='${stored.id}'`);
    await sleep(500);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard', 'hand'], 'applying a preset keeps the hidden Hands saved');
  });
});
