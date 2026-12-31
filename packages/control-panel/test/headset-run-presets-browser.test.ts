import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { checkedRunPreset, runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, webxr = false, standalone = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

test('Run switches the preset list and fields in the same frame and orders all three workspace lists', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url), id = 'launcher';
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', true) as any, run: HEADSET_DECLARATION }], problems: [] };
  f.server.panel.publishers = { found: [], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const desktop = { general: { inputs: ['mouse'], perspective: false } }, browser = { general: { inputs: ['keyboard'], fullscreen: true } },
    headset = { general: { inputs: ['controller'], controllerModels: 'off' } };
  const picked: Record<string, string> = {};
  for (const [platform, values] of Object.entries({ browser, headset, desktop })) {
    await client.platform(id, platform); await client.choose(id, values);
    picked[platform] = await client.addPreset(id, platform, `${platform} A`, platform === 'headset' ? {} : values);
    await client.addPreset(id, platform, `${platform} B`, {});
    await client.addPreset(id, platform, `${platform} C`, {});
  }
  await client.platform('plain', 'browser');
  await client.choose('plain', { general: { inputs: [] } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const real=fetch;
      window.probe={reads:{},holdHeadset:true,holdSlot:false};
      window.fetch=async (url,init)=>{
        const route=String(url),method=init?.method??'GET';
        if(method==='PUT'&&route.endsWith('/launcher/active-run-slot')&&probe.holdSlot) await new Promise(r=>probe.releaseSlot=r);
        const response=await real(url,init);
        if(method==='GET'&&route.includes('/portable-run/platform/')){
          probe.reads[route]=(probe.reads[route]??0)+1;
          if(route.endsWith('/launcher/portable-run/platform/headset')&&probe.holdHeadset) await new Promise(r=>probe.releaseHeadset=r);
        }
        if(route.endsWith('/api/plugins')&&response.ok){const data=await response.json();return Response.json({...data,standaloneTargets:['webxr']});}
        return response;
      };
    }` });
    const launcher = `button.proj[data-id="launcher"]`, plain = `button.proj[data-id="plain"]`;
    const card = `document.querySelector('#component-settings')`, slot = `${card}?.querySelector('.run-presets')`, button = `${slot}?.querySelector('[data-presets-button]')`, menu = `${slot}?.querySelector('.ds-preset-menu')`;
    const rows = `[...(${menu}?.querySelectorAll('[data-preset-id]')??[])]`, order = `${rows}.map(b=>b.dataset.presetId)`, checked = `${menu}?.querySelector('[aria-checked=true]')?.dataset.presetId??null`;
    const until = async (check: () => Promise<boolean>, message: string) => {
      for (let i=0; i<160; i++) { if (await check()) return; await sleep(30); }
      assert.fail(`${message}: ${JSON.stringify(await evaluate(`({app:document.querySelector('.proj[aria-current=true]')?.dataset.id,label:${button}?.getAttribute('aria-label'),choices:[...document.querySelectorAll('#settings .platform-options button')].map(b=>[b.textContent,b.ariaPressed]),reads:probe.reads})`))}`);
    };
    const wait = (condition: string) => until(() => evaluate(condition), condition);
    const choose = (label: string) => `[...document.querySelectorAll('#settings .platform-options button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`;
    const frame = `new Promise(resolve=>requestAnimationFrame(resolve))`;
    const paint = `({label:${button}?.getAttribute('aria-label'), disabled:${button}?.disabled, collapsed:${menu}?.hidden,
      custom:${button}?.classList.contains('ds-presets-custom'), keys:${order}, selected:${checked},
      head:${card}?.querySelector('[name=pointerMode]')?.value??null,
      tabs:[...(${card}?.querySelectorAll('.settings-section-tabs [data-tab]')??[])].map(tab=>tab.dataset.tab)})`;
    const reveal = async () => { await evaluate(`${menu}?.hidden && ${button}.click()`); await wait(`${rows}.length>=2 && !${menu}.hidden`); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('${launcher}')`);
    await evaluate(`document.querySelector('${launcher}').click()`);
    await wait(`${button}?.getAttribute('aria-label')==='Desktop Run presets' && !${button}.disabled && !!probe.releaseHeadset && probe.reads['/api/projects/launcher/portable-run/platform/browser']>0`);
    await reveal();
    assert.equal(await evaluate(checked), picked.desktop);
    const first = await evaluate(`(async()=>{probe.holdSlot=true;${choose('Browser')};await ${frame};const change=${paint};${button}.click();return {change,opened:${paint}};})()`);
    assert.equal(first.change.collapsed, true, 'an old platform menu closes before the next paint');
    assert.equal(first.opened.label, 'Browser Run presets');
    assert.equal(first.opened.selected, picked.browser);
    assert.equal(first.opened.keys.includes(picked.desktop), false);
    assert.equal((await client.view(id)).platform, 'desktop', 'the user saw Browser before the platform write');
    const cold = await evaluate(`(async()=>{${choose('Headset')};await ${frame};${button}.click();return ${paint}})()`);
    assert.ok(cold.disabled && cold.collapsed && !cold.custom && !cold.keys.length, 'slow Headset has no stale check, rows, menu or dot');
    assert.ok(cold.tabs.includes('controllers'), 'tabs already show the selected platform');
    await evaluate(`document.querySelector('${plain}').click()`);
    await wait(`document.querySelector('${plain}').ariaCurrent==='true' && ${button}?.getAttribute('aria-label')?.startsWith('Browser Run presets')`);
    await evaluate(`probe.holdHeadset=false;probe.releaseHeadset()`);
    await wait(`document.querySelector('${plain}').ariaCurrent==='true' && ${button}?.classList.contains('ds-presets-custom')`);
    await reveal(); assert.equal(await evaluate(`${order}.includes(${JSON.stringify(picked.headset)})`), false, 'a late preview cannot paint in another app');
    await evaluate(`document.querySelector('${launcher}').click()`);
    await wait(`${button}?.getAttribute('aria-label')==='Headset Run presets: custom values' && !${button}.disabled`);
    assert.equal((await evaluate(paint)).head, '[]', 'Headset fields use its own cached values while its write is held: Controller models Off leaves no ray');
    await evaluate(`probe.holdSlot=false;probe.releaseSlot()`);
    await until(async () => (await client.view(id)).platform === 'headset', 'latest slot saves after earlier one');
    for (const [name, platform] of [['Headset','headset'],['Browser','browser'],['Desktop','desktop']] as const) {
      if (platform !== 'headset') await evaluate(choose(name));
      await until(async () => (await client.view(id)).platform === platform, `${name}: active slot`);
      await wait(`${button}?.getAttribute('aria-label')?.startsWith('${name} Run presets')`);
      await reveal();
      const original = await client.view(id), actual = await evaluate(`${rows}.map(row=>[row.dataset.presetId,row.draggable,row.querySelectorAll('.ds-preset-grip circle').length])`);
      assert.deepEqual(actual, original.presets.map((p: any) => [p.id, true, 6]), name);
      if (process.env.XRB_PRESET_PROOF && process.env.XRB_TEST_ROOT) {
        const clip = await evaluate(`(()=>{const b=${menu}.getBoundingClientRect();return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16,scale:1}})()`);
        const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_PRESET_PROOF}-run-${platform}.png`), Buffer.from(data, 'base64'));
      }
      const row = (index: number) => `${rows}[${index}]`;
      await evaluate(`${row(1)}.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,cancelable:true,bubbles:true}))`);
      await wait(`${order}[0]===${JSON.stringify(actual[1][0])} && !${button}.disabled`);
      await evaluate(`(()=>{const from=${row(2)},to=${row(0)},r=to.getBoundingClientRect(),dataTransfer=new DataTransfer();
        from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));for(const type of ['dragover','drop'])to.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer,clientY:r.top+1}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));})()`);
      await wait(`${order}[0]===${JSON.stringify(actual[2][0])} && !${button}.disabled`);
      const moved = [actual[2][0], actual[1][0], actual[0][0], ...actual.slice(3).map((item: any) => item[0])];
      const saved = await client.view(id);
      assert.deepEqual([saved.choice,saved.values,saved.workingRevision], [original.choice,original.values,original.workingRevision], name);
      assert.deepEqual(saved.presets.map((item: any) => item.id), moved, `${name}: saves a changed order`);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('${launcher}')`);
      await evaluate(`document.querySelector('${launcher}').click()`);
      await wait(`${button}?.getAttribute('aria-label')?.startsWith('${name} Run presets') && !${button}.disabled`);
      await reveal(); assert.deepEqual(await evaluate(order), moved, `${name}: order survives reload`);
      await evaluate(`${button}.click()`);
    }
  });
});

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
    assert.equal(await evaluate(`document.querySelector('[name="pointerMode"]').closest('.dropdown').dataset.options`), 'controller', 'Ray pointer\'s Mode offers no Hands while Hands is off');
    assert.equal((await saved()).general.handRay, true, 'the hidden ray value is preserved');
    assert.equal(await evaluate(`document.querySelector('[name="pointerMode"]').value`), '["controller"]', 'Simple ray keeps Controllers in Ray pointer\'s Mode');
    assert.equal(await evaluate(`document.querySelector('[name="pointerController"]').checked`), false, 'Simple ray draws no controller');
    await evaluate(`document.querySelector('[name="pointerMode"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>e.textContent.trim())`), ['Controllers']);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
    assert.equal(await evaluate(`document.querySelector('[name="pointerMode"]').value`), '["controller"]', 'opening the list does not change the stored value');
    const layout = await evaluate(`(()=>{const input=document.querySelector('[name="headsetInputs"]').closest('.dropdown'),model=document.querySelector('[name="pointerMode"]').closest('.dropdown'),a=input.getBoundingClientRect(),b=model.getBoundingClientRect();return {width:Math.abs(a.width-b.width),height:Math.abs(a.height-b.height),row:Math.abs(a.top-b.top),label:document.getElementById(model.querySelector('.dropdown-btn').getAttribute('aria-labelledby'))?.textContent.trim(),rayInToolbar:!!document.querySelector('.settings-toolbar [name="pointerMode"], .settings-toolbar [name="pointerController"]'),details:!!input.dataset.details};})()`);
    assert.ok(layout.height < 1, 'Input and Ray pointer\'s Mode use the same standard dropdown height');
    // Output comes first and Input second, as on Desktop and Station: one row of equal standard half-width fields.
    assert.deepEqual(await evaluate(`(()=>{const field=name=>document.querySelector('[name="'+name+'"]').closest('.dropdown'),a=field('headsetInputs').getBoundingClientRect(),m=field('headsetMode').getBoundingClientRect();return [Math.abs(a.width-m.width)<1&&Math.abs(a.height-m.height)<1&&Math.abs(a.top-m.top)<1,m.right<a.left,[field('headsetMode'),field('headsetInputs')].map(d=>d.closest('label').firstChild.textContent.trim())];})()`), [true, true, ['Output', 'Input']], 'Output then Input share a row as equal standard half-width fields');
    assert.equal(layout.label, 'Mode'); assert.equal(layout.rayInToolbar, false); assert.equal(layout.details, false);
    await evaluate(`document.querySelector('[name="headsetInputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    const list = await evaluate(`(()=>{const list=document.querySelector('.dropdown-list'),owner=document.querySelector('[name="headsetInputs"]').closest('.dropdown');return {labels:[...list.querySelectorAll('[role="option"]')].map(e=>e.textContent.trim()),details:list.querySelectorAll('.ds-option-detail').length,width:Math.abs(list.getBoundingClientRect().width-owner.getBoundingClientRect().width)};})()`);
    assert.deepEqual(list.labels, ['Hands','Controllers']); assert.equal(list.details, 0); assert.ok(list.width < 1, 'Input menu matches its field width');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
    await assertMultiAnchored('#component-settings [name="headsetInputs"]');
    const rayMode = `document.querySelector('#component-settings [name="pointerMode"]')?.closest('.dropdown')`;
    const rayButton = `${rayMode}?.querySelector('.dropdown-btn:enabled')`;
    const toggleRay = async (input: string) => {
      await until(`!!${rayButton} && !${rayMode}.hasAttribute('aria-busy')`);
      await evaluate(`(() => {
        const owner = ${rayMode}, index = owner.dataset.options.split('|').indexOf('${input}');
        owner.querySelector('.dropdown-btn:enabled').click();
        document.querySelector('.dropdown-list [data-i="' + index + '"]').click();
      })()`);
      await evaluate(`${rayMode}?.querySelector('.dropdown-btn[aria-expanded="true"]')?.click()`);
    };
    await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
    // Controllers out of Ray pointer's Mode and back again: Controller models Off, then Simple ray.
    for (const mode of ['off', 'simple']) {
      await toggleRay('controller');
      await until(`${rayButton} && fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.controllerModels==='${mode}')`);
    }
    await evaluate(`document.querySelector('#settings-tab-general').click()`);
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
    // In a labeled field the Platform tabs are as tall as an input or select, the field control height token; Chrome keeps
    // layout sizes in 1/64 px steps, so the tabs and the token may round apart by one step.
    const fieldControlHeight = await evaluate(`(()=>{const probe=document.createElement('div');probe.style.height='var(--ds-select-h)';document.querySelector('#settings').append(probe);const height=probe.getBoundingClientRect().height;probe.remove();return height;})()`);
    assert.ok(Math.abs(runGeometry.height - fieldControlHeight) < 0.05, `Run's Platform tabs are ${runGeometry.height} px tall, a field control ${fieldControlHeight} px`);
    assert.equal(await evaluate(`!!document.querySelector('.ds-segmented-fixed,.ds-segment-measure')`), false, 'no custom sizing or hidden measurement markup');
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true'`);
    const buildHeight = (await platformGeometry()).height;
    assert.ok(Math.abs(buildHeight - fieldControlHeight) < 0.05, `Build's Platform tabs are ${buildHeight} px tall, a field control ${fieldControlHeight} px`);
    await until(`document.querySelector('.settings-section-tabs [role="tab"]')?.dataset.tab==='general'`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(e=>[e.dataset.tab, e.textContent.trim()])`),
      [['general', 'Display'], ['pointer', 'Pointer'], ['render', 'Render'], ['controllers', 'Controller']]);
    assert.equal(await evaluate(`!!document.querySelector('#act-embed')`), true);
    assert.equal(await evaluate(`!!document.querySelector('#settings [name="pointerController"],#settings [name="pointerMode"],#settings [name="headsetInputs"]')`), false, 'Build\'s own card has no loose headset controls');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="headsetInputs"]')`), true, 'Runtime shows them on Build too');
    await evaluate(`(()=>{const c=document.querySelector('.component-settings-card');if(!c.hasAttribute('data-collapsed'))c.querySelector('[data-collapse]').click();c.querySelector('[data-tab="general"]').click();})()`);
    const headerActions = () => evaluate(`(()=>{const c=document.querySelector('.component-settings-card'),h=c.querySelector('.settings-owner-heading').getBoundingClientRect();return [...c.querySelectorAll('button.ds-icon-button:not([data-collapse])')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.top>=h.top&&r.bottom<=h.bottom;}).map(e=>e.closest('.run-presets')?'run':'other');})()`);
    assert.deepEqual(await headerActions(), ['run'], 'the header holds only the one Run presets icon');
    await evaluate(`document.querySelector('.component-settings-card [data-tab="controllers"]').click()`);
    await until(`document.querySelector('.component-settings-card [data-controller-group] .ds-controller-map')?.getBoundingClientRect().width>0`);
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
    await until(`!${menu}.querySelector('[data-presets-button]').classList.contains('ds-presets-custom') && JSON.parse(document.querySelector('[name="headsetInputs"]').value).length===2`);
    for (let i = 0; i < 100 && (await saved()).general.controllerModels !== 'off'; i++) await sleep(50);
    assert.deepEqual(await saved(), values, 'the preset\'s values are the app\'s now');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    // Run reads the record Build just changed, so it shows the new values once its own read of them lands.
    await until(`JSON.stringify(JSON.parse(document.querySelector('[name="headsetInputs"]')?.value ?? '[]')) === '["hand","controller"]'`);
    assert.deepEqual(await evaluate(`JSON.parse(document.querySelector('[name="headsetInputs"]').value)`), ['hand', 'controller']);
    assert.equal(await evaluate(`document.querySelector('[name="pointerMode"]').value`), '["hand"]', 'Hand ray on and Controller models Off leave Hands alone in Ray pointer\'s Mode');
    assert.equal(await evaluate(`document.querySelector('[name="pointerController"]').checked`), false, 'Controller models Off draws no controller');
    assert.equal(await evaluate(`!!document.querySelector('.settings-toolbar [name="pointerMode"], .settings-toolbar [name="pointerController"]')`), false, 'Platform has no extra headset options');
    await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
    for (const checked of [false, true]) {
      await toggleRay('hand');
      await until(`${rayButton} && fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>(p.values.general?.handRay===true)===${checked})`);
    }
    await evaluate(`document.querySelector('#settings-tab-general').click()`);
    const setInputs = async (inputs: string[]) => {
      await evaluate(`(()=>{const input=document.querySelector('[name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(inputs))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.inputs.join()==='${inputs.join()}')`);
    };
    for (const inputs of [['hand'], ['controller'], [], ['hand','controller']]) {
      await setInputs(inputs);
      assert.equal(await evaluate(`!!document.querySelector('[name="pointerController"]')`), inputs.includes('controller'));
      assert.equal(await evaluate(`document.querySelector('#component-settings [name="pointerMode"]')?.closest('.dropdown').dataset.options ?? null`), inputs.length ? inputs.join('|') : null, 'Ray pointer\'s Mode offers only what Input has, and with neither there is no Pointer section');
      assert.equal(await evaluate(`document.querySelectorAll('#component-settings .runtime-settings > :not([role="status"])').length`), 2);
      assert.equal(await evaluate(`!!document.querySelector('[data-settings-key="controllers"] [data-controller-group]')`), inputs.includes('controller'), 'The Controllers section follows Controllers');
      assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs [data-tab="left"], .settings-section-tabs [data-tab="right"]')`), false, 'no controller tabs');
      assert.deepEqual((await saved()).general, { inputs, handRay: true, controllerModels: 'off' }, 'hidden preferences remain saved');
      if (inputs.length === 1 && inputs[0] === 'hand') {
        assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="pointerController"]')`), false);
        // The anchoring check toggles every Input option: let its queued saves finish so the held write is this change's.
        await assertMultiAnchored('#component-settings [name="headsetInputs"]');
        for (let quiet = 0, i = 0; quiet < 8 && i < 200; i++) { quiet = await evaluate(`window.__manifestWrites===0`) ? quiet + 1 : 0; await sleep(50); }
        await until(`window.__manifestWrites===0`);
        await evaluate(`window.__heldFetch=window.fetch;window.__holdWrite=true;window.fetch=async(...args)=>{if(window.__holdWrite&&args[1]?.method==='PUT'&&String(args[0]).endsWith('/portable-run'))await new Promise(resolve=>window.__releaseWrite=resolve);return window.__heldFetch(...args);};`);
        try {
          assert.equal(await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value='["hand","controller"]';input.dispatchEvent(new Event('change',{bubbles:true}));return !!document.querySelector('#component-settings [name="pointerController"]');})()`), true, 'the Controller switch appears synchronously, before the write finishes');
          await until(`typeof window.__releaseWrite==='function'`);
          assert.deepEqual((await saved()).general.inputs, ['hand'], 'the server write is still deliberately held');
          await evaluate(`window.__holdWrite=false;window.__releaseWrite()`);
          await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>p.values.general.inputs.includes('controller'))`);
          await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value='["hand"]';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(p=>!p.values.general.inputs.includes('controller'))`);
        } finally { await evaluate(`window.__holdWrite=false;window.__releaseWrite?.();window.fetch=window.__heldFetch`); }
      }
    }
    const headsetValues = await saved();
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
    assert.deepEqual(await saved(), headsetValues, 'platform switches do not lose headset settings');
    assert.deepEqual((await f.get()).manifest.headset, legacy);
  });
});
