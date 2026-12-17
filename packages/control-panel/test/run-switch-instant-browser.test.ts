import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

// Hand ray is a normal switch: every press flips it and its chip at once while the saves run in order in the background.
test('Hand ray flips instantly on every quick press while saves are held, and a failed save rolls back', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [packager('headset', 'Headset', true)].map(p => ({ dir: f.core, packager: p as any, run: HEADSET_DECLARATION })), problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get(), client = runSettingsClient(f.server.url), handRay = async () => (await client.view('launcher')).values.general?.handRay;
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', headset: undefined }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    // Hold every write of the app's Run settings until released, or fail it, so presses land while saves are in flight.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.__held=[];window.__fail=false;window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/portable-run')){if(window.__fail)return new Response(JSON.stringify({error:'disk full'}),{status:500,headers:{'content-type':'application/json'}});await new Promise(r=>window.__held.push(r));}return realFetch(...args);};` });
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#act-headset-handRay') && !!document.querySelector('.run-settings-group .run-chips') && ${runSettingsRead('launcher')}`);
    await sleep(100);
    const state = () => evaluate(`(()=>{const s=document.querySelector('#act-headset-handRay');return {checked:s.checked,disabled:s.disabled,busy:!!s.closest('[aria-busy="true"]'),chip:[...document.querySelectorAll('.run-settings-group .run-chips .state')].some(e=>e.textContent==='Hand ray')};})()`);
    for (let press = 1; press <= 5; press++) {
      // Each press synchronously, against whatever switch is on screen now.
      await evaluate(`document.querySelector('#act-headset-handRay').click()`);
      const on = press % 2 === 1;
      assert.deepEqual(await state(), { checked: on, disabled: false, busy: false, chip: on }, `press ${press} shows at once with its chip, while the save is held`);
    }
    assert.equal(await handRay(), undefined, 'nothing is saved yet: the writes are held');
    await until(`window.__held.length>0`);
    for (let i = 0; i < 20 && await handRay() !== true || await evaluate(`window.__held.length>0`); i++) { await evaluate(`window.__held.splice(0).forEach(r=>r())`); await sleep(100); }
    assert.equal(await handRay(), true, 'five presses end on, as the last press left it');
    assert.equal((await state()).checked, true);

    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#act-headset-handRay')`);
    await until(runSettingsRead('launcher')); await sleep(100);
    assert.equal(await evaluate(`document.querySelector('#act-headset-handRay').checked`), true, 'the final state survives a reload');

    await evaluate(`window.__fail=true;document.querySelector('#act-headset-handRay').click()`);
    assert.equal((await state()).checked, false, 'the press shows at once');
    await until(`document.querySelector('#act-headset-handRay').checked===true && [...document.querySelectorAll('.xrb-toast, [role="status"], [role="alert"]')].some(e=>/Not saved/.test(e.textContent))`);
    assert.equal((await state()).chip, true, 'the chip rolls back with the switch');
  });
});
