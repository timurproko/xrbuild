import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Run and Build share one selected platform by slot: Desktop <-> Desktop, Headset <-> Headset, Browser (Run) <-> Station (Build).
test('Run and Build show the same platform slot, survive reload, fall back without forgetting and roll back together', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t);
  const packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.packagers = packagers;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });

  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.__fail=false;window.__slow=0;window.fetch=async(...args)=>{if(window.__slow&&args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest'))await new Promise(r=>setTimeout(r,window.__slow));if(window.__fail&&args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest'))return new Response(JSON.stringify({error:'disk full'}),{status:500,headers:{'content-type':'application/json'}});const response=await realFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    const selectedPlatform = `document.querySelector('#settings .platform-options [aria-pressed="true"]')?.textContent.trim()`;
    const saved = async () => { const m = (await f.get()).manifest; return `${m.target ?? 'host'}:${m.platform ?? ''}`; };
    const settled = `!document.querySelector('#settings [aria-busy="true"]')`;
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('#settings .platform-options [aria-pressed="true"]')`, 'the platform is drawn');
    };
    /** Switch surface and read the selection in the same task as the click: no frame shows the old one. */
    const surface = async (name: 'display' | 'build') => {
      const shown = await evaluate(`(() => { document.querySelector('[data-surface="${name}"]').click(); return ${selectedPlatform}; })()`);
      await until(`document.querySelector('[data-surface="${name}"]')?.getAttribute('aria-selected') === 'true'`);
      await sleep(400);
      assert.equal(await evaluate(selectedPlatform), shown, `${name} shows the synced platform from the first frame`);
      return shown as string;
    };
    const choose = async (label: string) => {
      const button = `[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!!${button}`, `${label} is offered`);
      await evaluate(`${button}.click()`);
      assert.equal(await evaluate(selectedPlatform), label, `${label} is selected at once`);
      await sleep(600); await until(settled);
    };
    const slot = () => evaluate(`localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('panel.platformSlot.')) ?? '')`);

    await open();
    await surface('display');
    await choose('Headset');
    assert.equal(await surface('build'), 'Headset', 'Run=Headset -> Build shows Headset');
    assert.equal(await saved(), 'webxr:headset');
    await choose('Station');
    assert.equal(await surface('display'), 'Browser', 'Build=Station -> Run shows Browser');
    assert.equal(await saved(), 'webxr:');
    assert.equal(await surface('build'), 'Station', 'and back on Build, Station');
    await choose('Desktop');
    assert.equal(await surface('display'), 'Desktop', 'Build=Desktop -> Run shows Desktop');
    await choose('Browser');
    assert.equal(await surface('build'), 'Station', 'Run=Browser -> Build shows Station');

    // Survives reload, on both surfaces.
    await open();
    assert.equal(await evaluate(selectedPlatform), 'Station');
    assert.equal(await surface('display'), 'Browser');
    assert.equal(await slot(), 'alt');

    // A surface that does not offer the slot's platform shows its first one and keeps the shared selection.
    f.server.panel.packagers = { found: packagers.found.filter(found => found.packager.name !== 'station'), problems: [] };
    await open();
    assert.equal(await surface('build'), 'Desktop', 'Build without Station falls back to its first platform');
    assert.equal(await slot(), 'alt', 'the fallback does not overwrite the shared selection');
    assert.equal(await surface('display'), 'Browser', 'going back to Run restores Browser');
    f.server.panel.packagers = packagers;

    // Switching surface while a slow platform save runs keeps the chosen slot once both saves settle.
    await open();
    await surface('display');
    await choose('Desktop');
    await evaluate(`window.__slow = 1500`);
    await evaluate(`[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === 'Browser').click(); document.querySelector('[data-surface="build"]').click()`);
    assert.equal(await evaluate(selectedPlatform), 'Station', 'Build shows Station while Browser is still saving');
    for (let i = 0; i < 100 && await saved() !== 'host:station'; i++) await sleep(50);
    await sleep(1000); await evaluate(`window.__slow = 0`);
    assert.equal(await slot(), 'alt', 'the queued surface switch does not drop the slot');
    assert.equal(await surface('display'), 'Browser');
    assert.equal(await surface('build'), 'Station');

    // A failed save rolls both surfaces back together.
    await open();
    await surface('build');
    assert.equal(await evaluate(selectedPlatform), 'Station');
    await evaluate(`window.__fail = true`);
    await evaluate(`[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === 'Headset').click()`);
    await until(`${selectedPlatform} === 'Station'`, 'the failed save puts Build back on Station');
    await sleep(300);
    assert.equal(await slot(), 'alt', 'and the shared selection back on its slot');
    await evaluate(`window.__fail = false`);
    assert.equal(await surface('display'), 'Browser', 'Run shows the rolled-back slot too');
    assert.equal(await saved(), 'webxr:');

    // The old per-surface choices are read once the shared one is absent, the Run tab's first.
    await evaluate(`(() => { const key = Object.keys(localStorage).find(k => k.startsWith('panel.platformSlot.')), id = key.slice('panel.platformSlot.'.length);
      localStorage.removeItem(key);
      localStorage.setItem('panel.surfaceChoice.display.' + id, 'webxr:headset'); localStorage.setItem('panel.surfaceChoice.build.' + id, 'host:'); })()`);
    await open();
    assert.equal(await surface('build'), 'Headset', 'migrated from the Run selection first');
    assert.equal(await evaluate(`Object.keys(localStorage).filter(k => k.startsWith('panel.surfaceChoice.')).length`), 2, 'old data is not rewritten');
  });
});
