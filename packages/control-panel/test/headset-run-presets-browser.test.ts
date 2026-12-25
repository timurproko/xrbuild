import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { checkedRunPreset, runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false, standalone = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

test('Headset Run configures shared presets, Build starts with Runtime and headset transport never launches', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const saved = async () => (await client.view('launcher')).values;
  f.server.panel.packagers = { found: [packager('headset', 'Headset', true), packager('station', 'Station')].map(p => ({ dir: f.core, packager: p as any, ...(p.name === 'headset' ? { run: HEADSET_DECLARATION } : {}) })), problems: [] };
  f.server.panel.publishers = { found: [], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const legacy = { hands: false, controllers: true, handRay: true, controllerModels: 'simple' };
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', headset: legacy, scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  let preparations = 0;
  const panel = f.server.panel as any;
  const preparation = panel.preparationNeeded;
  panel.preparationNeeded = async () => { preparations++; throw new Error('Headset launch must not prepare anything'); };
  await client.platform('launcher', 'headset');
  await client.choose('launcher', { general: { inputs: ['controller'], handRay: true, controllerModels: 'simple' } });
  const refused = await client.act('launcher', 'preview', { mode: 'built', token: crypto.randomUUID() });
  assert.equal(refused.status, 409); assert.match(refused.json.error, /Run platform is Headset/); assert.equal(preparations, 0);
  panel.preparationNeeded = preparation;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n` + JSON.stringify(await evaluate(`({text:document.querySelector('#detail')?.textContent,errors:[...document.querySelectorAll('.field-error,.errors')].map(e=>e.textContent)})`)));
    };
    const assertMultiAnchored = async (selector: string) => {
      const field = `document.querySelector(${JSON.stringify(selector)})`;
      const { original, order, choices, padding } = await evaluate(`(() => {
        const input = ${field}, owner = input.closest('.dropdown');
        owner.querySelector('.dropdown-btn').click();
        return {
          original: input.value, order: owner.dataset.options.split('|'), padding: owner.closest('.settings-grid').style.paddingTop,
          choices: [...document.querySelectorAll('.dropdown-list [role="option"]')]
            .filter(option => !option.disabled && !option.textContent.includes('(not available)')).map(option => Number(option.dataset.i)),
        };
      })()`);
      assert.ok(choices.length, `${selector}: menu offers inputs to toggle`);
      const checked = new Set(JSON.parse(original));
      for (const index of choices) for (let repeat = 0; repeat < 2; repeat++) {
        const choice = order[index];
        if (checked.has(choice)) checked.delete(choice); else checked.add(choice);
        const expected = order.filter((value: string) => checked.has(value));
        const result = await evaluate(`new Promise(resolve => {
          const stale = ${field}.value, list = document.querySelector('.dropdown-list');
          list.querySelector('[data-i="${index}"]').click();
          const owner = ${field}.closest('.dropdown'), replacement = owner.cloneNode(true);
          replacement.querySelector('input').value = stale;
          replacement.querySelector('.dropdown-btn').setAttribute('aria-expanded', 'false');
          owner.replaceWith(replacement);
          replacement.closest('.settings-grid').style.paddingTop = '${repeat ? 0 : 18}px';

          // A redraw can land later in the same frame as the menu follower. Read the current field only after the menu claims it.
          const observer = new MutationObserver(() => {
            const input = ${field}, anchor = input?.closest('.dropdown');
            if (anchor?.querySelector('.dropdown-btn').getAttribute('aria-expanded') !== 'true') return;
            const a = anchor.getBoundingClientRect(), b = list.getBoundingClientRect();
            finish({
              value: JSON.parse(input.value),
              selected: [...list.querySelectorAll('[aria-selected="true"]')].map(option => Number(option.dataset.i)),
              anchored: Math.abs(b.left-a.left) < 2 && Math.abs(b.top-a.bottom-4) < 2,
              focused: list.contains(document.activeElement),
            });
          });
          const deadline = setTimeout(() => finish(null), 3000);
          function finish(result) { observer.disconnect(); clearTimeout(deadline); resolve(result); }
          observer.observe(document.querySelector('#detail'), { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded'] });
        })`);
        assert.ok(result, `${selector}: the open menu claims the replacement anchor`);
        assert.deepEqual(result.value, expected, `${selector}: pending multi-selection survives anchor replacement`);
        assert.deepEqual(result.selected.map((i: number) => order[i]), expected, `${selector}: the menu keeps those options selected`);
        assert.equal(result.anchored, true, `${selector}: menu stays under its current field, not page origin`);
        assert.equal(result.focused, true, `${selector}: keyboard focus stays in the menu`);
      }
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
      await evaluate(`${field}.closest('.settings-grid').style.paddingTop=${JSON.stringify(padding)}`);
      assert.equal(await evaluate(`${field}.value`), original);
    };
    // The minimal core has no runtime plugin metadata; declare Browser's capability in this browser fixture only.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const originalFetch=fetch;window.__manifestWrites=0;window.fetch=async(...args)=>{const write=args[1]?.method==='PUT'&&String(args[0]).endsWith('/portable-run');if(write)window.__manifestWrites++;let response;try{response=await originalFetch(...args);}finally{if(write)window.__manifestWrites--;}if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#component-settings [name="headsetInputs"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings .platform-options button')].map(e=>e.textContent.trim()).sort()`), ['Browser', 'Desktop', 'Headset']);
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="display"]')`), false);
    assert.deepEqual(await evaluate(`JSON.parse(document.querySelector('[name="headsetInputs"]').value)`), ['controller']);
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-input="handRay"]')`), false, 'Hand ray is hidden while Hands is off');
    assert.equal((await saved()).general.handRay, true, 'the hidden ray value is preserved');
    assert.equal(await evaluate(`document.querySelector('[name="headsetControllerModels"]').value`), 'simple');
    await evaluate(`document.querySelector('[name="headsetControllerModels"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>e.textContent.trim())`), ['Off', 'Realistic', 'Simple ray']);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
    assert.equal(await evaluate(`document.querySelector('[name="headsetControllerModels"]').value`), 'simple', 'opening the reordered list does not change the stored value');
    const layout = await evaluate(`(()=>{const input=document.querySelector('[name="headsetInputs"]').closest('.dropdown'),model=document.querySelector('[name="headsetControllerModels"]').closest('.dropdown'),a=input.getBoundingClientRect(),b=model.getBoundingClientRect();return {width:Math.abs(a.width-b.width),height:Math.abs(a.height-b.height),row:Math.abs(a.top-b.top),label:model.closest('label').textContent.trim(),rayInToolbar:!!document.querySelector('.settings-toolbar [data-headset-input="handRay"]'),details:!!input.dataset.details};})()`);
    assert.ok(layout.width < 1 && layout.height < 1 && layout.row < 1, 'Input and appearance use equal standard half-width fields');
    assert.match(layout.label, /^Controller models/); assert.equal(layout.rayInToolbar, false); assert.equal(layout.details, false);
    await evaluate(`document.querySelector('[name="headsetInputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    const list = await evaluate(`(()=>{const list=document.querySelector('.dropdown-list'),owner=document.querySelector('[name="headsetInputs"]').closest('.dropdown');return {labels:[...list.querySelectorAll('[role="option"]')].map(e=>e.textContent.trim()),details:list.querySelectorAll('.xrb-option-detail').length,width:Math.abs(list.getBoundingClientRect().width-owner.getBoundingClientRect().width)};})()`);
    assert.deepEqual(list.labels, ['Hands','Controllers']); assert.equal(list.details, 0); assert.ok(list.width < 1, 'Input menu matches its field width');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
    await assertMultiAnchored('#component-settings [name="headsetInputs"]');
    for (const mode of ['off', 'simple']) {
      await evaluate(`(()=>{const input=document.querySelector('[name="headsetControllerModels"]');input.value='${mode}';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.controllerModels==='${mode}')`);
    }
    assert.equal(await evaluate(`document.querySelector('#run-dock button').disabled`), true);
    assert.match(await evaluate(`document.querySelector('#run-dock button').dataset.tooltip || document.querySelector('#run-dock button').title`), /platform-tools|Quest/);
    const beforeClick = await saved();
    await evaluate(`document.querySelector('#run-dock button').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    assert.deepEqual(await saved(), beforeClick, 'the refused Play changes no headset setting');
    assert.deepEqual((await f.get()).manifest.headset, legacy, 'no Run choice changed the app itself');
    assert.equal(panel.jobs.list().some((job: any) => ['run', 'preview-run'].includes(job.kind)), false);
    const platformGeometry = () => evaluate(`(()=>{const e=document.querySelector('#settings .platform-options'),r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,segments:[...e.children].map(c=>c.getBoundingClientRect().width)};})()`);
    const runGeometry = await platformGeometry();
    assert.equal(runGeometry.segments.length, 3);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#settings .platform-options button')).paddingInlineStart`), '12px', 'platform controls retain the ordinary segmented padding');
    assert.equal(runGeometry.height, 36);
    assert.equal(await evaluate(`!!document.querySelector('.xrb-segmented-fixed,.xrb-segment-measure')`), false, 'no custom sizing or hidden measurement markup');
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true'`);
    assert.equal((await platformGeometry()).height, 36, 'Build retains the ordinary segmented height too');
    await until(`document.querySelector('.settings-section-tabs [role="tab"]')?.dataset.tab==='general'`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(e=>[e.dataset.tab, e.textContent.trim()])`),
      [['general', 'Display'], ['controllers', 'Controllers'], ['ai', 'AI']]);
    assert.equal(await evaluate(`!!document.querySelector('#act-embed')`), true);
    assert.equal(await evaluate(`!!document.querySelector('#settings [data-headset-input],#settings [name="headsetControllerModels"],#settings [name="headsetInputs"]')`), false, 'Build\'s own card has no loose headset controls');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="headsetInputs"]')`), true, 'Runtime shows them on Build too');
    await evaluate(`(()=>{const c=document.querySelector('.component-settings-card');if(!c.hasAttribute('data-collapsed'))c.querySelector('[data-collapse]').click();c.querySelector('[data-tab="general"]').click();})()`);
    const headerActions = () => evaluate(`(()=>{const c=document.querySelector('.component-settings-card'),h=c.querySelector('.settings-owner-heading').getBoundingClientRect();return [...c.querySelectorAll('button.xrb-icon-button:not([data-collapse])')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.top>=h.top&&r.bottom<=h.bottom;}).map(e=>e.closest('.run-presets')?'run':'other');})()`);
    assert.deepEqual(await headerActions(), ['run'], 'the header holds only the one Run presets icon');
    await evaluate(`document.querySelector('.component-settings-card [data-tab="controllers"]').click()`);
    await until(`document.querySelector('.component-settings-card [data-controller-group] .xrb-controller-map')?.getBoundingClientRect().width>0`);
    assert.deepEqual(await headerActions(), ['run'], 'Controllers share the one Run presets icon');
    assert.equal(await evaluate(`!!document.querySelector('.component-settings-card [data-controller-group] [data-presets-button]')`), false, 'Controllers have no preset menu of their own');
    await evaluate(`document.querySelector('.component-settings-card [data-tab="general"]').click()`);
    assert.ok(await evaluate(`document.querySelector('[name="headsetInputs"]').closest('.dropdown').getClientRects().length`), 'Runtime remains visible');
    assert.equal(await evaluate(checkedRunPreset()), 'custom');
    assert.equal(await evaluate(`!!document.querySelector('[name="runPreset"], .run-chips')`), false, 'no preset dropdown or value chips');
    const values = { general: { inputs: ['hand', 'controller'], handRay: true, controllerModels: 'off' } };
    const preset = await client.addPreset('launcher', 'headset', 'Headset proof', values);
    const menu = `document.querySelector('.component-settings-card .run-presets')`;
    await evaluate(`${menu}.querySelector('[data-presets-button]').click()`);
    await until(`!!${menu}.querySelector('[data-preset-id="${preset}"]')`);
    await evaluate(`${menu}.querySelector('[data-preset-id="${preset}"]').click()`);
    await until(`!${menu}.querySelector('[data-presets-button]').classList.contains('xrb-presets-custom') && JSON.parse(document.querySelector('[name="headsetInputs"]').value).length===2`);
    for (let i = 0; i < 100 && (await saved()).general.controllerModels !== 'off'; i++) await sleep(50);
    assert.deepEqual(await saved(), values, 'the preset\'s values are the app\'s now');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    // Run reads the record Build just changed, so it shows the new values once its own read of them lands.
    await until(`JSON.stringify(JSON.parse(document.querySelector('[name="headsetInputs"]')?.value ?? '[]')) === '["hand","controller"]'`);
    assert.deepEqual(await evaluate(`JSON.parse(document.querySelector('[name="headsetInputs"]').value)`), ['hand', 'controller']);
    assert.equal(await evaluate(`document.querySelector('[name="headsetControllerModels"]').value`), 'off');
    const rayPosition = () => evaluate(`(()=>{const grid=document.querySelector('#component-settings .runtime-settings'),field=grid.querySelector('[data-headset-input="handRay"]').closest('.xrb-field-label'),a=grid.getBoundingClientRect(),b=field.getBoundingClientRect();return {slot:[...grid.children].indexOf(field.parentElement),x:Math.round(b.x-a.x),y:Math.round(b.y-a.y)};})()`);
    const position = await rayPosition(); assert.equal(position.slot, 2); assert.ok(position.y > 0, 'switches follow the fixed dropdown row'); assert.equal(position.x, 0);
    // Asked for: switches share a settings column two or three to it, so a lone one keeps a column of its own.
    assert.equal(await evaluate(`(([ray,inputs])=>Math.abs(ray.width-inputs.width)<=1)(['[data-headset-input="handRay"]','[name="headsetInputs"]'].map(q=>document.querySelector('#component-settings '+q).closest('.xrb-field-label').getBoundingClientRect()))`), true, 'Hand ray keeps a column as wide as Inputs');
    const narrow = await evaluate(`(()=>{const grid=document.querySelector('#component-settings .runtime-settings');grid.style.width='320px';const r=grid.getBoundingClientRect(),fields=[...grid.children].map(e=>e.getBoundingClientRect());const result={wrap:fields[1].top>fields[0].top,inside:fields.every(b=>b.right<=r.right+1)};grid.style.width='';return result;})()`);
    assert.deepEqual(narrow, { wrap: true, inside: true }, 'the shared field row wraps only when narrow without overflowing');
    assert.equal(await evaluate(`document.querySelector('[data-headset-input="handRay"]').getAttribute('role')`), 'switch');
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-input="handRay"]').closest('.settings-debug-switch .xrb-switch')`), true, 'the Debug Overlay switch component is reused');
    assert.equal(await evaluate(`!!document.querySelector('.settings-toolbar [data-headset-input="handRay"]')`), false, 'Platform has no extra headset options');
    for (const checked of [false, true]) {
      await evaluate(`document.querySelector('#component-settings [data-headset-input="handRay"]').click()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>(p.values.general?.handRay===true)===${checked})`);
    }
    const setInputs = async (inputs: string[]) => {
      await evaluate(`(()=>{const input=document.querySelector('[name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(inputs))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.inputs.join()==='${inputs.join()}')`);
    };
    for (const inputs of [['hand'], ['controller'], [], ['hand','controller']]) {
      await setInputs(inputs);
      assert.equal(await evaluate(`!!document.querySelector('[name="headsetControllerModels"]')`), inputs.includes('controller'));
      assert.equal(await evaluate(`!!document.querySelector('#component-settings [data-headset-input="handRay"]')`), inputs.includes('hand'));
      if (inputs.includes('hand')) { const ray = await rayPosition(); assert.equal(ray.slot, inputs.includes('controller') ? 2 : 1); assert.ok(ray.y > 0, 'switches remain below dropdowns'); assert.equal(ray.x, 0, 'switches stay left-aligned'); }
      assert.equal(await evaluate(`document.querySelector('#component-settings .runtime-settings').children.length`), 1 + Number(inputs.includes('hand')) + Number(inputs.includes('controller')));
      assert.equal(await evaluate(`!!document.querySelector('[data-settings-key="controllers"] [data-controller-group]')`), inputs.includes('controller'), 'The Controllers section follows Controllers');
      assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs [data-tab="left"], .settings-section-tabs [data-tab="right"]')`), false, 'no controller tabs');
      assert.deepEqual((await saved()).general, { inputs, handRay: true, controllerModels: 'off' }, 'hidden preferences remain saved');
      if (inputs.length === 1 && inputs[0] === 'hand') {
        assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="headsetControllerModels"]')`), false);
        // The anchoring check toggles every Input option: let its queued saves finish so the held write is this change's.
        await assertMultiAnchored('#component-settings [name="headsetInputs"]');
        for (let quiet = 0, i = 0; quiet < 8 && i < 200; i++) { quiet = await evaluate(`window.__manifestWrites===0`) ? quiet + 1 : 0; await sleep(50); }
        await until(`window.__manifestWrites===0`);
        await evaluate(`window.__heldFetch=window.fetch;window.__holdWrite=true;window.fetch=async(...args)=>{if(window.__holdWrite&&args[1]?.method==='PUT'&&String(args[0]).endsWith('/portable-run'))await new Promise(resolve=>window.__releaseWrite=resolve);return window.__heldFetch(...args);};`);
        try {
          assert.equal(await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value='["hand","controller"]';input.dispatchEvent(new Event('change',{bubbles:true}));return !!document.querySelector('#component-settings [name="headsetControllerModels"]');})()`), true, 'Controller models appears synchronously, before the write finishes');
          await until(`typeof window.__releaseWrite==='function'`);
          assert.deepEqual((await saved()).general.inputs, ['hand'], 'the server write is still deliberately held');
          await evaluate(`window.__holdWrite=false;window.__releaseWrite()`);
          await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.inputs.includes('controller'))`);
          await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value='["hand"]';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>!p.values.general.inputs.includes('controller'))`);
        } finally { await evaluate(`window.__holdWrite=false;window.__releaseWrite?.();window.fetch=window.__heldFetch`); }
      }
    }
    await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
    await until(`document.querySelector('[data-choice="host:"][aria-pressed="true"]') && !document.querySelector('#run-dock button').disabled`);
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="display"]')`), true);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.platform==='desktop')`);
    await assertMultiAnchored('#component-settings [name="inputs"]');
    assert.equal(await evaluate(`!!document.querySelector('#act-dev')`), true, 'Dev server remains on Run when the app declares it');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings #act-dev')`), false, 'Dev server stays on the top row, never in Settings');
    await evaluate(`document.querySelector('[data-choice="webxr:"]').click()`);
    await until(`document.querySelector('[data-choice="webxr:"][aria-pressed="true"]') && !document.querySelector('#run-dock button').disabled`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.platform==='browser')`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`document.querySelector('[name="headsetInputs"]') && document.querySelector('#run-dock button').disabled`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.platform==='headset')`);
    assert.deepEqual(await saved(), values, 'platform switches do not lose headset settings');
    assert.deepEqual((await f.get()).manifest.headset, legacy);
  });
});
