import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

// Browser (WebXR preview, no packager platform) runs from presets like Desktop and Headset: its own list, its own values.
test('Run > Browser has its own Run presets, RUN first and chips of the values its fields show', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  // A native display choice saved for Desktop must not leak into Browser's chips or presets.
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', display: 'sr-display', inputs: ['mouse'], scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const originalFetch=fetch;window.fetch=async(...args)=>{const response=await originalFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`);
    };
    const chips = () => evaluate(`[...document.querySelectorAll('.run-settings-group .run-chips .state:not([aria-label="All values"])')].map(e=>e.textContent)`);
    const shownDisplay = () => evaluate(`document.querySelector('#settings [name="display"]').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim()`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('[data-choice="webxr:"][aria-pressed="true"]') && !!document.querySelector('.run-settings-group .run-chips')`);

    await until(`!document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [role=tab]')?.dataset.tab`), 'run', 'RUN is the first settings tab on Browser');
    assert.equal(await evaluate(`!!document.querySelector('.project-workflow-tabs .run-presets [data-presets-button]')`), true, 'the Run presets icon sits in the upper header');
    assert.deepEqual(await chips(), [await shownDisplay(), 'Mouse', '3D'], 'chips are the monitor and inputs Browser shows, never the saved native display');

    // What a preset holds is a field, what it does not is a chip: Fullscreen and 2D are labelled switches under the dropdowns.
    const layout = () => evaluate(`(()=>{const line=document.querySelector('.runtime-settings .xrb-field-switches'),display=document.querySelector('#settings [name="display"]').closest('.dropdown').getBoundingClientRect();
      return {switches:[...(line?.querySelectorAll('[role="switch"]')??[])].map(s=>document.getElementById(s.getAttribute('aria-labelledby')).textContent),
        below:!!line&&line.getBoundingClientRect().top>=display.bottom, chips:[...document.querySelectorAll('.display-options label')].map(l=>l.textContent.trim())};})()`);
    assert.deepEqual(await layout(), { switches: ['Fullscreen', 'Perspective'], below: true, chips: ['Dev server'] }, 'Browser: switches under Display/Input, only Dev server on the Platform row');
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!document.querySelector('.run-adjust-dialog [data-run-option="flat"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-adjust-grid .xrb-field-switches [role="switch"]')].map(s=>s.dataset.runOption)`), ['fullscreen', 'flat'], 'the Run dialog has the same switches');
    assert.equal(await evaluate(`!!document.querySelector('.run-adjust-dialog .xrb-toggle-pill')`), false, 'no pills in the Run dialog');
    await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click()`);

    // Save a Browser preset through the shared presets menu.
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Browser wall';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Browser wall'))`);
    const stored = (await client.presets('launcher')).find(preset => preset.name === 'Browser wall')!;
    assert.deepEqual(stored.values, {}, 'a preset holds what was chosen on Run; the app\'s own Input stays the app\'s');
    await until(`document.querySelector('#settings [name="runPreset"], .run-settings-group [name="runPreset"]')?.value==='${stored.id}'`);

    // Editing a field makes the app Custom; choosing the preset puts its values back.
    await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    assert.ok((await chips()).includes('Fullscreen'), 'chips follow Browser\'s Fullscreen at once');
    await evaluate(`(()=>{const input=document.querySelector('.run-settings-group [name="runPreset"]');input.value='${stored.id}';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='${stored.id}' && !document.querySelector('#act-fullscreen').checked`);
    assert.equal((await f.get()).manifest.display, 'sr-display', 'a Browser preset never replaces the Desktop display');

    // Browser presets are Browser's own list: Desktop does not offer them and Browser does not offer Desktop's.
    const options = () => evaluate(`(()=>{const owner=document.querySelector('.run-settings-group [name="runPreset"]').closest('.dropdown');owner.querySelector('.dropdown-btn').click();const labels=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>e.textContent.trim());owner.querySelector('.dropdown-btn').click();return labels;})()`);
    assert.deepEqual(await options(), ['Custom', 'Browser wall']);
    await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
    await until(`document.querySelector('[data-choice="host:"][aria-pressed="true"]') && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    assert.deepEqual(await options(), ['Custom'], 'Desktop lists no Browser preset');
    // Desktop uses the same switches; a 3D display keeps Fullscreen forced on with its reason.
    assert.deepEqual(await layout(), { switches: ['Fullscreen', 'Perspective'], below: true, chips: ['Dev server'] }, 'Desktop: the same rule');
    assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector('#settings-run-fullscreen-label').closest('.xrb-field-label, div').parentElement.querySelector('[role="switch"]');return {checked:s.checked,disabled:s.disabled,id:s.id,tip:s.closest('[data-tooltip]').dataset.tooltip};})()`),
      { checked: true, disabled: true, id: '', tip: '3D displays always run fullscreen.' }, 'the saved 3D display forces Fullscreen');
  });
});
