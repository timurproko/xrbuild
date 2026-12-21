import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Run and Build share one selected platform by slot: Desktop <-> Desktop, Headset <-> Headset, Browser (Run) <-> Station (Build).
test('Run and Build show the same platform slot, survive reload, fall back without forgetting and roll back together', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.packagers = packagers;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });

  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.__fail=false;window.__slow=0;window.fetch=async(...args)=>{if(window.__slow&&args[1]?.method==='PUT'&&/\\/(manifest|active-run-slot)$/.test(String(args[0])))await new Promise(r=>setTimeout(r,window.__slow));if(window.__fail&&args[1]?.method==='PUT'&&/\\/(manifest|active-run-slot)$/.test(String(args[0])))return new Response(JSON.stringify({error:'disk full'}),{status:500,headers:{'content-type':'application/json'}});const response=await realFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    const selectedPlatform = `document.querySelector('#settings .platform-options [aria-pressed="true"]')?.textContent.trim()`;
    const saved = async () => { const m = (await f.get()).manifest; return `${m.target ?? 'host'}:${m.platform ?? ''}`; };
    /** The app's Run platform as the panel keeps it, for this page and any other. */
    const slot = async () => (await client.view('launcher')).platform;
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('#settings .platform-options [aria-pressed="true"]') && ${runSettingsRead('launcher')}`, 'the saved platform is drawn');
      await sleep(100);
    };
    /** Switch surface and read the selection in the same task as the click: no frame shows the old one. */
    const surface = async (name: 'display' | 'build') => {
      const shown = await evaluate(`(() => { document.querySelector('[data-surface="${name}"]').click(); return ${selectedPlatform}; })()`);
      await until(`document.querySelector('[data-surface="${name}"]')?.getAttribute('aria-selected') === 'true'`);
      await sleep(400);
      assert.equal(await evaluate(selectedPlatform), shown, `${name} shows the synced platform from the first frame`);
      return shown as string;
    };
    /**
     * Press a platform: it shows at once, and the press is done once the panel holds `saves`, the shared slot and the app's
     * build target. The page saves in the background, the slot and then for Build the manifest, and on a loaded CI runner
     * one of those requests alone has taken over a second, so no fixed wait covers it; the platform buttons show no busy state.
     */
    const choose = async (label: string, saves: string, message: string) => {
      const button = `[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!!${button}`, `${label} is offered`);
      await evaluate(`${button}.click()`);
      assert.equal(await evaluate(selectedPlatform), label, `${label} is selected at once`);
      let holds = '';
      for (let i = 0; i < 100 && (holds = `${await slot()} ${await saved()}`) !== saves; i++) await sleep(50);
      assert.equal(holds, saves, message);
    };

    await open();
    await surface('display');
    await choose('Headset', 'headset host:', 'a press on Run saves the slot and changes what the app runs on, not what it is built for');
    assert.equal(await surface('build'), 'Headset', 'Run=Headset -> Build shows Headset');
    await choose('Station', 'browser host:station', 'a press on Build saves the slot and is the app\'s build target too');
    assert.equal(await surface('display'), 'Browser', 'Build=Station -> Run shows Browser');
    assert.equal(await saved(), 'host:station', 'opening Run keeps the build target');
    assert.equal(await surface('build'), 'Station', 'and back on Build, Station');
    await choose('Desktop', 'desktop host:', 'a press on Build saves Desktop as the slot and the build target');
    assert.equal(await surface('display'), 'Desktop', 'Build=Desktop -> Run shows Desktop');
    await choose('Browser', 'browser host:', 'a press on Run saves the Browser slot and keeps the build target');
    assert.equal(await surface('build'), 'Station', 'Run=Browser -> Build shows Station');
    assert.equal(await saved(), 'host:', 'shown, not saved: only a press saves a platform');

    // Survives reload, on both surfaces.
    await open();
    assert.equal(await evaluate(selectedPlatform), 'Station');
    assert.equal(await surface('display'), 'Browser');
    assert.equal(await slot(), 'browser');

    // A surface that does not offer the slot's platform shows its first one and keeps the shared selection.
    f.server.panel.packagers = { found: packagers.found.filter(found => found.packager.name !== 'station'), problems: [] };
    await open();
    assert.equal(await surface('build'), 'Desktop', 'Build without Station falls back to its first platform');
    assert.equal(await slot(), 'browser', 'the fallback does not overwrite the shared selection');
    assert.equal(await surface('display'), 'Browser', 'going back to Run restores Browser');
    f.server.panel.packagers = packagers;

    // Switching surface while a slow platform save runs keeps the chosen slot once both saves settle.
    await open();
    await surface('display');
    await choose('Desktop', 'desktop host:', 'a press on Run saves the Desktop slot');
    await evaluate(`window.__slow = 1500`);
    await evaluate(`[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === 'Browser').click(); document.querySelector('[data-surface="build"]').click()`);
    assert.equal(await evaluate(selectedPlatform), 'Station', 'Build shows Station while Browser is still saving');
    for (let i = 0; i < 100 && await slot() !== 'browser'; i++) await sleep(50);
    await sleep(1000); await evaluate(`window.__slow = 0`);
    assert.equal(await slot(), 'browser', 'the queued surface switch does not drop the slot');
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
    assert.equal(await slot(), 'browser', 'and the shared selection back on its slot');
    await evaluate(`window.__fail = false`);
    assert.equal(await surface('display'), 'Browser', 'Run shows the rolled-back slot too');
    assert.equal(await saved(), 'host:');

    // What an earlier panel kept in this browser is not read, and another browser shows the same platform.
    await evaluate(`localStorage.setItem('panel.platformSlot.launcher', 'headset'); localStorage.setItem('panel.surfaceChoice.display.launcher', 'webxr:headset')`);
    await client.platform('launcher', 'desktop');
    await until(`${selectedPlatform} === 'Desktop'`, 'a platform chosen elsewhere shows without a reload');
    await open();
    assert.equal(await surface('display'), 'Desktop');
    assert.equal(await surface('build'), 'Desktop');
  });
});
