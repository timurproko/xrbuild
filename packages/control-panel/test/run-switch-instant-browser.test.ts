import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

test('The Controller switch flips immediately, re-enables after each save, and rolls back a failed save', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [packager('headset', 'Headset', true)].map(p => ({ dir: f.core, packager: p as any, run: HEADSET_DECLARATION })), problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get(), client = runSettingsClient(f.server.url), models = async () => (await client.view('launcher')).values.general?.controllerModels;
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', headset: undefined }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    // Hold each write before it reaches the panel so the pending state can be asserted independently of the server.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const realFetch = window.fetch.bind(window);
      window.__held = []; window.__writeStatuses = []; window.__fail = false;
      window.fetch = async (...args) => {
        if (args[1]?.method !== 'PUT' || new URL(args[0], location.href).pathname !== '/api/projects/launcher/portable-run') return realFetch(...args);
        await new Promise(resolve => window.__held.push(resolve));
        if (window.__fail) return new Response(JSON.stringify({ error: 'disk full' }), { status: 500, headers: { 'content-type': 'application/json' } });
        const response = await realFetch(...args);
        window.__writeStatuses.push(response.status);
        return response;
      };
    })()` });
    const until = async (expression: string, message = expression) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    // A new app draws the controller (Realistic); off keeps its ray, so it saves Simple ray.
    const switchInput = `document.querySelector('#settings-pointer-controller')`;
    await until(`${switchInput} && !${switchInput}.disabled && ${runSettingsRead('launcher')}`);
    const state = () => evaluate(`(()=>{const s=${switchInput};return {checked:s.checked,disabled:s.disabled,busy:!!s.closest('[aria-busy="true"]'),chips:document.querySelectorAll('.run-chips, .status-chips [data-run-chip]').length};})()`);
    for (let press = 1; press <= 5; press++) {
      const before = await models();
      await evaluate(`${switchInput}.click()`);
      const on = press % 2 === 0;
      const pending = { checked: on, disabled: true, busy: false, chips: 0 };
      assert.deepEqual(await state(), pending, `press ${press} shows at once without a chip`);
      await until(`window.__held.length === 1`, `write ${press} reaches the gate`);
      await evaluate(`${switchInput}.click()`);
      assert.deepEqual(await state(), pending, 'the disabled switch ignores another press');
      assert.equal(await models(), before, 'the held write has not changed the server value');
      await evaluate(`window.__held.shift()()`);
      await until(`window.__writeStatuses.length === ${press} && !${switchInput}.disabled`, `write ${press} succeeds and the switch re-enables`);
      assert.equal(await evaluate(`window.__writeStatuses[${press - 1}]`), 200);
      assert.equal(await models(), on ? 'realistic' : 'simple', 'the enabled switch reflects the saved value');
    }
    assert.equal(await models(), 'simple', 'five saved presses end off, as the last press left it');
    assert.equal((await state()).checked, false);

    await navigate(`${f.server.url}?project=launcher`, `!!${switchInput}`);
    await until(`${runSettingsRead('launcher')} && document.querySelector('#settings-pointer-controller:enabled')?.checked === false`, 'the final state survives a reload');

    await evaluate(`window.__fail=true;${switchInput}.click()`);
    assert.deepEqual(await state(), { checked: true, disabled: true, busy: false, chips: 0 }, 'the failed edit starts with the same pending state');
    await until(`window.__held.length === 1`);
    await evaluate(`window.__held.shift()()`);
    await until(`!${switchInput}.checked && !${switchInput}.disabled && [...document.querySelectorAll('.ds-toast, [role="status"], [role="alert"]')].some(e=>/Not saved/.test(e.textContent))`);
    assert.equal(await models(), 'simple', 'the failed edit did not change the stored value');
    assert.equal((await state()).chips, 0, 'no chip summary returns');
  });
});
