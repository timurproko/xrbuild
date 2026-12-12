import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

// Review of PR 182: a queued Headset removal (Controllers on) merged with a later Hand ray edit must keep Controllers on.
test('changing Controllers while a Hand ray write is held keeps both last choices', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t), p = await f.get();
  f.server.panel.packagers = { found: [{ dir: f.core, packager: { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('no build'); } }, run: HEADSET_DECLARATION }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', headset: { controllers: false } }, revision: p.manifestRevision, mtimeMs: p.manifestMtimeMs })).status, 200);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } throw Error(expr); };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#act-headset-handRay')`);
    await evaluate(`(()=>{const real=fetch;window.__writes=0;window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest')&&++window.__writes===1)await new Promise(r=>window.__release=r);return real(...args);};document.querySelector('#act-headset-handRay').click();})()`);
    await until(`typeof window.__release==='function'`);
    await evaluate(`document.querySelector('#act-headset-handRay').click()`);
    await evaluate(`document.querySelector('[name="headsetInputs"]').closest('.dropdown').querySelector('.dropdown-btn').click();[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Controllers').click();document.body.click()`);
    await until(`JSON.parse(document.querySelector('[name="headsetInputs"]').value).includes('controller')`);
    await evaluate(`document.querySelector('#act-headset-handRay').click()`);
    await evaluate(`window.__release()`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.headset?.handRay===true)`);
    await sleep(500);
    const saved = (await f.get()).manifest.headset;
    assert.notEqual(saved?.controllers, false, 'the last Controllers choice (on) is saved');
    assert.equal(saved?.handRay, true, 'the last Hand ray choice (on) is saved');
  });
});
