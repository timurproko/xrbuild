import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

// Hand ray is a normal General switch: every press flips it at once while the saves run in order in the background.
test('Hand ray flips instantly on every quick press while saves are held, and a failed save rolls back', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [packager('headset', 'Headset', true)].map(p => ({ dir: f.core, packager: p as any, run: HEADSET_DECLARATION })), problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get(), client = runSettingsClient(f.server.url), handRay = async () => (await client.view('launcher')).values.general?.handRay;
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', headset: undefined }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    // Hold each write before it reaches the panel, so the five presses land before any save can finish.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const realFetch = window.fetch.bind(window);
      window.__held = []; window.__writeStatuses = []; window.__fail = false;
      window.fetch = async (...args) => {
        if (args[1]?.method !== 'PUT' || new URL(args[0], location.href).pathname !== '/api/projects/launcher/portable-run') return realFetch(...args);
        if (window.__fail) return new Response(JSON.stringify({ error: 'disk full' }), { status: 500, headers: { 'content-type': 'application/json' } });
        await new Promise(resolve => window.__held.push(resolve));
        const response = await realFetch(...args);
        window.__writeStatuses.push(response.status);
        return response;
      };
    })()` });
    const until = async (expression: string, message = expression) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#component-settings #act-headset-handRay:enabled') && ${runSettingsRead('launcher')}`);
    const state = () => evaluate(`(()=>{const s=document.querySelector('#act-headset-handRay');return {checked:s.checked,disabled:s.disabled,busy:!!s.closest('[aria-busy="true"]'),chips:document.querySelectorAll('.run-chips, .status-chips [data-run-chip]').length};})()`);
    for (let press = 1; press <= 5; press++) {
      // Each press synchronously, against whatever switch is on screen now.
      await evaluate(`document.querySelector('#act-headset-handRay').click()`);
      const on = press % 2 === 1;
      assert.deepEqual(await state(), { checked: on, disabled: false, busy: false, chips: 0 }, `press ${press} shows at once, without a chip, while the save is held`);
    }
    assert.equal(await handRay(), undefined, 'nothing is saved yet: the writes are held');
    // The next write reaches fetch only after the previous response supplies its new revision.
    for (let write = 1; write <= 5; write++) {
      await until(`window.__held.length === 1`, `write ${write} reaches the gate in order`);
      await evaluate(`window.__held.shift()()`);
      await until(`window.__writeStatuses.length === ${write}`, `the panel replies to write ${write}`);
      assert.equal(await evaluate(`window.__writeStatuses[${write - 1}]`), 200, `the panel saves write ${write}`);
    }
    assert.equal(await handRay(), true, 'five presses end on, as the last press left it');
    assert.equal((await state()).checked, true);

    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#act-headset-handRay')`);
    await until(`${runSettingsRead('launcher')} && document.querySelector('#act-headset-handRay:enabled')?.checked === true`, 'the final state survives a reload');

    await evaluate(`window.__fail=true;document.querySelector('#act-headset-handRay').click()`);
    assert.equal((await state()).checked, false, 'the press shows at once');
    await until(`document.querySelector('#act-headset-handRay').checked===true && [...document.querySelectorAll('.xrb-toast, [role="status"], [role="alert"]')].some(e=>/Not saved/.test(e.textContent))`);
    assert.equal((await state()).chips, 0, 'no chip summary returns');
  });
});
