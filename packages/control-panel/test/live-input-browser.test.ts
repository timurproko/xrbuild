import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

test('Input updates General and the separate App card immediately; a failed write restores both', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.packagers = { found: [{ dir: f.core, run: HEADSET_DECLARATION, packager: {
    name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds'); },
  } as any }], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await client.platform('launcher', 'headset');
  const both = ['hand', 'controller'];
  await client.choose('launcher', { general: { inputs: both, controllerModels: 'realistic' } });
  const yes = await client.addPreset('launcher', 'headset', 'Controllers enabled', { general: { inputs: both } });
  const no = await client.addPreset('launcher', 'headset', 'Hands only', { general: { inputs: ['hand'] } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const read = fetch;
      window.fetch = async (...args) => {
        const response = await read(...args);
        if (String(args[0]).endsWith('/api/plugins') && response.ok) {
          return Response.json({ ...await response.json(), standaloneTargets: ['webxr'] });
        }
        return response;
      };` });
    const until = async (expr: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); }
      assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.innerText`)}`);
    };
    const saved = (check: string) => until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(v=>${check})`);
    const open = (name: string) => evaluate(`document.querySelector('[name="${name}"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    const option = (label: string) => `[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='${label}').click()`;
    await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`${runSettingsRead('launcher')} && !!document.querySelector('[name="headsetInputs"]')`);
    await evaluate(`(() => {
      const request = fetch;
      window.__hold = true; window.__done = 0;
      window.fetch = async (...args) => {
        if (args[1]?.method !== 'PUT' || !String(args[0]).endsWith('/portable-run')) return request(...args);
        if (window.__hold) await new Promise(resolve => window.__release = resolve);
        if (window.__fail) {
          window.__fail = false; window.__done++;
          return Response.json({ error: 'input write refused' }, { status: 500 });
        }
        const response = await request(...args); window.__done++; return response;
      };
      const card = document.querySelector('.component-settings-card');
      if (!card.hasAttribute('data-collapsed')) card.querySelector('[data-collapse]').click();
      card.querySelector('[data-tab="general"]').click();
    })()`);
    const snapshot = `(() => {
      const input = document.querySelector('[name="headsetInputs"]');
      const app = document.querySelector('.component-settings-card + .app-settings-card');
      return { inputs: JSON.parse(input.value), models: document.querySelector('[name="headsetControllerModels"]')?.value ?? null,
        app: !!app?.getClientRects().length, controllers: !!document.querySelector('.settings-section-tabs [data-tab="controllers"]'),
        tabs: [...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab),
        active: document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab };
    })()`;
    const owner = `document.querySelector('[name="headsetInputs"]').closest('.dropdown')`;
    const anchored = `(() => {
      const owner = ${owner}.getBoundingClientRect(), list = document.querySelector('.dropdown-list')?.getBoundingClientRect();
      return !!list && Math.abs(list.left-owner.left)<2 && Math.abs(list.top-owner.bottom-4)<2;
    })()`;
    const expectInputs = (state: unknown, inputs: string[]) => {
      const controllers = inputs.includes('controller');
      assert.deepEqual(state, { inputs, models: controllers ? 'realistic' : null, app: true, controllers, tabs: ['general', ...inputs.includes('hand') ? ['hands'] : [], 'render', ...controllers ? ['controllers'] : []], active: 'general' });
    };
    const toggle = (label = 'Controllers') => evaluate(`(() => { ${option(label)}; return ${snapshot}; })()`);
    const toggleAndCheck = async (inputs: string[], label?: string) => {
      expectInputs(await toggle(label), inputs);
      await until(anchored);
    };
    const release = async () => {
      await until(`typeof window.__release === 'function'`);
      await evaluate(`window.__hold=false; window.__release(); window.__release=null`);
    };
    await open('headsetInputs');
    expectInputs(await evaluate(snapshot), both);
    await until(anchored);
    // XR2-739: the open menu follows layout on a frame, unlike the controls that change in the click's own turn.
    assert.equal(await evaluate(`(() => { ${owner}.style.translate = '0 12px'; return ${anchored}; })()`), false);
    await until(anchored);
    await evaluate(`${owner}.style.translate = ''`);
    await until(anchored);
    await toggleAndCheck(['hand']);
    assert.equal(await evaluate(`window.__done`), 0);
    await release(); await until(`window.__done===1`);
    await toggleAndCheck(both);
    await until(`window.__done===2`);
    await evaluate(`window.__fail=true; window.__hold=true`);
    await toggleAndCheck(['hand']);
    await release();
    await until(`document.body.textContent.includes('input write refused')`);
    await until(`${snapshot}.controllers`);
    expectInputs(await evaluate(snapshot), both);
    await until(anchored);
    assert.deepEqual((await client.view('launcher')).values.general.inputs, both);

    // Escape cancels the last toggle even after its background write completed.
    await toggle(); await until(`window.__done===4`);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape' });
    await until(`window.__done===5`);
    await until(`${snapshot}.controllers`);
    expectInputs(await evaluate(snapshot), both);
    assert.equal(await evaluate(`!!document.querySelector('.dropdown-list')`), false);

    // Two accepted edits may clear both inputs; no controller subgroup or extra tabs remain.
    await open('headsetInputs');
    await toggleAndCheck(['hand']);
    await toggleAndCheck([], 'Hands');
    await saved(`v.values.general.inputs.length===0`);
    await evaluate(`document.body.click()`);

    // Build uses the same Run preset menu, not a separate source of controller intent.
    const menu = `document.querySelector('.component-settings-card .run-presets-menu')`;
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    // Build has its own platform: it is Headset once chosen there, whatever Run is on.
    await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!${menu}?.querySelector('[data-presets-button]:not(:disabled)')`);
    for (const [id, controllers] of [[no, false], [yes, true]] as const) {
      await evaluate(`${menu}.querySelector('[data-presets-button]').click()`);
      const row = `${menu}.querySelector('.ds-preset-menu:not([hidden]) [data-preset-id="${id}"]')`;
      await until(`!!${row}?.getClientRects().length`);
      await evaluate(`${row}.click()`);
      const inputs = controllers ? both : ['hand'];
      await until(`!!${menu}.querySelector('[data-presets-button][aria-expanded="false"]:not(:disabled)')`);
      await saved(`v.choice.id==='${id}' && v.values.general.inputs.join()==='${inputs.join()}'`);
      await until(`${snapshot}.inputs.join()==='${inputs.join()}'`);
      expectInputs(await evaluate(snapshot), inputs);
      assert.equal(await evaluate(anchored), false);
    }
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    const platformSettled = `(async () => {
      const url = performance.getEntriesByType('resource').find(entry => entry.name.endsWith('/features/apps/detail.js')).name;
      await (await import(url)).platformFlow.settled('launcher');
    })()`;
    for (const [choice, platform] of [['host:', 'desktop'], ['webxr:', 'browser']]) {
      await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
      await saved(`v.platform==='${platform}'`);
      // A platform preview can show the Input field while the page is still settling its platform save.
      await evaluate(platformSettled);
      await until(`!!document.querySelector('[name="inputs"]') && !document.querySelector('.runtime-settings').textContent.includes('Refreshing') && ${menu}.querySelector('[data-presets-button]').getAttribute('aria-label').toLowerCase().startsWith('${platform}')`);
      await open('inputs');
      if (!await evaluate(`JSON.parse(document.querySelector('[name="inputs"]').value).includes('mouse')`)) {
        await evaluate(option('Mouse'));
        await saved(`v.values.general?.inputs?.includes('mouse')===true`);
      }
      const mouse = `document.querySelector('.settings-section-tabs [data-tab="mouse"]')`;
      await until(`!!${mouse}`);
      assert.equal(await evaluate(`(()=>{window.__hold=true; ${option('Mouse')}; return !!${mouse};})()`), false, `${choice}: immediately hides MOUSE before the write returns`);
      await release();
      await saved(`v.values.general?.inputs?.includes('mouse')===false`);
      await evaluate(`document.querySelector('#project-tools').focus();document.body.click()`);
    }
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await saved(`v.platform==='headset'`);
    await until(`!!document.querySelector('[name="headsetInputs"]')`);
    await open('headsetInputs');
    await toggle(); await evaluate(`document.body.click()`);
    await saved(`!v.values.general.inputs.includes('controller')`);
    await navigate(f.server.url, `!!document.querySelector('[name="headsetInputs"]')`);
    await until(`${snapshot}.inputs.join()==='hand'`);
    expectInputs(await evaluate(snapshot), ['hand']);
    assert.equal(await evaluate(anchored), false);
  });
});
