import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const packager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('no build'); } };

// Review of PR 182: a platform press whose save fails while the person switches surface must not leave its slot behind.
test('a failed platform press followed by a surface switch rolls the shared slot back', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } throw Error(expr); };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
    const slot = `localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('panel.platformSlot.')))`;
    const before = await evaluate(slot);
    await evaluate(`(()=>{const real=fetch;window.__realFetch=real;window.__failed=0;window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest')){await new Promise(r=>setTimeout(r,700));window.__failed++;return new Response(JSON.stringify({error:'disk full'}),{status:500,headers:{'content-type':'application/json'}});}return real(...args);};document.querySelector('[data-choice="webxr:headset"]').click();document.querySelector('[data-surface="build"]').click();})()`);
    await until(`window.__failed>=1 && document.body.textContent.includes('disk full')`);
    await sleep(500);
    assert.notEqual(await evaluate(slot), 'headset', 'the failed Headset press does not keep the shared slot');
    assert.equal(await evaluate(slot), before, 'the slot is back to the last confirmed one');
    await evaluate(`window.fetch=window.__realFetch;document.querySelector('[data-surface="display"]').click()`);
    await sleep(1500);
    assert.notEqual((await f.get()).manifest.platform, 'headset', 'returning to Run does not save the rejected platform');
    assert.notEqual(await evaluate(slot), 'headset');
  });
});
