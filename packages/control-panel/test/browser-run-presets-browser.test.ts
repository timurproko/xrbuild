import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { checkedRunPreset, runSettingsClient } from './run-settings.client.ts';
import { monitorNames } from '../src/monitors.ts';

// Browser (WebXR preview, no packager platform) runs from presets like Desktop and Headset: its own list, its own values.
test('Run > Browser has its own Run presets in the Runtime header, General first, and no value chips', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  // One virtual machine screen in place of the machine's own read: that read starts PowerShell, which on a busy CI runner
  // was still running after 9 s while Display showed Refreshing.
  f.server.panel.monitors = async () => monitorNames([{ index: 0, device: '\\\\.\\DISPLAY1', name: 'Generic PnP Monitor', primary: true, width: 1920, height: 1080,
    devicePath: '\\\\?\\DISPLAY#MSH062E#5&1a097cd8&0&UID5527112#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}' }]);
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
    const shown = () => evaluate(checkedRunPreset());
    const shownDisplay = () => evaluate(`document.querySelector('#component-settings [name="display"]').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim()`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('[data-choice="webxr:"][aria-pressed="true"]') && !!document.querySelector('.component-settings-card .run-presets [data-presets-button]')`);

    await until(`!document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [role=tab]')?.dataset.tab`), 'general', 'GENERAL is the first settings tab on Browser');
    assert.equal(await evaluate(`document.querySelector('.component-settings-card .settings-owner-heading .run-presets [data-presets-button]').getAttribute('aria-label').replace(': custom values', '')`), 'Browser Run presets', 'the Run presets icon sits in the Settings header');
    assert.equal(await evaluate(`!!document.querySelector('[name="runPreset"], .run-chips')`), false, 'no preset dropdown or value chips');
    assert.doesNotMatch(String(await shownDisplay()), /sr.?display/i, 'Display shows the monitor Browser runs on, never the saved native display');

    const layout = () => evaluate(`(()=>{
      const grid=document.querySelector('.runtime-settings'), switches=[...grid.querySelectorAll('[role="switch"]')];
      const [display,input]=['display','inputs'].map(name=>grid.querySelector('[name="'+name+'"]').closest('.dropdown').getBoundingClientRect());
      const camera=switches[1].getBoundingClientRect(), mode=switches[1].nextElementSibling;
      const [full,cameraField]=switches.map(s=>s.closest('.xrb-field-label').getBoundingClientRect());
      return {switches:switches.map(s=>document.getElementById(s.getAttribute('aria-labelledby')).textContent),
        shareDisplayColumn:full.top>=display.bottom && Math.abs(full.top-cameraField.top)<1 && Math.abs(full.left-display.left)<1 && Math.abs(cameraField.right-display.right)<1
          && Math.abs(full.width-cameraField.width)<1 && cameraField.right<input.left,
        trailing:mode?.getBoundingClientRect().left>camera.right && mode.textContent,
        chips:[...document.querySelectorAll('.display-options label')].map(l=>l.textContent.trim())};})()`);
    // Asked for: switches share a settings column two or three to it, as FPS's steppers do; Fullscreen and Camera halve Display's.
    const expected = { switches: ['Fullscreen', 'Camera'], shareDisplayColumn: true, trailing: 'Perspective', chips: ['Dev server'] };
    assert.deepEqual(await layout(), expected, 'Browser: Fullscreen and Camera share the column under Display, only Dev server on the Platform row');
    assert.equal(await evaluate(`!!document.querySelector('[data-run-adjust], .run-adjust-dialog, #component-settings .xrb-toggle-pill')`), false, 'no Run dialog and no pills');

    assert.equal(await evaluate(`document.querySelector('#act-dev').closest('label').getBoundingClientRect().right === document.querySelector('.settings-toolbar').getBoundingClientRect().right`), true, 'Dev server sits at the end of the Platform row');

    // Save a Browser preset through the shared presets menu.
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Browser wall';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Browser wall'))`);
    const stored = (await client.presets('launcher')).find(preset => preset.name === 'Browser wall')!;
    assert.deepEqual(stored.values, {}, 'a preset holds what was chosen on Run; the app\'s own Input stays the app\'s');
    for (let i = 0; i < 60 && await shown() !== stored.id; i++) await sleep(50);
    assert.equal(await shown(), stored.id, 'the saved preset is checked');

    // Editing a field makes the app Custom; choosing the preset puts its values back.
    await evaluate(`document.querySelector('#act-fullscreen').click(); document.querySelector('#act-flat').click()`);
    await until(`!document.querySelector('#act-flat').checked && document.querySelector('#act-flat + .xrb-switch-side')?.textContent==='Orthographic'`);
    assert.deepEqual(await evaluate(`(()=>{const grid=document.querySelector('.runtime-settings');
      const at=width=>{grid.style.width=width;
        const full=grid.querySelector('#act-fullscreen').getBoundingClientRect(), camera=grid.querySelector('#act-flat').getBoundingClientRect(), mode=grid.querySelector('.xrb-switch-side').getBoundingClientRect();
        return [camera.top>full.bottom,Math.abs(camera.left-full.left)<1,mode.left>camera.right && mode.right<=grid.getBoundingClientRect().right];};
      const result=[at('320px'),at('200px')];grid.style.width='';return result;})()`),
      [[false, false, true], [true, true, true]], 'narrow General keeps Fullscreen and Camera on one line while Orthographic fits, then stacks them, the mode inside the grid');
    await until(`document.querySelector('.run-presets [data-presets-button]').classList.contains('xrb-presets-custom')`);
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-id="${stored.id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${stored.id}"]').click()`);
    await until(`!document.querySelector('.run-presets [data-presets-button]').classList.contains('xrb-presets-custom') && !document.querySelector('#act-fullscreen').checked`);
    assert.deepEqual(await layout(), expected, 'applying the Browser preset restores the projection and mode together');
    assert.equal((await f.get()).manifest.display, 'sr-display', 'a Browser preset never replaces the Desktop display');

    // Browser presets are Browser's own list: Desktop does not offer them and Browser does not offer Desktop's.
    const options = () => evaluate(`(async()=>{const slot=document.querySelector('.component-settings-card .run-presets'),button=slot.querySelector('[data-presets-button]');button.click();for(let i=0;i<40&&slot.querySelector('.xrb-preset-menu').hidden;i++)await new Promise(r=>setTimeout(r,25));await new Promise(r=>setTimeout(r,100));const labels=[...slot.querySelectorAll('[data-preset-id]')].map(e=>e.textContent.trim());button.click();return labels;})()`);
    assert.deepEqual(await options(), ['Browser wall']);
    await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
    await until(`document.querySelector('[data-choice="host:"][aria-pressed="true"]') && document.querySelector('.component-settings-card .run-presets [data-presets-button]')?.getAttribute('aria-label').startsWith('Desktop Run presets')`);
    assert.deepEqual(await options(), [], 'Desktop lists no Browser preset');
    // Desktop uses the same switches; a 3D display keeps Fullscreen forced on with its reason.
    assert.deepEqual(await layout(), expected, 'Desktop: the same rule (its Sync render with tracking switch sits in Render)');
    assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector('#settings-run-fullscreen-label').closest('.xrb-field-label, div').parentElement.querySelector('[role="switch"]');return {checked:s.checked,disabled:s.disabled,id:s.id,tip:s.closest('[data-tooltip]').dataset.tooltip};})()`),
      { checked: true, disabled: true, id: '', tip: '3D displays always run fullscreen.' }, 'the saved 3D display forces Fullscreen');
  });
});
