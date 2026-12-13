import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { admitRunDeclaration } from '../src/run-declarations.ts';

const waitFor = (evaluate: (expression: string) => Promise<any>) => async (expression: string) => {
  for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression + '\n' + JSON.stringify(await evaluate(`({detail:document.querySelector('#detail')?.textContent,prefs:{...localStorage},puts:window.__puts})`)));
};
const packager = (name: string) => ({ name, label: name === 'headset' ? 'Headset' : 'Visor', target: 'webxr' as const, standalone: false, needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No build in fixture'); } });

// Real page/menu/transport wiring, not another behavioral matrix: exhaustive operation traces are pure/adapter tests.
test('Desktop preset menu selects, deletes to Custom and resets through the declared lifecycle', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, display: 'desktop', inputs: ['mouse'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  const store = (await f.request('GET', '/api/run/presets')).json;
  const saved = await f.request('POST', '/api/run/presets', { name: 'Desk', values: { display: 'desktop', monitor: 0, inputs: ['mouse'], fullscreen: false, flat: false }, revision: store.revision });
  assert.equal(saved.status, 200);
  const id = saved.json.id;
  assert.ok(id);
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
    await until(`document.querySelector('#act-fullscreen').checked`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent).slice(1)`), ['Mouse', 'Fullscreen', '3D']);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-id="${id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='${id}' && !document.querySelector('#act-fullscreen').checked`);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent).slice(1)`), ['Mouse', '3D'], 'applying the preset removes false switch chips');

    await openMenu();
    await until(`document.querySelector('.run-presets [data-preset-id="${id}"]')?.getAttribute('aria-checked')==='true'`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:500,clientY:200}))`);
    await until(`!!document.querySelector('.run-presets [data-preset-action="delete"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-action="delete"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom'`);
    assert.deepEqual((await f.request('GET', '/api/run/presets')).json.presets, []);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse'], 'delete keeps current values');

    await evaluate(`document.querySelector('#act-fullscreen').click();document.querySelector('#act-flat').click()`);
    await until(`document.querySelector('#act-fullscreen').checked && document.querySelector('#act-flat').checked`);
    await openMenu();
    await until(`!!document.querySelector('.run-presets [data-preset-reset]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-reset]').click()`);
    await until(`!document.querySelector('#act-fullscreen').checked && !document.querySelector('#act-flat').checked && JSON.parse(document.querySelector('#settings [name="inputs"]').value).join(',')==='mouse,keyboard'`);
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), 'custom');
    await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard']);
  });
});

test('queued platform presses keep rollback ownership and the page lists only the confirmed owner presets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset'), run: HEADSET_DECLARATION }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  for (const [name, values] of [['Desk', { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }], ['Web', { platform: 'browser', display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }], ['VR', { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }]] as const) {
    const store = (await f.request('GET', '/api/run/presets')).json;
    assert.equal((await f.request('POST', '/api/run/presets', { name, values, revision: store.revision })).status, 200);
  }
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
    await evaluate(`(()=>{const real=fetch;window.__puts=0;window.__writePlatforms=[];window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest')){window.__writePlatforms.push(JSON.parse(args[1].body).manifest.platform??'');const n=++window.__puts;if(n===1)await new Promise(r=>window.__release=r);else return Response.json({error:'Fixture refusal'},{status:500});}return real(...args);};document.querySelector('[data-choice="webxr:"]').click();})()`);
    await until(`typeof window.__release==='function'`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click();document.querySelector('[data-surface="build"]').click()`);
    await evaluate(`window.__release()`);
    await until(`window.__puts>=2 && document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true'`);
    await until(`localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('panel.platformSlot.'))) === 'alt'`);
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`${pressed('webxr:')} && !!document.querySelector('.run-settings-group [name="runPreset"]')`);
    assert.deepEqual(await names(), ['Web']);
    const saved = await f.get();
    assert.equal(saved.manifest.target, 'webxr'); assert.equal(saved.manifest.platform ?? '', '');
    assert.equal(await evaluate(`window.__writePlatforms.slice(2).includes('headset')`), false, 'returning to Run does not resave the failed queued Headset press');
  });
});

test('page applies and resets a plugin preset under its served owner and renders supplied surface facts and labels', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  const admitted = admitRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [{ id: 'flat', label: 'Projection check', control: 'switch', default: false, visibleWhen: { equals: [{ fact: 'surface' }, 'build'] } }], tabs: [] }, { pluginKey: 'workspace:packager', platform: 'visor', where: 'fixture' });
  assert.ok(admitted.declaration, admitted.problem ?? 'refused');
  f.server.panel.packagers = { found: [{ dir: f.core, plugin: { key: 'workspace:packager' }, packager: packager('visor'), run: admitted.declaration }], problems: [] } as any;
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'visor' }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  const store = (await f.request('GET', '/api/run/presets')).json;
  const saved = await f.request('POST', '/api/run/presets', { name: 'Owner preset', values: { runPlatform: 'workspace:packager/visor', parameters: { flat: true } }, revision: store.revision });
  assert.equal(saved.status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = waitFor(evaluate);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('.run-presets [data-presets-button]:not(:disabled)')`);
    assert.equal(await evaluate(`!!document.querySelector('#act-visor-flat')`), false, 'Build-only condition sees the Run surface');
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-id="${saved.json.id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${saved.json.id}"]').click()`);
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='${saved.json.id}' && !!document.querySelector('.run-presets [data-presets-button]:not(:disabled)')`);
    assert.deepEqual((await f.get()).manifest.plugins?.visor?.run, { flat: true });
    assert.equal((await f.get()).manifest.plugins?.undefined, undefined);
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
    await until(`document.querySelector('.run-settings-group [name="runPreset"]').value==='custom' && !!document.querySelector('.run-adjust-presets [data-presets-button]:not(:disabled)')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), [], 'a false switch emits no chip');
    await evaluate(`document.querySelector('.run-adjust-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-adjust-presets [data-preset-reset]')`);
    await evaluate(`document.querySelector('.run-adjust-presets [data-preset-reset]').click()`);
    await until(`!!document.querySelector('.run-adjust-presets [data-presets-button]:not(:disabled)') && !document.querySelector('#dialog-act-visor-flat').checked`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.plugins?.visor?.run?.flat===false)`);
    assert.deepEqual((await f.get()).manifest.plugins?.visor?.run, { flat: false }, 'Reset applies explicit declared defaults');
    assert.equal(await evaluate(`document.querySelector('.run-settings-group [name="runPreset"]').value`), 'custom');
  });
});
