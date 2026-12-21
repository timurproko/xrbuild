import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('no build'); } };
const PLATFORM: Record<string, string> = { 'host:': 'desktop', 'webxr:': 'browser', 'webxr:headset': 'headset' };
const REFUSALS: Record<number, unknown> = {
  500: { error: 'disk full' },
  409: { error: 'The Run platform changed elsewhere', details: { stale: 'run-settings' } },
  400: { error: 'Refused', fields: [{ field: 'platform', message: 'Refused' }] },
};
// Every press ends on Headset, so a leaked slot is visible. Writes: the first carries press 1, a later one the last queued press.
const PRESSES = [['webxr:headset'], ['webxr:', 'webxr:headset'], ['webxr:', 'host:', 'webxr:headset']];
const CASES = PRESSES.flatMap(presses => [false, true].flatMap(switched => (presses.length > 1 ? ['first', 'last'] : ['first']).flatMap(fail =>
  [500, 409, 400].map(status => ({ presses, switched, fail, status })))));

// Reviews of PR 182: whatever the number of queued presses and surface switches, a platform press whose write fails or is
// refused leaves the shared slot on the last confirmed platform, and returning to Run never saves the rejected one.
test('failed or refused platform presses roll the shared slot back to the last confirmed platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: 900000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.packagers = { found: [{ dir: f.core, packager, run: HEADSET_DECLARATION }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  const original = (await f.get()).manifest;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Browser is offered as a standalone WebXR platform, so Run has Desktop, Browser and Headset.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.fetch=async(...args)=>{const response=await realFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    const sees = async (expr: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return true; await sleep(50); }
      return false;
    };
    const until = async (expr: string, label = expr) => assert.ok(await sees(expr), label);
    const slot = async () => (await client.view('launcher')).platform, shown = `document.querySelector('#settings .platform-options [aria-pressed="true"]')?.dataset.choice`;
    const refused = `document.querySelector('[data-toast-id="platform-save-launcher"][role="alert"] strong')?.textContent === 'Not saved'`;
    const failures: string[] = [];
    for (const c of CASES) {
      const name = `${c.presses.length} press(es) ${c.presses.join(' > ')}, ${c.switched ? 'then Build' : 'no switch'}, ${c.fail} write fails with ${c.status}`;
      await client.platform('launcher', 'desktop');
      await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`localStorage.clear()`);
      await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`!!document.querySelector('[data-choice="webxr:headset"]') && !!document.querySelector('[data-choice="webxr:"]')`, `${name}: choices`);
      const failFrom = c.fail === 'first' ? 1 : 2;
      await evaluate(`(()=>{const real=fetch;window.__realFetch=real;window.__puts=0;window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/active-run-slot')){const n=++window.__puts;if(n===1)await new Promise(r=>window.__release=r);if(n>=${failFrom})return new Response(${JSON.stringify(JSON.stringify(REFUSALS[c.status]))},{status:${c.status},headers:{'content-type':'application/json'}});}return real(...args);};document.querySelector('[data-choice="${c.presses[0]}"]').click();})()`);
      await until(`typeof window.__release==='function'`, `${name}: first write held`);
      for (const choice of c.presses.slice(1)) await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
      if (c.switched) await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await evaluate(`window.__release()`);
      // The confirmed platform: unchanged when the first write fails, press 1's when only the queued write fails.
      const confirmed = c.fail === 'first' ? 'host:' : c.presses[0], expected = PLATFORM[confirmed];
      // The confirmed slot can be on disk before the queued refusal has finished reloading it into the page.
      const notice = await sees(refused);
      const restored = c.switched || await sees(`${shown} === ${JSON.stringify(confirmed)}`);
      const after = { slot: await slot(), shown: c.switched ? null : await evaluate(shown) };
      if (!notice || !restored || after.slot !== expected || !c.switched && after.shown !== confirmed) {
        failures.push(`${name}: refusal notice ${notice}, saved ${after.slot} (want ${expected}), shown ${after.shown} (want ${confirmed})`);
        continue;
      }
      await evaluate(`window.fetch=window.__realFetch`);
      if (c.switched) {
        await evaluate(`document.querySelector('[data-surface="display"]').click()`);
        const runSelected = `!!document.querySelector('[data-surface="display"][aria-selected="true"]')`;
        if (!await sees(`${runSelected} && ${shown} === ${JSON.stringify(confirmed)}`)) failures.push(`${name}: returning to Run shows ${await evaluate(shown)} (want ${confirmed})`);
        const back = await slot();
        if (back !== expected) failures.push(`${name}: returning to Run saved ${back} (want ${expected})`);
      }
    }
    assert.deepEqual(failures, [], `${failures.length} of ${CASES.length} cases`);
    assert.deepEqual((await f.get()).manifest, original, 'no press on Run changed the app itself');
  });
});
