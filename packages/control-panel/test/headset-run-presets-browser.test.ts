import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { headsetRunValues } from '../ui/headset-inputs.js';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false, standalone = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

test('Headset Run configures shared presets, Build starts with RUN and headset transport never launches', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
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
  const refused = await f.request('POST', '/api/projects/launcher/preview', { mode: 'built', token: crypto.randomUUID(), flat: false });
  assert.equal(refused.status, 409); assert.match(refused.json.error, /not supported yet/); assert.equal(preparations, 0);
  panel.preparationNeeded = preparation;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n` + JSON.stringify(await evaluate(`({text:document.querySelector('#detail')?.textContent,errors:[...document.querySelectorAll('.field-error,.errors')].map(e=>e.textContent)})`)));
    };
    const assertMultiAnchored = async (selector: string) => {
      const original = await evaluate(`document.querySelector(${JSON.stringify(selector)}).value`);
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).closest('.dropdown').querySelector('.dropdown-btn').click()`);
      const count = await evaluate(`document.querySelectorAll('.dropdown-list [role="option"]').length`);
      const padding = await evaluate(`document.querySelector(${JSON.stringify(selector)}).closest('.settings-grid').style.paddingTop`);
      for (let index = 0; index < count; index++) for (let repeat = 0; repeat < 2; repeat++) {
        await evaluate(`document.querySelectorAll('.dropdown-list [role="option"]')[${index}].click()`);
        const draft = await evaluate(`document.querySelector(${JSON.stringify(selector)}).value`);
        // Force the background-rerender failure: stale server value in a replacement anchor, then a layout shift.
        await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)}),owner=input.closest('.dropdown'),copy=owner.cloneNode(true);copy.querySelector('input').value=${JSON.stringify(original)};owner.replaceWith(copy);copy.closest('.settings-grid').style.paddingTop='${repeat ? 0 : 18}px';})()`);
        await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
        const result = await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)}),a=input.closest('.dropdown').getBoundingClientRect(),list=document.querySelector('.dropdown-list'),b=list?.getBoundingClientRect();return {value:input.value,anchored:!!b&&Math.abs(b.left-a.left)<2&&Math.abs(b.top-a.bottom-4)<2,focused:!!list?.contains(document.activeElement)};})()`);
        assert.equal(result.value, draft, `${selector}: pending multi-selection survives anchor replacement`);
        assert.equal(result.anchored, true, `${selector}: menu stays under its current field, not page origin`);
        assert.equal(result.focused, true, `${selector}: keyboard focus stays in the menu`);
      }
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).closest('.settings-grid').style.paddingTop=${JSON.stringify(padding)}`);
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).value`), original);
    };
    // The minimal core has no runtime plugin metadata; declare Browser's capability in this browser fixture only.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const originalFetch=fetch;window.__manifestWrites=0;window.fetch=async(...args)=>{const write=args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest');if(write)window.__manifestWrites++;let response;try{response=await originalFetch(...args);}finally{if(write)window.__manifestWrites--;}if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};` });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#settings [name="headsetInputs"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings .platform-options button')].map(e=>e.textContent.trim()).sort()`), ['Browser', 'Desktop', 'Headset']);
    assert.equal(await evaluate(`!!document.querySelector('#settings [name="display"]')`), false);
    assert.deepEqual(await evaluate(`JSON.parse(document.querySelector('[name="headsetInputs"]').value)`), ['controller']);
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-input="handRay"]')`), false, 'Hand ray is hidden while Hands is off');
    assert.equal((await f.get()).manifest.headset.handRay, true, 'the hidden ray value is preserved');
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
    await assertMultiAnchored('#settings [name="headsetInputs"]');
    for (const mode of ['off', 'simple']) {
      await evaluate(`(()=>{const input=document.querySelector('[name="headsetControllerModels"]');input.value='${mode}';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.headset.controllerModels==='${mode}')`);
    }
    assert.equal(await evaluate(`document.querySelector('#run-dock button').disabled`), true);
    assert.match(await evaluate(`document.querySelector('#run-dock button').dataset.tooltip || document.querySelector('#run-dock button').title`), /not supported yet/);
    const beforeClick = (await f.get()).manifest.headset;
    await evaluate(`document.querySelector('#run-dock button').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    assert.deepEqual((await f.get()).manifest.headset, beforeClick, 'the refused Play changes no headset setting');
    assert.deepEqual(headsetRunValues((await f.get()).manifest).headset, headsetRunValues({ headset: legacy }).headset, 'the edits above leave the legacy choices in effect');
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
    await until(`document.querySelector('.settings-section-tabs [role="tab"]')?.dataset.tab==='run'`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(e=>[e.dataset.tab, e.textContent.trim()])`),
      [['run', 'Run'], ['left', 'Left'], ['right', 'Right'], ['library:bundled:ui-kit', 'UI Kit']]);
    assert.equal(await evaluate(`!!document.querySelector('#act-embed')`), true);
    assert.equal(await evaluate(`!!document.querySelector('#settings [data-headset-input],#settings [name="headsetControllerModels"],#settings [name="headsetInputs"]')`), false, 'Build has no loose headset controls');
    await evaluate(`(()=>{const c=document.querySelector('.component-settings-card');if(!c.hasAttribute('data-collapsed'))c.querySelector('[data-collapse]').click();c.querySelector('[data-tab="run"]').click();})()`);
    const headerActions = () => evaluate(`(()=>{const c=document.querySelector('.component-settings-card'),h=c.querySelector('.settings-owner-heading').getBoundingClientRect();return [...c.querySelectorAll('button.xrb-icon-button:not([data-collapse])')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.top>=h.top&&r.bottom<=h.bottom;}).map(e=>e.hasAttribute('data-run-adjust')?'run':e.hasAttribute('data-presets-button')?'controllers':'other');})()`);
    assert.deepEqual(await headerActions(), ['run'], 'RUN shows one clean adjustment gear, not overlapping controller presets');
    for (const hand of ['left', 'right']) {
      await evaluate(`document.querySelector('.component-settings-card [data-tab="${hand}"]').click()`);
      await until(`document.querySelector('.settings-owner-heading [data-controller-presets] [data-presets-button]')?.getBoundingClientRect().width>0`);
      assert.deepEqual(await headerActions(), ['controllers'], `${hand} shows only its controller preset icon`);
    }
    await evaluate(`document.querySelector('.component-settings-card [data-tab="run"]').click()`);
    assert.equal(await evaluate(`document.querySelector('[name="runPreset"]').value`), 'custom');
    assert.match(await evaluate(`document.querySelector('.run-chips').textContent`), /Controllers.*Simple ray/);
    assert.equal(await evaluate(`document.querySelector('.run-chips').textContent.includes('Hand ray')`), false, 'no inactive ray summary');
    const store = (await f.request('GET', '/api/run/presets')).json;
    const values = headsetRunValues({ headset: { hands: true, controllers: true, handRay: true, controllerModels: 'off' } });
    const preset = (await f.request('POST', '/api/run/presets', { name: 'Headset proof', values, revision: store.revision })).json;
    await until(`document.querySelector('[name="runPreset"]')?.closest('.dropdown').dataset.options.includes('${preset.id}')`);
    await evaluate(`(()=>{const input=document.querySelector('[name="runPreset"]');input.value='${preset.id}';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('[name="runPreset"]').value==='${preset.id}' && document.querySelector('.run-chips').textContent.includes('Hands, Controllers')`);
    for (let i = 0; i < 100 && (await f.get()).manifest.headset.controllerModels !== 'off'; i++) await sleep(50);
    assert.deepEqual((await f.get()).manifest.headset, values.headset);
    const resolved = await panel.packageRunInputs((await f.get()).manifest, { runPreset: preset.id });
    assert.deepEqual(resolved.m.headset, values.headset, 'the selected preset reaches actual package input resolution');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`!!document.querySelector('[name="headsetInputs"]')`);
    assert.deepEqual(await evaluate(`JSON.parse(document.querySelector('[name="headsetInputs"]').value)`), ['hand', 'controller']);
    assert.equal(await evaluate(`document.querySelector('[name="headsetControllerModels"]').value`), 'off');
    const rayPosition = () => evaluate(`(()=>{const grid=document.querySelector('#settings .runtime-settings'),field=grid.querySelector('[data-headset-input="handRay"]').closest('.xrb-field-label'),a=grid.getBoundingClientRect(),b=field.getBoundingClientRect();return {slot:[...grid.children].indexOf(field.parentElement),x:Math.round(b.x-a.x),y:Math.round(b.y-a.y)};})()`);
    const position = await rayPosition(); assert.equal(position.slot, 2); assert.ok(position.y > 0, 'switches follow the fixed dropdown row'); assert.equal(position.x, 0);
    assert.equal(await evaluate(`document.querySelector('#settings [data-headset-input="handRay"]').closest('.xrb-field-label').getBoundingClientRect().width < 120`), true, 'switch keeps its natural width');
    const narrow = await evaluate(`(()=>{const grid=document.querySelector('#settings .runtime-settings');grid.style.width='320px';const r=grid.getBoundingClientRect(),fields=[...grid.children].map(e=>e.getBoundingClientRect());const result={wrap:fields[1].top>fields[0].top,inside:fields.every(b=>b.right<=r.right+1)};grid.style.width='';return result;})()`);
    assert.deepEqual(narrow, { wrap: true, inside: true }, 'the shared field row wraps only when narrow without overflowing');
    assert.equal(await evaluate(`document.querySelector('[data-headset-input="handRay"]').getAttribute('role')`), 'switch');
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-input="handRay"]').closest('.settings-debug-switch .xrb-switch')`), true, 'the Debug Overlay switch component is reused');
    assert.equal(await evaluate(`!!document.querySelector('.settings-toolbar [data-headset-input="handRay"]')`), false, 'Platform has no extra headset options');
    for (const checked of [false, true]) {
      await evaluate(`document.querySelector('#settings [data-headset-input="handRay"]').click()`);
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>(p.manifest.headset?.handRay===true)===${checked})`);
    }
    const setInputs = async (inputs: string[]) => {
      await evaluate(`(()=>{const input=document.querySelector('[name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(inputs))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>(p.manifest.headset?.hands!==false)===${inputs.includes('hand')}&&(p.manifest.headset?.controllers!==false)===${inputs.includes('controller')})`);
    };
    for (const inputs of [['hand'], ['controller'], [], ['hand','controller']]) {
      await setInputs(inputs);
      assert.equal(await evaluate(`!!document.querySelector('[name="headsetControllerModels"]')`), inputs.includes('controller'));
      assert.equal(await evaluate(`!!document.querySelector('#settings [data-headset-input="handRay"]')`), inputs.includes('hand'));
      if (inputs.includes('hand')) { const ray = await rayPosition(); assert.equal(ray.slot, inputs.includes('controller') ? 2 : 1); assert.ok(ray.y > 0, 'switches remain below dropdowns'); assert.equal(ray.x, 0, 'switches stay left-aligned'); }
      assert.equal(await evaluate(`document.querySelector('#settings .runtime-settings').children.length`), 1 + Number(inputs.includes('hand')) + Number(inputs.includes('controller')));
      assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs [data-tab="left"]')`), inputs.includes('controller'), 'mapping tabs follow Controllers');
      const chips = await evaluate(`[...document.querySelectorAll('.run-chips > .state')].map(e=>e.textContent.trim()).filter(s=>s&&s!=='…')`);
      assert.deepEqual(chips, [...(inputs.length?[inputs.map(s=>s==='hand'?'Hands':'Controllers').join(', ')]:[]), ...(inputs.includes('hand')?['Hand ray']:[]), ...(inputs.includes('controller')?['Off']:[])]);
      const saved = (await f.get()).manifest.headset;
      assert.equal(saved.handRay, true); assert.equal(saved.controllerModels, 'off', 'hidden preferences remain saved');
      if (inputs.length === 1 && inputs[0] === 'hand') {
        await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
        assert.equal(await evaluate(`!!document.querySelector('.run-adjust-dialog [name="headsetDialogControllerModels"]')`), false);
        assert.equal(await evaluate(`document.querySelector('.run-adjust-dialog [data-headset-input="handRay"]').getAttribute('role')`), 'switch');
        await assertMultiAnchored('.run-adjust-dialog [name="headsetDialogInputs"]');
        assert.equal(await evaluate(`(()=>{const grid=document.querySelector('.run-adjust-grid'),input=grid.querySelector('[name="headsetDialogInputs"]').closest('.dropdown').getBoundingClientRect(),ray=grid.querySelector('[data-headset-input="handRay"]').closest('.xrb-field-label').getBoundingClientRect();return ray.top>input.bottom&&Math.abs(ray.left-input.left)<1;})()`), true, 'modal uses the same following left-packed switches line');
        // The anchoring check above toggles every Input option: let its queued saves finish so the held write is this change's.
        for (let quiet = 0, i = 0; quiet < 8 && i < 200; i++) { quiet = await evaluate(`window.__manifestWrites===0`) ? quiet + 1 : 0; await sleep(50); }
        await until(`window.__manifestWrites===0`);
        await evaluate(`window.__modalFetch=window.fetch;window.__holdModalWrite=true;window.fetch=async(...args)=>{if(window.__holdModalWrite&&args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest'))await new Promise(resolve=>window.__releaseModalWrite=resolve);return window.__modalFetch(...args);};`);
        try {
          assert.equal(await evaluate(`(()=>{const input=document.querySelector('.run-adjust-dialog [name="headsetDialogInputs"]');input.value='["hand","controller"]';input.dispatchEvent(new Event('change',{bubbles:true}));return !!document.querySelector('.run-adjust-dialog [name="headsetDialogControllerModels"]');})()`), true, 'Controller models appears synchronously, before the manifest write finishes');
          await until(`typeof window.__releaseModalWrite==='function'`);
          assert.equal((await f.get()).manifest.headset.controllers, false, 'the server write is still deliberately held');
          await evaluate(`window.__holdModalWrite=false;window.__releaseModalWrite()`);
          await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.headset?.controllers!==false)`);
          await evaluate(`(()=>{const input=document.querySelector('.run-adjust-dialog [name="headsetDialogInputs"]');input.value='["hand"]';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.headset?.controllers===false)`);
        } finally { await evaluate(`window.__holdModalWrite=false;window.__releaseModalWrite?.();window.fetch=window.__modalFetch`); }
        await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click()`);
      }
    }
    await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
    await until(`document.querySelector('[data-choice="host:"][aria-pressed="true"]') && !document.querySelector('#run-dock button').disabled`);
    assert.equal(await evaluate(`!!document.querySelector('#settings [name="display"]')`), true);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>!p.manifest.target&&!p.manifest.platform)`);
    await assertMultiAnchored('#settings [name="inputs"]');
    assert.equal(await evaluate(`!!document.querySelector('#act-dev')`), true, 'Dev server remains on Run when the app declares it');
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await assertMultiAnchored('.run-adjust-dialog [name="inputs"]');
    assert.equal(await evaluate(`!!document.querySelector('.run-adjust-dialog [data-run-option="dev"],.run-adjust-dialog #act-dev')`), false, 'Dev server never belongs to the preset modal');
    await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click()`);
    await evaluate(`document.querySelector('[data-choice="webxr:"]').click()`);
    await until(`document.querySelector('[data-choice="webxr:"][aria-pressed="true"]') && !document.querySelector('#run-dock button').disabled`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.target==='webxr'&&!p.manifest.platform)`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`document.querySelector('[name="headsetInputs"]') && document.querySelector('#run-dock button').disabled`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.target==='webxr'&&p.manifest.platform==='headset')`);
    assert.deepEqual(headsetRunValues((await f.get()).manifest).headset, values.headset, 'platform switches do not lose headset settings');
  });
});
