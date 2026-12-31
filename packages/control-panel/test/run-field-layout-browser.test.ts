import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const headsetPackager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } };

test('General keeps half columns and a following switches line; busy ends at write acknowledgement', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: headsetPackager as any, run: HEADSET_DECLARATION }], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (condition: string) => { for (let i=0;i<160;i++) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(condition); };
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('button.proj.selected')?.dataset.id==='launcher'&&!!document.querySelector('#component-settings [name="display"]')&&!document.querySelector('.runtime-settings').textContent.includes('Refreshing')&&${runSettingsRead('launcher')}`);
    await sleep(100);
    // Inert structure: the top row holds the platform choice (and Dev server), General holds the Run fields, and there is
    // no lower Run section, preset dropdown, Adjust dialog, value chips or summary; one presets icon, in the Settings header.
    const structure = () => evaluate(`(()=>{const top=document.querySelector('#settings'),card=document.querySelector('.component-settings-card');return {
      topFields:[...top.querySelectorAll('[name]')].map(e=>e.getAttribute('name')).filter(n=>['display','inputs','headsetInputs','fullscreen','perspective','cursor','handsPreset'].includes(n)),
      generalFirst:card.querySelector('#settings-sections > .component-settings-group')?.dataset.settingsKey,
      display:!!card.querySelector('[data-settings-key="general"] [name="display"]'),
      legacy:['.run-adjust-dialog','[data-run-adjust]','[data-settings-key="run"]','[data-settings-section="run"]','[name="runPreset"]','.run-chips','.runtime-settings .status-chips'].filter(q=>document.querySelector(q)),
      presets:document.querySelectorAll('[data-presets-button][aria-label*="Run presets"]').length,
      inHeader:!!card.querySelector('.settings-owner-heading [data-presets-button]')};})()`);
    const inert = { topFields: [], generalFirst: 'main', display: true, legacy: [], presets: 1, inHeader: true };
    assert.deepEqual(await structure(), inert, 'Run: inert structure');
    const desktop = await evaluate(`document.querySelector('#component-settings [name="display"]').closest('.dropdown').getBoundingClientRect().width`);
    // The Headset fields show while the platform is still being saved, and an edit made then waits for that save before it shows.
    // So the edits below wait for the page's own read of its Run settings after the platform write. run-settings-shown fires only
    // when the page's saved view changes; listening from the click on, its first one is that read's answer, however late the
    // panel sends it. Polling the panel from the page instead would queue that read behind the poll in Chrome's cache.
    await evaluate(`window.__headsetViewRead=false;document.addEventListener('run-settings-shown',e=>{if(e.detail.id==='launcher')window.__headsetViewRead=true;});document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!document.querySelector('#component-settings [name="headsetInputs"]')&&window.__headsetViewRead`);
    assert.deepEqual(await structure(), { ...inert, generalFirst: 'general', display: false }, 'Headset: inert structure');
    const geometry = () => evaluate(`(()=>{const root=document.querySelector('#component-settings'),input=root.querySelector('[name="headsetInputs"]').closest('.dropdown').getBoundingClientRect(),controller=root.querySelector('[name="pointerController"]'),offered=root.querySelector('[name="pointerMode"]')?.closest('.dropdown').dataset.options??null,output=root.querySelector('[name="headsetMode"]').closest('.dropdown').getBoundingClientRect(),grid=root.querySelector('.runtime-settings').getBoundingClientRect();return {width:input.width,x:output.left-grid.left,inputBeside:Math.abs(input.top-output.top)<1&&input.left>output.right,controller:!!controller,offered};})()`);
    for (const values of [[], ['hand'], ['controller'], ['hand','controller']]) {
      await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(values))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      // run-settings-shown also fires for per-platform previews, so the edit may still wait for the Headset platform save
      // before it shows: wait for the fields it governs to follow, then measure.
      // The Controller switch and Ray pointer's Mode follow Input but sit in the Pointer section, not in General's half-column grid.
      await until(`(()=>{const root=document.querySelector('#component-settings');return !!root.querySelector('[name="pointerController"]')===${values.includes('controller')}&&(root.querySelector('[name="pointerMode"]')?.closest('.dropdown').dataset.options??'')===${JSON.stringify(values.join('|'))};})()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values.general?.inputs)===${JSON.stringify(JSON.stringify(values))})`);
      const g = await geometry(); assert.ok(Math.abs(g.width-desktop)<=1); assert.equal(g.x,0,'Output starts the row, as on Desktop'); assert.equal(g.inputBeside,true,'Input sits beside Output'); assert.equal(g.controller,values.includes('controller')); assert.equal(g.offered,values.length?values.join('|'):null);
      if (g.offered) assert.equal(await evaluate(`[...document.querySelectorAll('#component-settings [name="pointerController"],#component-settings [name="pointerMode"]')].every(e=>!!e.closest('#settings-section-pointer'))`), true, 'Pointer fields sit in the Pointer section');
    }
    // Publish and Build show the same structure: Run fields are never in their top rows.
    for (const surface of ['publish', 'build']) {
      const tab = await evaluate(`!!document.querySelector('[data-surface="${surface}"]')`);
      if (!tab) continue;
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      // Build has its own platform, so it shows the Headset fields only once Headset is chosen there.
      if (surface === 'build') await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]').getAttribute('aria-selected')==='true'&&!!document.querySelector('#component-settings [name="headsetInputs"]')`);
      assert.deepEqual(await structure(), { ...inert, generalFirst: 'general', display: false }, `${surface}: inert structure`);
      // The Headset fields paint from the platform preview before Build's platform write lands: wait for it to be saved.
      if (surface === 'build') await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(saved=>saved.manifest?.platform==='headset')`);
    }
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true'&&!!document.querySelector('#component-settings [name="headsetInputs"]')`);
    const narrow = await evaluate(`(()=>{const grid=document.querySelector('.runtime-settings');grid.style.width='320px';const r=grid.getBoundingClientRect(),fields=[...grid.querySelectorAll('.dropdown')].map(e=>e.getBoundingClientRect());const result={width:fields[0].width,inside:fields.every(b=>b.right<=r.right+1)};grid.style.width='';return result;})()`);
    assert.deepEqual(narrow,{width:320,inside:true});
    // Hold the acknowledgement and all catalog reads from the write on independently. A completed write must not spin for the
    // catalog. A platform save still settling (it reloads the catalog before an edit may start) is not held, or it never settles.
    await evaluate(`(()=>{const read=window.fetch;window.__holdCatalog=true;window.__catalog=[];window.fetch=async(...args)=>{const u=new URL(String(args[0]),location.href);if(args[1]?.method==='PUT'&&u.pathname.endsWith('/portable-run'))window.__writeStarted=true;if(u.pathname==='/api/projects'&&(!args[1]?.method||args[1].method==='GET')&&window.__holdCatalog&&window.__writeStarted)await new Promise(r=>window.__catalog.push(r));const response=await read(...args);if(args[1]?.method==='PUT'&&u.pathname.endsWith('/portable-run')){window.__writePersisted=true;await new Promise(r=>window.__releaseWrite=r);}return response;};const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value='[]';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    try {
      await until(`window.__writePersisted && document.querySelector('#component-settings [name="headsetInputs"]').closest('.dropdown').getAttribute('aria-busy')==='true'`);
      await evaluate(`window.__releaseWrite()`);
      await until(`document.querySelector('#component-settings [name="headsetInputs"]').closest('.dropdown').getAttribute('aria-busy')!=='true'`);
      assert.equal(await evaluate(`window.__holdCatalog`),true);
      await sleep(200); assert.equal(await evaluate(`document.querySelector('#component-settings [name="headsetInputs"]').closest('.dropdown').hasAttribute('aria-busy')`),false);
    } finally { await evaluate(`window.__holdCatalog=false;window.__releaseWrite?.();for(const release of window.__catalog)release()`); }
  });
});
