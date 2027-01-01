import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Run and Build choose their platform separately: Run's choice is the app's Run slot, Build's is the manifest's build target.
test('Run and Build keep separate platforms, survive reload, fall back without forgetting and roll back on their own', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.packagers = packagers;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });

  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.__fail=false;window.__slow=0;window.fetch=async(...args)=>{if(window.__slow&&args[1]?.method==='PUT'&&/\\/(manifest|active-run-slot)$/.test(String(args[0])))await new Promise(r=>setTimeout(r,window.__slow));if(window.__fail&&args[1]?.method==='PUT'&&/\\/(manifest|active-run-slot)$/.test(String(args[0])))return new Response(JSON.stringify({error:'disk full'}),{status:500,headers:{'content-type':'application/json'}});const response=await realFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    const selectedPlatform = `document.querySelector('#settings .platform-options [aria-pressed="true"]')?.textContent.trim()`;
    const saved = async () => { const m = (await f.get()).manifest; return `${m.target ?? 'host'}:${m.platform ?? ''}`; };
    /** The app's Run platform as the panel keeps it, for this page and any other. Build never writes it. */
    const slot = async () => (await client.view('launcher')).platform;
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      // Until the startup reads end with the live plugin list, each tab offers the platforms this browser last knew. After a
      // packager leaves, those still hold it, so Build would show the saved platform and fall back only once the list lands.
      await until(`!!document.querySelector('#settings .platform-options [aria-pressed="true"]') && ${runSettingsRead('launcher')} && document.body.hasAttribute('data-panel-loaded')`, 'the saved platform is drawn from the live plugin list');
      await sleep(100);
    };
    /** Switch surface and read the selection in the same task as the click: no frame shows the old one. */
    const surface = async (name: 'display' | 'build') => {
      const shown = await evaluate(`(() => { document.querySelector('[data-surface="${name}"]').click(); return ${selectedPlatform}; })()`);
      await until(`document.querySelector('[data-surface="${name}"]')?.getAttribute('aria-selected') === 'true'`);
      await sleep(400);
      assert.equal(await evaluate(selectedPlatform), shown, `${name} shows its own platform from the first frame`);
      return shown as string;
    };
    /**
     * Press a platform: it shows at once, and the press is done once the panel holds `saves`, the Run slot and the app's
     * build target. The page saves in the background and on a loaded CI runner one request alone has taken over a second,
     * so no fixed wait covers it; the platform buttons show no busy state.
     */
    const choose = async (label: string, saves: string, message: string) => {
      const button = `[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!!${button}`, `${label} is offered`);
      await evaluate(`${button}.click()`);
      // The press renders on the page's next frame, before any save; it never waits for the panel.
      for (let i = 0; i < 40 && await evaluate(selectedPlatform) !== label; i++) await sleep(25);
      assert.equal(await evaluate(selectedPlatform), label, `${label} is selected without waiting for the save`);
      let holds = '';
      for (let i = 0; i < 100 && (holds = `${await slot()} ${await saved()}`) !== saves; i++) await sleep(50);
      assert.equal(holds, saves, message);
    };

    await open();
    await surface('display');
    await choose('Headset', 'headset host:', 'a press on Run saves the Run slot and leaves the build target');
    assert.equal(await surface('build'), 'Desktop', 'Run=Headset leaves Build on Desktop');
    await choose('Station', 'headset host:station', 'a press on Build saves the build target and leaves the Run slot');
    assert.equal(await surface('display'), 'Headset', 'Build=Station leaves Run on Headset');
    await choose('Browser', 'browser host:station', 'a press on Run saves Browser and keeps the build target');
    assert.equal(await surface('build'), 'Station', 'Run=Browser leaves Build on Station');
    await choose('Desktop', 'browser host:', 'a press on Build saves Desktop as the build target only');
    assert.equal(await surface('display'), 'Browser', 'and Run keeps Browser');

    // Survives reload, on both surfaces.
    await surface('build');
    await choose('Station', 'browser host:station', 'Station on Build again');
    await open();
    assert.equal(await surface('build'), 'Station');
    assert.equal(await surface('display'), 'Browser');
    assert.equal(await slot(), 'browser');

    // A surface that does not offer its saved platform shows its first one and keeps the saved choice.
    f.server.panel.packagers = { found: packagers.found.filter(found => found.packager.name !== 'station'), problems: [] };
    await open();
    assert.equal(await surface('build'), 'Desktop', 'Build without Station falls back to its first platform');
    assert.equal(await saved(), 'host:station', 'the fallback does not overwrite the saved build target');
    assert.equal(await surface('display'), 'Browser', 'Run is unaffected');
    f.server.panel.packagers = packagers;

    // Switching surface while a slow save runs keeps each surface's choice once the save settles.
    await open();
    await surface('display');
    await choose('Desktop', 'desktop host:station', 'a press on Run saves the Desktop slot');
    await evaluate(`window.__slow = 1500`);
    await evaluate(`[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === 'Browser').click(); document.querySelector('[data-surface="build"]').click()`);
    assert.equal(await evaluate(selectedPlatform), 'Station', 'Build shows Station while Browser is still saving');
    for (let i = 0; i < 100 && await slot() !== 'browser'; i++) await sleep(50);
    await sleep(1000); await evaluate(`window.__slow = 0`);
    assert.equal(await slot(), 'browser', 'the queued surface switch does not drop the Run slot');
    assert.equal(await saved(), 'host:station', 'nor the build target');
    assert.equal(await surface('display'), 'Browser');
    assert.equal(await surface('build'), 'Station');

    // A failed save rolls back only its own surface.
    await open();
    await surface('build');
    await evaluate(`window.__fail = true`);
    await evaluate(`[...document.querySelectorAll('#settings .platform-options [data-choice]')].find(b => b.textContent.trim() === 'Headset').click()`);
    await until(`${selectedPlatform} === 'Station'`, 'the failed save puts Build back on Station');
    await sleep(300);
    assert.equal(await slot(), 'browser', 'Run keeps its slot');
    await evaluate(`window.__fail = false`);
    assert.equal(await surface('display'), 'Browser', 'Run still shows Browser');
    assert.equal(await saved(), 'host:station');

    // What an earlier panel kept in this browser is not read, and another browser shows the same Run platform.
    await evaluate(`localStorage.setItem('panel.platformSlot.launcher', 'headset'); localStorage.setItem('panel.surfaceChoice.display.launcher', 'webxr:headset')`);
    await client.platform('launcher', 'desktop');
    await until(`${selectedPlatform} === 'Desktop'`, 'a Run platform chosen elsewhere shows without a reload');
    await open();
    assert.equal(await surface('display'), 'Desktop');
    assert.equal(await surface('build'), 'Station', 'while Build keeps its own');
  });
});
