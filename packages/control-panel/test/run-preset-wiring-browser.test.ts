import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { admitRunDeclaration } from '../src/run-declarations.ts';

const waitFor = (evaluate: (expression: string) => Promise<any>) => async (expression: string) => {
  for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression + '\n' + JSON.stringify(await evaluate(`({detail:document.querySelector('#detail')?.textContent,prefs:{...localStorage},puts:window.__puts})`)));
};
const packager = (name: string) => ({ name, label: name === 'headset' ? 'Headset' : 'Visor', target: 'webxr' as const, standalone: false, needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No build in fixture'); } });

// Real page/menu/transport wiring, not another behavioral matrix: exhaustive operation traces are pure/adapter tests.
test('Desktop preset menu selects, deletes to Custom and resets through the declared lifecycle', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, display: 'desktop', inputs: ['mouse'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  const saved = (await f.get()).manifest;
  const id = await client.addPreset('launcher', 'desktop', 'Desk', { general: { inputs: ['mouse'], fullscreen: false, perspective: true } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${JSON.stringify(await evaluate(`({text:document.querySelector('#detail')?.textContent,menu:[...document.querySelectorAll('.run-presets [data-preset-id]')].map(e=>({id:e.dataset.presetId,checked:e.getAttribute('aria-checked')})),prefs:{...localStorage}})`))}`);
    };
    const openMenu = async () => {
      await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
      await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
      await until(`document.querySelector('.run-presets [data-presets-button]').getAttribute('aria-expanded')==='true'`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('.run-presets [data-presets-button]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('button.proj[data-id="launcher"]').getAttribute('aria-current')==='true' && !!document.querySelector('#act-fullscreen') && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await until(`document.querySelector('#act-fullscreen').checked && document.querySelector('.run-chips').textContent.includes('Fullscreen')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent).slice(1)`), ['Mouse', 'Fullscreen', '3D']);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-id="${id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='${id}' && !document.querySelector('#act-fullscreen').checked`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.choice.id==='${id}')`);
    assert.deepEqual((await client.view('launcher')).values, { general: { inputs: ['mouse'], fullscreen: false, perspective: true } });
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent).slice(1)`), ['Mouse', '3D'], 'applying the preset removes false switch chips');

    await openMenu();
    await until(`document.querySelector('.run-presets [data-preset-id="${id}"]')?.getAttribute('aria-checked')==='true'`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:500,clientY:200}))`);
    await until(`!!document.querySelector('.run-presets [data-preset-action="delete"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-action="delete"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>!s.presets.length)`);
    assert.deepEqual(await client.presets('launcher'), []);
    assert.deepEqual((await client.view('launcher')).values.general.inputs, ['mouse'], 'delete keeps current values');

    await evaluate(`document.querySelector('#act-fullscreen').click();document.querySelector('#act-flat').click()`);
    await until(`document.querySelector('#act-fullscreen').checked && !document.querySelector('#act-flat').checked`);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-reset]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-reset]').click()`);
    await until(`!document.querySelector('#act-fullscreen').checked && document.querySelector('#act-flat').checked && JSON.parse(document.querySelector('#settings [name="inputs"]').value).join(',')==='mouse'`);
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), 'custom');
    await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>!s.values.general)`);
    assert.deepEqual((await client.view('launcher')).values, {}, 'Reset puts the app\'s own values back');
    assert.deepEqual((await f.get()).manifest, saved, 'none of it changed the app itself');
  });
});

test('queued platform presses keep rollback ownership and the page lists only the confirmed owner presets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset'), run: HEADSET_DECLARATION }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  for (const [platform, name] of [['desktop', 'Desk'], ['browser', 'Web'], ['headset', 'VR']]) await client.addPreset('launcher', platform, name, { general: { inputs: [] } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch=fetch;window.fetch=async(...args)=>{const response=await realFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return Response.json({...data,standaloneTargets:['webxr']});}return response;};` });
    const until = waitFor(evaluate), pressed = (choice: string) => `document.querySelector('[data-choice="${choice}"]')?.getAttribute('aria-pressed')==='true'`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[data-choice="webxr:headset"]') && !!document.querySelector('[data-choice="webxr:"]') && !!document.querySelector('#act-fullscreen')`);
    const names = async () => {
      await until(`!!document.querySelector('.run-presets [data-presets-button]:not(:disabled)')`);
      await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
      await until(`!!document.querySelector('.run-presets [data-preset-id]')`);
      const labels = await evaluate(`[...document.querySelectorAll('.run-presets [data-preset-id]')].map(e=>e.textContent.trim())`);
      await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
      return labels;
    };
    assert.deepEqual(await names(), ['Desk']);
    // First press succeeds; the newer queued press fails after a surface switch. Its rollback target is Browser.
    await evaluate(`(()=>{const real=fetch;window.__puts=0;window.__platforms=[];window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/active-run-slot')){window.__platforms.push(JSON.parse(args[1].body).platform);const n=++window.__puts;if(n===1)await new Promise(r=>window.__release=r);else return Response.json({error:'Fixture refusal'},{status:500});}return real(...args);};document.querySelector('[data-choice="webxr:"]').click();})()`);
    await until(`typeof window.__release==='function'`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click();document.querySelector('[data-surface="build"]').click()`);
    await evaluate(`window.__release()`);
    await until(`window.__puts>=2 && document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true'`);
    for (let i = 0; i < 100 && (await client.view('launcher')).platform !== 'browser'; i++) await sleep(50);
    assert.equal((await client.view('launcher')).platform, 'browser');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`${pressed('webxr:')} && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    assert.deepEqual(await names(), ['Web']);
    assert.deepEqual(await evaluate('window.__platforms'), ['browser', 'headset'], 'returning to Run does not save the failed Headset press again');
    assert.equal((await f.get()).manifest.target ?? 'host', 'host', 'a Run platform is not what the app is built for');
  });
});

test('a plugin platform\'s own fields stay in the app\'s manifest, without Run presets, and render supplied surface facts and labels', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const admitted = admitRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [{ id: 'flat', label: 'Projection check', control: 'switch', default: false, visibleWhen: { equals: [{ fact: 'surface' }, 'build'] } }], tabs: [] }, { pluginKey: 'workspace:packager', platform: 'visor', where: 'fixture' });
  assert.ok(admitted.declaration, admitted.problem ?? 'refused');
  f.server.panel.packagers = { found: [{ dir: f.core, plugin: { key: 'workspace:packager' }, packager: packager('visor'), run: admitted.declaration }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'visor', plugins: { ...p.manifest.plugins, visor: { run: { flat: true } } } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await client.addPreset('launcher', 'browser', 'Web', { general: { inputs: [] } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = waitFor(evaluate);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]')?.closest('.dropdown').querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true' && !!document.querySelector('[data-choice="webxr:visor"],.run-settings-group')`);
    assert.equal(await evaluate(`!!document.querySelector('#act-visor-flat')`), false, 'Build-only condition sees the Run surface');
    assert.equal(await evaluate(`!!document.querySelector('.run-presets [data-presets-button]')`), false, 'Browser\'s presets are not offered for it');
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), 'custom');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), [], 'a Build-only parameter is not a Run chip');
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true' && !!document.querySelector('.component-settings-card [data-run-adjust]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), ['Projection check'], 'the actual page renders the declared model chip label with Build facts');
    // Build edits these values in its Run dialog, not as inline Run-tab fields.
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!document.querySelector('#dialog-act-visor-flat')`);
    assert.equal(await evaluate(`document.querySelector('#dialog-act-visor-flat').checked`), true);
    assert.equal(await evaluate(`document.querySelector('#dialog-settings-visor-flat-label').textContent`), 'Projection check', 'model label survives rendering');
    await evaluate(`document.querySelector('#dialog-act-visor-flat').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    await until(`document.querySelectorAll('.run-chips > .state:not([aria-label])').length===0`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), [], 'a false switch emits no chip');
    assert.equal(await evaluate(`!!document.querySelector('.run-adjust-presets [data-presets-button]')`), false);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.plugins?.visor?.run?.flat===false)`);
    assert.deepEqual((await f.get()).manifest.plugins?.visor?.run, { flat: false }, 'the field is a value of the app itself');
    assert.deepEqual((await client.view('launcher')).values, {}, 'and no Run setting of another platform');
  });
});
