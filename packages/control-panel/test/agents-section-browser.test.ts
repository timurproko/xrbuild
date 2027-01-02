import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from '../src/agents-contract.ts';
import { APP_AI_DEFAULTS as PAGE_DEFAULTS, APP_AI_LIMITS as PAGE_LIMITS } from '../ui/features/settings/sections/ai-limits.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { STUB } from './agents-stub.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';


// The spinner turns, and a turned box's centre carries float noise below 1e-4 px that depends on the animation's phase.
const near = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 0.01, message ?? `${actual} is not ${expected}`);

// A fresh panel answers its first plugin reads before discovery ends, then reads them again and draws the plugin page anew.
// That redraw lands at a random moment, so it is finished before the page loads; the test that owns it makes the redraw itself.
async function fixture(t: TestContext, withSecondApp: boolean | 'test' = false) {
  const root = await temporaryDirectory(t, { prefix: 'agents-section' });
  const workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host',
    appSettings: [{ id: 'music', label: 'Music', type: 'toggle', default: true }] }));
  if (withSecondApp) {
    const other = path.join(workspace, 'projects/unsorted/second');
    await fs.mkdir(other, { recursive: true });
    await fs.writeFile(path.join(other,'app.json'),JSON.stringify({name:'second',kind:withSecondApp === 'test' ? 'test' : 'app',entry:'dist',target:'host'}));
  }
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.discoveryMaxAgeMs = Infinity;
  await server.panel.synchronizePluginServices(true);
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

// Intent: Settings > Agents saves a key only once its provider accepts it and never keeps it in the page; each app's AI tab saves on change.
const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 };
const pluginStorage = '[aria-label="Key storage"]';
async function chooseStore(evaluate: (js: string) => Promise<any>, id: 'this-pc' | 'cloudflare', waitForAnswer = true) {
  const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
  await evaluate(`document.querySelector('.settings-owner-heading [data-tab=settings][aria-selected=false]')?.click()`);
  await wait(`!!document.querySelector('${pluginStorage}:not(:disabled)')`);
  await evaluate(`document.querySelector('${pluginStorage}').click()`);
  await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.trim().startsWith(${JSON.stringify(id === 'this-pc' ? 'This PC' : 'Cloudflare')})).click()`);
  if (waitForAnswer) await wait(`!!document.querySelector('[data-agents-storage="${id}"][data-storage-state] ${pluginStorage}:not(:disabled)')`);
}

test('App and plugin settings cards share the header inset', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const proof = process.env.XRB_SETTINGS_SPACING_PROOF;
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1150, deviceScaleFactor: 1, mobile: false });
    const webxr = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/plugins/publisher-webxr/xrb-plugin.json'), 'utf8'));
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState={state:'ready'}; window.__seedSavedKey=true; window.__seedModels=['model-a']; window.__aiSettings={enabled:true};` + STUB + `;
      (() => {
        const real = window.fetch.bind(window), manifest = ${JSON.stringify(webxr)};
        window.fetch = async (input, init) => {
          const response = await real(input, init);
          if (new URL(String(input?.url ?? input), location.origin).pathname !== '/api/plugins/manage') return response;
          const inventory = await response.json();
          // The disposable fixture cannot bring up the bundled publisher; stand in with its authored settings.
          const plugin = inventory.plugins.find(p => p.id === 'bundled:publisher-webxr');
          plugin.availability = { state:'ready' };
          plugin.settings = manifest.settings;
          plugin.values = Object.fromEntries(manifest.settings.map(s => [s.key, s.default]));
          plugin.destinationStatus = { localhost: { configured:true }, production:{ configured:false } };
          return new Response(JSON.stringify(inventory), { status: response.status, headers: response.headers });
        };
      })()` });
    const install = `window.ink = (text, element = text?.parentElement, full=false) => {
      const style = getComputedStyle(element), range = document.createRange(); range.selectNodeContents(text);
      const rect = range.getClientRects()[0];
      if (!rect?.height || style.visibility !== 'visible') return null;
      const context = document.createElement('canvas').getContext('2d');
      context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const letters = full ? text.textContent.trim() : text.textContent.trim().split(/\\s+/)[0];
      const metric = context.measureText(style.textTransform === 'uppercase' ? letters.toUpperCase() : letters);
      const baseline = rect.top + metric.fontBoundingBoxAscent;
      return { top:baseline-metric.actualBoundingBoxAscent, bottom:baseline+metric.actualBoundingBoxDescent, left:rect.left, font:context.font };
    };
    window.measureCard = (selector) => {
      const card = document.querySelector(selector), head = card?.querySelector(':scope > .settings-owner-heading');
      if (!head) return null;
      const bottom = head.getBoundingClientRect().bottom;
      const children = [...card.children].filter(e => e !== head && e.getClientRects().length);
      if (!children.length) return null;
      const candidates = [];
      const addText = (text, element) => {
        const ink = window.ink(text, element);
        if (ink) candidates.push({ text: text.textContent.trim(), ...ink });
      };
      for (const child of children) {
        const elements = child.matches('.item, button, input:not([type=hidden]), summary, .ds-switch') ? [child] : [...child.querySelectorAll('.item, button, input:not([type=hidden]), summary, .ds-switch')];
        for (const element of elements) {
          const rect = element.getBoundingClientRect();
          if (rect.height && getComputedStyle(element).visibility === 'visible') candidates.push({ text: '[' + (element.innerText?.trim() || element.tagName) + ']', top: rect.top, left: rect.left });
        }
        const walk = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
        for (let text; text = walk.nextNode();) if (text.textContent.trim() && !text.parentElement.closest('.ds-visually-hidden, script, style')) addText(text, text.parentElement);
      }
      candidates.sort((a,b) => a.top-b.top || a.left-b.left);
      const first = candidates.find(e => e.top >= bottom - .5);
      return first ? { first: first.text, body: children[0].getBoundingClientRect().top-bottom, ink: first.top-bottom, font:first.font } : null;
    }`;
    type Measurement = { first: string; body: number; ink: number } | null;
    const results: Record<string, Measurement> = {};
    const dividers: Record<string, Array<{label:string; before:number; after:number}>> = {};
    const measureDividers = async (label: string, root: string) => {
      dividers[label] = await evaluate(`(() => {
        const box=e=>e.getBoundingClientRect();
        const visible=e=>e?.getClientRects().length;
        return [...document.querySelectorAll(${JSON.stringify(root + ' .ds-section-divider')})]
          .filter(line=>visible(line) && parseFloat(getComputedStyle(line).borderTopWidth)>0)
          .flatMap(line=>{
            const heading = line.matches('h2,h3') ? line : line.querySelector(':scope > h2, :scope > h3, :scope > .settings-destination-head h2');
            const prior = line.previousElementSibling;
            if (!heading || !visible(prior)) return [];
            const marker = box(line);
            const ink = window.ink(heading.firstChild, heading);
            const boxes = [...prior.querySelectorAll('.ds-help, .dropdown-btn, .ds-switch, .number-stepper, input:not([type=hidden]), summary, .ds-notice-row, h2, h3')]
              .filter(visible).map(e=>box(e).bottom);
            return [{label:heading.textContent, before: marker.top - (boxes.length ? Math.max(...boxes) : box(prior).bottom), after: ink.top - marker.top - parseFloat(getComputedStyle(line).borderTopWidth)}];
          });
      })()`);
    };
    const titleGaps: Record<string, { ink: number; below: number | null; actions: number[] }> = {};
    const measureTitles = async (label: string) => Object.assign(titleGaps, await evaluate(`(() => {
      const top = (e, full=false) => window.ink([...e.childNodes].find(n=>n.nodeType===3 && n.textContent.trim()), e, full);
      const result = {};
      for (const section of document.querySelectorAll('.settings-destination')) {
        const heading = section.querySelector(':scope > .settings-destination-head .settings-section');
        if (!heading?.getClientRects().length) continue;
        const help = heading.nextElementSibling, field = section.querySelector('[id=field-label-defaultModel]');
        if (help || field) {
          const box = heading.parentElement.getBoundingClientRect();
          const center = r => r.top + r.height / 2;
          const actions = [...heading.parentElement.parentElement.children].slice(1).map(e => Math.abs(center(e.getBoundingClientRect()) - center(box)));
          const body = heading.parentElement.parentElement.nextElementSibling?.getBoundingClientRect();
          result[${JSON.stringify(label)} + ' ' + heading.textContent] = { ink:top(help ?? field).top - top(heading,true).bottom,
            below:help && body ? body.top - help.getBoundingClientRect().bottom : null, actions };
        }
      }
      return result;
    })()`));
    const measure = async (label: string, selector: string) => {
      await evaluate(`document.fonts.ready.then(() => true)`);
      return results[label] = await evaluate(`${install};window.measureCard(${JSON.stringify(selector)})`);
    };
    const capture = async (label: string) => {
      if (!proof) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT!, `${proof}-${label}.png`), Buffer.from(image.data, 'base64'));
    };
    await navigate(server.url, `!!document.querySelector('.component-settings-card .card-collapse')`);
    if (!await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`))
      await evaluate(`document.querySelector('.component-settings-card .card-collapse').click()`);
    const runtimeTabs = await evaluate(`[...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab)`) as string[];
    for (const tab of runtimeTabs) {
      await evaluate(`document.querySelector('.settings-section-tabs [data-tab=${tab}]').click()`);
      await measure(`App Runtime ${tab}`, '.component-settings-card');
      if (tab === 'render') await measureDividers('App Render', '.component-settings-card');
    }
    await evaluate(`if (!document.querySelector('.app-settings-card').hasAttribute('data-collapsed')) document.querySelector('.app-settings-card .card-collapse').click()`);
    for (const tab of await evaluate(`[...document.querySelectorAll('.app-section-tabs [data-tab]')].map(e=>e.dataset.tab)`) as string[]) {
      await evaluate(`document.querySelector('.app-section-tabs [data-tab=${tab}]').click()`);
      await measure(`App ${tab}`, '.app-settings-card');
    }
    const card = '#plugin-detail .settings-plugin-card';
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await measure('AI Settings', card);
    await measureTitles('AI');
    await measureDividers('AI Settings', card);
    await capture('ai');
    await evaluate(`(() => {const warning=document.createElement('div');warning.className='item ds-notice-row tone-warn';warning.textContent='Review this prerequisite.';document.querySelector('${card} > .settings-owner-heading').after(warning)})()`);
    await measure('Plugin warning first', card);
    await evaluate(`document.querySelector('${card} > .ds-notice-row').remove()`);
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    await measure('AI Keys', card);
    await measureDividers('AI Keys', card);
    await chooseStore(evaluate, 'this-pc');
    await measure('AI no tabs', card);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`document.querySelector('[data-storage-action=sign-out]').click(); document.querySelector('dialog[open] [data-confirm-ok]').click()`);
    await evaluate(`new Promise(resolve=>{const wait=setInterval(()=>{if(document.querySelector('[data-storage-action=sign-in]')){clearInterval(wait);resolve(true)}},20)})`);
    await measure('AI signed out', card);
    await evaluate(`window.open=()=>null; window.__pluginGap=true; document.querySelector('[data-storage-action=sign-in]').click()`);
    await evaluate(`new Promise(resolve=>{let attempts=0; const wait=setInterval(()=>{if(document.querySelector('[data-plugin-content=unavailable]') || ++attempts>325){clearInterval(wait);resolve(true)}},20)})`);
    await measure('AI unavailable (retained content)', card);
    const plugins = await evaluate(`[...document.querySelectorAll('#plugin-nav [data-plugin]')].map(e=>e.dataset.plugin)`) as string[];
    for (const id of plugins.filter(id => id !== 'bundled:agents')) {
      await evaluate(`document.querySelector('#plugin-nav [data-plugin=${JSON.stringify(id)}]').click()`);
      if (id === 'bundled:publisher-webxr') await evaluate(`new Promise(resolve=>{let attempts=0; const wait=setInterval(()=>{if(document.querySelector('[data-destination=localhost]') || ++attempts>200){clearInterval(wait);resolve(true)}},20)})`);
      await measure(id, card);
      await measureDividers(id, card);
      if (id === 'bundled:publisher-webxr') { await measureTitles('WebXR'); await capture('webxr'); }
    }
    t.diagnostic(JSON.stringify({ results, titleGaps, dividers }));
    if (proof) await fs.writeFile(path.join(process.env.XRB_TEST_ROOT!, `${proof}-card-gaps.json`), JSON.stringify({ results, titleGaps, dividers }, null, 2));
    const reference = results['App Runtime general'];
    assert.equal(reference?.first, 'Output');
    assert.equal(reference.body, 16, 'the app is unchanged');
    for (const label of ['AI Settings', 'AI Keys', 'AI no tabs', 'AI signed out', 'AI unavailable (retained content)', 'Plugin warning first', 'bundled:publisher-webxr', 'bundled:hand-recorder']) assert.ok(results[label], label);
    for (const [label, result] of Object.entries(results)) {
      if (!result || label.startsWith('App') || result.first === 'Settings show when') continue; // An empty state has its own centered treatment (99).
      assert.ok(Math.abs(result.ink - reference.ink) <= .5, `${label} (${result.first}): ${result.ink}, app ${reference.ink}`);
    }
    assert.deepEqual(dividers['App Render'], [{label:'Upscaler',before:16,after:15},{label:'FPS',before:16,after:15}]);
    assert.deepEqual(dividers['AI Keys'], [], 'Keys has one section and does not add a divider');
    assert.equal(dividers['AI Settings'].length, 3);
    assert.equal(dividers['bundled:publisher-webxr'].length, 1);
    for (const [view, lines] of Object.entries(dividers)) for (const line of lines) {
      assert.ok(Math.abs(line.before - 16) <= .5 && Math.abs(line.after - 15) <= .5, `${view}: ${JSON.stringify(line)}`);
    }
    const defaultModelGap = titleGaps['AI Example AI'].ink;
    for (const label of ['AI Key storage', 'AI Providers', 'AI Packaged apps', 'WebXR Localhost', 'WebXR Production']) {
      const { ink, below, actions } = titleGaps[label];
      assert.ok(Math.abs(ink - defaultModelGap) <= .5, `${label}: ${ink}, Default model: ${defaultModelGap}`);
      if (below !== null) assert.equal(below, 12, `${label} description-to-body`);
      for (const delta of actions) assert.ok(delta <= .5, `${label} action center: ${delta}`);
    }
  });
});

test('App AI draws the four local states and the shared empty state in both layouts', options, async t => {
  const server = await fixture(t);
  for (const tabbed of [true,false]) await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1200,height:950,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed',${JSON.stringify(tabbed?'1':'0')});
      const state=sessionStorage.getItem('fixtureAiCard')||'empty';
      window.__storeProviders={'this-pc':state!=='empty',cloudflare:false};
      window.__aiSettings={enabled:state!=='off',storage:state==='other'?'cloudflare':'this-pc',provider:'example-ai',model:'model-a'};`+STUB});
    const body = `document.querySelector('#app-section-ai')`, gearSlot=`document.querySelector('.app-settings-card > .settings-owner-heading')`;
    await navigate(server.url,`!!${body}?.querySelector('[data-ai-configure]')`);
    assert.deepEqual(await evaluate(`[!!${aiSwitch},!!${body}.querySelector('[name=ai-storage]'),${body}.querySelector('.item-message').textContent]`), [false,false,'Configure AI to use it in this app.']);
    await evaluate(`sessionStorage.setItem('fixtureAiCard','off')`);
    await navigate(server.url,`!!${aiSwitch} && !${aiSwitch}.checked && !!${body}.querySelector('p.empty-note')`);
    assert.deepEqual(await evaluate(`[[...${body}.querySelectorAll('input,button:not([data-ai-settings])')].map(e=>e.name),${body}.querySelector('p.empty-note').textContent]`), [tabbed?[]:['ai-enabled'],'Enable AI to use models in this app.']);
    assert.equal(await evaluate(`(()=>{const card=${body}.closest('.app-settings-card'),note=${body}.querySelector('p.empty-note');return Math.round(card.getBoundingClientRect().bottom-note.getBoundingClientRect().bottom-parseFloat(getComputedStyle(card).borderBottomWidth))})()`),16);
    const header = await evaluate(`${gearSlot}.getBoundingClientRect().height`);
    if (process.env.XRB_AI_CARD_PROOF && process.env.XRB_TEST_ROOT) {
      const clip = await evaluate(`(()=>{const e=document.querySelector('.app-settings-card');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
      const image = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`118-off-${tabbed?'tabbed':'stacked'}.png`),Buffer.from(image.data,'base64'));
    }
    await evaluate(`${aiSwitch}.click()`);
    for (let i=0;i<100 && !await evaluate(`!!${body}.querySelector('[name=ai-model]')`);i++) await sleep(20);
    assert.equal(await evaluate(`!!${body}.querySelector('[name=ai-model]') && ${aiSwitch}.checked`),true);
    assert.equal(await evaluate(`${gearSlot}.getBoundingClientRect().height`),header);
    await evaluate(`sessionStorage.setItem('fixtureAiCard','other')`);
    await navigate(server.url,`!!${body}?.querySelector('[name=ai-storage]') && !${body}.querySelector('[data-ai-configure]')`);
    assert.deepEqual(await evaluate(`[${aiSwitch}.checked,${body}.querySelector('[name=ai-storage]').value,${body}.querySelector('[name=ai-storage] + button').textContent,!!${body}.querySelector('[name=ai-model]')]`), [true,'cloudflare','Cloudflare (unavailable)',false]);
  });
});

test('A remembered App AI view survives a slow read, preserves an early click, and never crosses apps', options, async t => {
  const server = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    const wait = async (js: string) => { for (let i=0;i<240;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');
      const slow=sessionStorage.getItem('fixtureAiSlow');window.__aiSettings={enabled:false,callsPerMinute:slow?37:11,storage:'cloudflare',provider:'example-ai',key:'k1a2b3c4d',model:'model-a'};
      window.__storeProviders={'this-pc':false,cloudflare:slow?null:true};
      window.__fixtureAppSettings={second:{enabled:true,storage:'this-pc',callsPerMinute:19}};
      if(slow)window.__holdAiReads=new Promise(r=>window.__releaseSnapshot=r);`+STUB});
    const toggle = `document.querySelector('[name=ai-enabled]')`, body = `document.querySelector('#app-section-ai')`;
    await navigate(server.url,`!!${toggle} && !${toggle}.checked`);
    assert.equal(await evaluate(`Object.keys(localStorage).filter(k=>k.startsWith('panel.appAiView.v1:')).some(k=>/SHOWROOM_AI|k1a2b3c4d/.test(localStorage.getItem(k)))`),false);
    await evaluate(`sessionStorage.setItem('fixtureAiSlow','1')`);
    await navigate(server.url,`!!${toggle} && !${toggle}.checked`);
    assert.deepEqual(await evaluate(`[${toggle}.disabled,${body}.querySelector('.empty-note').textContent]`),[false,'Enable AI to use models in this app.']);
    await evaluate(`${toggle}.click()`);
    await wait(`${toggle}?.checked===true`);
    assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='ai/put').length`),0,'never writes a remembered revision');
    await evaluate(`window.__releaseSnapshot()`);
    await wait(`window.__calls.some(c=>c.action==='ai/put' && c.body.settings.enabled && c.body.settings.callsPerMinute===37)`);
    assert.equal(await evaluate(`${toggle}.checked`),true,'offline Cloudflare is not interpreted as an empty store');
    await evaluate(`document.querySelector('#projects [data-id="second"]').click()`);
    await wait(`!!${body}.querySelector('[name=ai-calls-per-minute]') && ${body}.querySelector('[name=ai-calls-per-minute]').value==='19'`);
    assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='ai/put').length`),1,'another app does not inherit the click');
  });
});

test('App AI locks pending edits and rebases conflicts without losing the admitted switch click', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');`+STUB});
    const toggle = `document.querySelector('[name=ai-enabled]')`;
    const calls = `window.__calls.filter(c=>c.action==='ai/put')`;
    const alert = `document.querySelector('#app-section-ai [role=alert]')`;
    const wait = async (js: string) => { for (let i=0;i<200;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const flip = async (expected:boolean) => { await evaluate(`${toggle}.click()`); await wait(`${toggle}?.checked===${expected}`); };
    await navigate(server.url,`!!${toggle}`);
    await evaluate(`void (window.__holdNextAiPut=new Promise(r=>window.__releaseAi=r))`);
    await flip(true);
    await wait(`${calls}.length===1`);
    await wait(`${toggle}?.disabled && document.querySelector('[name=ai-max-tokens]')?.disabled`);
    await evaluate(`${toggle}.click()`);
    assert.equal(await evaluate(`${calls}.length`),1,'the held write owns the lock');
    await evaluate(`window.__externalAiEdit={callsPerMinute:27};document.querySelector('.app-section-tabs [data-tab]:not([data-tab=ai])').click();window.__releaseAi()`);
    await wait(`${calls}.length===2`);
    await evaluate(`document.querySelector('#app-tab-ai').click()`);
    await wait(`${toggle}?.checked===true && !${toggle}.disabled && document.querySelector('[name=ai-calls-per-minute]')?.value==='27'`);
    await evaluate(`(() => {const e=document.querySelector('[name=ai-max-tokens]');e.focus();e.value='3072';e.blur()})()`);
    await wait(`${calls}.length===3 && !${toggle}.disabled`);
    assert.deepEqual(await evaluate(`${calls}.map(({body})=>[body.revision,body.settings.enabled,body.settings.maxTokens,body.settings.callsPerMinute])`),[[1,true,2048,10],[2,true,2048,27],[3,true,3072,27]]);
    assert.equal(await evaluate(`!!${alert}`),false);

    await evaluate(`window.__forceAiConflict=true; window.__holdNextAiPut=new Promise(r=>window.__releaseRefusal=r); void 0`);
    await flip(false);
    await evaluate(`window.__releaseRefusal()`);
    await wait(`${toggle}?.checked===true && ${alert}?.textContent==='Could not save. Try again.'`);
    assert.equal(await evaluate(`${calls}.length`),6,'three attempts, then return to the saved value');
    await evaluate(`window.__forceAiConflict=false`);
    await flip(false);
    await wait(`${calls}.length===7 && !${alert}`);
  });
});

test('Plugin and app model pickers search but Key storage does not', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    const models = ['model-a','model-b','Aurora-Pro','Aurora Mini','Aurora.Vision','Nova-12','Nova_2-Pro','Vega-XR'];
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');window.__storageState={selected:'this-pc',state:'ready'};window.__seedSavedKey=true;window.__seedModels=${JSON.stringify(models)};window.__seedImageModels=${JSON.stringify(models)};window.__appModels=${JSON.stringify(models)};window.__aiSettings={enabled:true,provider:'example-ai',model:'model-a'};`+STUB});
    const popup = 'document.querySelector(".dropdown-list")';
    const check = async (name:string, first:string) => {
      await evaluate(`document.querySelector('[name=${name}] + button').click()`);
      assert.deepEqual(await evaluate(`(()=>{const list=${popup}, input=list.querySelector('[role=combobox]');return [document.activeElement===input,input.getAttribute('aria-label'),list.querySelector('[role=option]').textContent]})()`),[true,'Search models',first]);
      await evaluate(`(()=>{const input=${popup}.querySelector('[role=combobox]');input.value='pro.nova';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      assert.deepEqual(await evaluate(`[...${popup}.querySelectorAll('[role=option]')].map(e=>e.textContent)`),['Nova_2-Pro']);
      await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      assert.equal(await evaluate(`!!${popup}`),false);
    };
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`,`!!document.querySelector('[name=defaultModel]')`);
    const storage = `document.querySelector('[name=agents-storage] + button:not(:disabled)')`;
    for (let i=0;i<80 && !await evaluate(`!!${storage}`);i++) await sleep(20);
    await evaluate(`${storage}.click()`);
    assert.deepEqual(await evaluate(`[!!${popup},!!${popup}?.querySelector('[role=combobox]')]`),[true,false]);
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await check('defaultModel','model-a');
    for (let i=0;i<80 && !await evaluate(`!!document.querySelector('[name=imageModel] + button:not(:disabled)')`);i++) await sleep(20);
    await check('imageModel','Provider default');
    await navigate(server.url,`!!document.querySelector('#app-section-ai')`);
    await evaluate(`document.querySelector('#app-tab-ai')?.click()`);
    for (let i=0;i<80 && !await evaluate(`!!document.querySelector('[name=ai-model] + button:not(:disabled)')`);i++) await sleep(20);
    await check('ai-model','model-a');
  });
});

test('the plugin default picker only offers chat models and a chosen model survives reload', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__storageState={selected:'this-pc',state:'ready'};window.__seedSavedKey=true;window.__seedModels=['model-a','model-b'];window.__seedDefaultModel='model-a';window.__persistModelChoice=true;`+STUB});
    const url = `${server.url}plugins/?plugin=bundled%3Aagents`;
    const button = `document.querySelector('[name=defaultModel]').nextElementSibling`;
    const choices = `[...document.querySelectorAll('.dropdown-list [role=option]')]`;
    await navigate(url,`!!document.querySelector('[name=defaultModel]')`);
    assert.equal(await evaluate(`${button}.textContent`),'model-a');
    await evaluate(`${button}.click()`);
    assert.deepEqual(await evaluate(`${choices}.map(o=>[o.textContent,o.getAttribute('aria-selected')])`),[['model-a','true'],['model-b','false']]);
    await evaluate(`${choices}[1].click()`);
    for (let i=0;i<80 && !await evaluate(`!!document.querySelector('[name=defaultModel] + button:not(:disabled)')`);i++) await sleep(20);
    assert.deepEqual(await evaluate(`window.__calls.filter(c=>c.action==='provider/update').map(c=>c.body.defaultModel)`),['model-b']);
    assert.equal(await evaluate(`${button}.textContent`),'model-b');
    assert.match(await evaluate(`document.querySelector('[data-agents-provider]').textContent`), /Used when an app doesn't choose a model\./);
    if (process.env.XRB_MODEL_PROOF && process.env.XRB_TEST_ROOT) {
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_MODEL_PROOF}-plugin.png`), Buffer.from(image.data, 'base64'));
    }
    await navigate(url,`!!document.querySelector('[name=defaultModel]')`);
    assert.equal(await evaluate(`${button}.textContent`),'model-b');
    await evaluate(`${button}.click()`);
    assert.deepEqual(await evaluate(`${choices}.map(o=>o.getAttribute('aria-selected'))`),['false','true']);
  });
});

test('Add provider keeps already-added choices checked but muted and disabled, even with no choices left', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width:1280, height:900, deviceScaleFactor:1, mobile:false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState={selected:'this-pc',state:'ready'}; window.__seedSavedKey=true;` + STUB });
    const wait = async (js: string) => { for (let i=0;i<180;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const picker = `document.querySelector('[aria-label="Add provider"]')`;
    const option = (label: string) => `[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()===${JSON.stringify(label)})`;
    const added = option('Example AI'), other = option('Other AI');
    const calls = `window.__calls.filter(c=>c.action.startsWith('provider/')).map(c=>[c.action,c.body.id])`;
    const key = async (key: string, code: string, windowsVirtualKeyCode: number) => {
      await send('Input.dispatchKeyEvent', {type:'keyDown',key,code,windowsVirtualKeyCode});
      await send('Input.dispatchKeyEvent', {type:'keyUp',key,code,windowsVirtualKeyCode});
    };
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-provider=example-ai]')`);
    await wait(`!!${picker} && !${picker}.disabled`);
    await evaluate(`${picker}.focus(); ${picker}.click()`);
    await wait(`!!(${added}) && !!(${other})`);
    assert.deepEqual(await evaluate(`(()=>{const row=${added}, css=getComputedStyle(row), probe=document.createElement('span');
      probe.style.color='var(--ds-interactive)';row.append(probe);
      return [row.disabled,row.getAttribute('aria-selected'),css.color===getComputedStyle(probe).color,Number(css.opacity)<1,getComputedStyle(row,'::after').content!== 'none'];})()`), [true,'true',false,true,true]);
    if (process.env.XRB_AI_PROVIDER_PROOF && process.env.XRB_TEST_ROOT) {
      const image = await send('Page.captureScreenshot', { format:'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_AI_PROVIDER_PROOF}.png`), Buffer.from(image.data,'base64'));
    }
    await evaluate(`(${added}).click(); (${added}).focus()`);
    assert.equal(await evaluate(`document.activeElement===(${other})`), true);
    await key('ArrowDown','ArrowDown',40);
    assert.equal(await evaluate(`document.activeElement===(${other})`), true, 'keyboard navigation skips the checked disabled provider');
    assert.deepEqual(await evaluate(calls), []);
    await key('Enter','Enter',13);
    await wait(`!!document.querySelector('[data-agents-provider=other-ai]') && !${picker}.disabled`);
    assert.deepEqual(await evaluate(calls), [['provider/add','other-ai']]);
    await evaluate(`${picker}.focus(); ${picker}.click()`);
    await wait(`!!(${other}) && !!(${added})`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(e=>[e.disabled,e.getAttribute('aria-selected')])`), [[true,'true'],[true,'true']]);
    await key('Enter','Enter',13); await key(' ','Space',32);
    assert.deepEqual(await evaluate(calls), [['provider/add','other-ai']], 'when all are disabled keyboard activation cannot pick one');
    assert.equal(await evaluate(`${picker}.getAttribute('aria-expanded')`), 'true');
    await key('Escape','Escape',27);
    await evaluate(`document.querySelector('[aria-label="Remove Other AI"]').click()`);
    const remove = `[...document.querySelectorAll('dialog[open] button')].find(e=>e.textContent.trim()==='Remove')`;
    await wait(`!!(${remove})`); await evaluate(`(${remove}).click()`);
    await wait(`!document.querySelector('[data-agents-provider=other-ai]') && !${picker}.disabled`);
    await evaluate(`${picker}.click()`);
    await wait(`!!(${other})`);
    assert.deepEqual(await evaluate(`[(${other}).disabled,(${other}).getAttribute('aria-selected')]`), [false,'false']);
    assert.deepEqual(await evaluate(calls), [['provider/add','other-ai'],['provider/remove','other-ai']]);
  });
});

test('Keys and Devices manual Refresh keeps tables fixed, reports only Cloudflare failures and supports old servers', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const source = `window.__storageState={state:'ready'}; window.__seedSavedKey=true; window.__seedBothStores=true;
      window.__relayView={state:'ready',permissions:true,address:'https://relay.example.test',devices:[{id:'sample-device',app:'sample',name:'Quest',platform:'headset',state:'approved',tokensMonth:0}]};`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: source + STUB });
    const wait = async (js: string) => { for (let i=0;i<200;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const tab = (id: string) => `document.querySelector('.settings-owner-heading [data-tab=${id}]')`;
    const gear = (title: string) => `document.querySelector('.settings-owner-heading [aria-label="${title} actions"]')`;
    const spinner = `document.querySelector('.settings-owner-heading [aria-label="Refreshing"]')`;
    const refresh = (title: string) => `document.querySelector('[role=menu][aria-label="${title} actions"]:not([hidden]) [role=menuitem]')`;
    const toast = `document.querySelector('.ds-toast[data-toast-id="ai-cloudflare-refresh-failed"]:not([data-leaving])')`;
    const inline = `document.querySelector('[data-agents-section] [role=alert]:not([hidden])')`;
    const geometry = (title: string) => evaluate(`(() => {
      const head = ${tab('settings')}.closest('.settings-owner-heading'), actions = head.querySelector('[data-section-heading-action]');
      const tab = head.querySelector('[aria-selected=true]'), icon = ${gear(title)};
      const rect = node => { if (!node) return null; const b = node.getBoundingClientRect(); return { x: b.left+b.width/2, y: b.top+b.height/2, top: b.top, right: b.right, left: b.left }; };
      const label = document.createRange(); label.selectNodeContents(tab.querySelector('.ds-tab-label') ?? tab.firstChild);
      return { header: rect(head), label: rect(label), slot: rect(head.querySelector('.settings-saving-slot')),
        icon: rect(icon?.querySelector('svg')), button: rect(icon), spinner: rect(${spinner}), gap: parseFloat(getComputedStyle(actions).columnGap),
        table: rect(document.querySelector('[role=tabpanel]:not([hidden]) table')), scale: devicePixelRatio };
    })()`);
    const proof = async (title: string) => {
      if (!process.env.XRB_AI_REFRESH_PROOF || !process.env.XRB_TEST_ROOT) return;
      await sleep(250); // Capture the settled tab underline and menu.
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_AI_REFRESH_PROOF}-${title.toLowerCase()}.png`), Buffer.from(image.data, 'base64'));
    };
    const open = async (title: string) => {
      await evaluate(`${gear(title)}.click()`);
      await wait(`!!${refresh(title)}`);
      assert.deepEqual(await evaluate(`[...${refresh(title)}.parentElement.children].map(e=>e.textContent.trim())`), ['Refresh']);
    };
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'this-pc');
    assert.equal(await evaluate(`!!${gear('Keys')}||!!${gear('Devices')}`), false);
    await evaluate(`${tab('keys')}.click()`);
    const pc = `window.__calls.filter(c=>c.action==='key/refresh'&&c.body.storage==='this-pc').length`;
    await open('Keys'); await evaluate(`${refresh('Keys')}.click()`);
    await wait(`(${pc})===1 && !!${spinner}`);
    await open('Keys'); assert.equal(await evaluate(`${refresh('Keys')}.disabled`), true);
    await wait(`!${spinner}`);
    assert.equal(await evaluate(`!!${inline} || !!document.querySelector('.ds-toast')`), false);
    await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); ${tab('settings')}.click()`);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`${tab('keys')}.click()`);
    await open('Keys'); await proof('Keys');
    const message = 'Cloudflare could not be reached. Try again later.';
    const tableBefore = (await geometry('Keys')).table;
    await evaluate(`window.__holdAction='key/refresh'; window.__actionRelease=new Promise(resolve=>window.__releaseKey=resolve); window.__refreshProblem=${JSON.stringify(message)}; ${refresh('Keys')}.click()`);
    await wait(`!!${spinner} && window.__calls.some(c=>c.action==='key/refresh'&&c.body.storage==='cloudflare')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-keys]:not([hidden]) [data-agents-key]')!==null`), true, 'the table stays mounted while checking');
    for (const scale of [1, 1.5, 2]) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: scale, mobile: false });
      const keys = await geometry('Keys');
      await evaluate(`${tab('devices')}.click()`); await wait(`!!${gear('Devices')}`);
      const devices = await geometry('Devices');
      await evaluate(`${tab('settings')}.click()`); await wait(`!${gear('Devices')}`);
      const settings = await geometry('Keys');
      await evaluate(`${tab('keys')}.click()`); await wait(`!!${gear('Keys')}`);
      const y = (v: number) => +(v * scale).toFixed(2);
      t.diagnostic(`${scale * 100}% physical px: Keys/Devices spinner ${y(keys.spinner.y)}/${y(devices.spinner.y)}, menu ${y(keys.icon.y)}/${y(devices.icon.y)}, label boxes ${y(keys.label.y)}/${y(devices.label.y)}; Settings spinner ${y(settings.spinner.y)}, label ${y(settings.label.y)}; gap ${y(keys.gap)}`);
      for (const view of [keys, devices, settings]) {
        assert.equal(view.scale, scale);
        near(view.spinner.y, view.slot.y);
        assert.ok(Math.abs(view.spinner.y - view.label.y) <= 1, JSON.stringify(view));
        if (view.icon) { near(view.spinner.y, view.icon.y); assert.equal(view.button.left - view.slot.right, 8); }
      }
      assert.equal(settings.button, null);
      near(settings.spinner.x, keys.icon.x, 'Settings uses the right-most icon position');
      if (scale === 2) await proof('spinner');
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const busyGeometry = await geometry('Keys');
    await open('Keys'); assert.equal(await evaluate(`${refresh('Keys')}.disabled`), true);
    await evaluate(`window.__releaseKey()`);
    await wait(`${toast}?.querySelector('strong').textContent===${JSON.stringify(message)} && !${spinner}`);
    assert.deepEqual(await geometry('Keys'), { ...busyGeometry, spinner: null }, 'the header and table never move when the spinner or toast appears');
    assert.deepEqual((await geometry('Keys')).table, tableBefore);
    assert.deepEqual(await evaluate(`[...${toast}.querySelectorAll('button')].map(e=>e.getAttribute('aria-label'))`), ['Dismiss']);
    assert.equal(await evaluate(`!!${inline}`), false);
    await evaluate(`${toast}.querySelector('button').click(); document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      window.__legacyRefresh=true; window.__readBefore=window.__calls.filter(c=>c.action==='state').length;`);
    await open('Keys'); await evaluate(`${refresh('Keys')}.click()`);
    await wait(`window.__calls.filter(c=>c.action==='state').length>window.__readBefore && !${spinner}`);
    assert.equal(await evaluate(`!!${toast} || !!${inline}`), false, 'unknown Refresh falls back to a silent state read');
    await evaluate(`window.dispatchEvent(new Event('focus'))`);
    await sleep(100);
    assert.equal(await evaluate(`!!${toast} || !!${inline}`), false, 'automatic checks remain silent');
    await evaluate(`window.__legacyRefresh=false; window.__refreshProblem=''; window.__refreshEmptiesKeys=true`);
    await open('Keys'); await evaluate(`${refresh('Keys')}.click()`);
    await wait(`!${tab('keys')} && ${tab('settings')}?.getAttribute('aria-selected')==='true'`);
    assert.equal(await evaluate(`!!${inline} || !!${gear('Devices')}`), false);
    await wait(`!${spinner}`);
    await evaluate(`${tab('devices')}.click()`);
    await open('Devices'); await proof('Devices');
    await evaluate(`window.__refreshEmptiesDevices=true; ${refresh('Devices')}.click()`);
    await wait(`!${tab('devices')} && !${gear('Devices')}`);
    assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='relay/refresh').length`), 1);
    assert.equal(await evaluate(`!!${spinner}`), true, 'the header spinner stays up for a quick empty response');
    await wait(`!${spinner}`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-relay]') && !${toast} && !${inline}`), true);
  });
});

test('App AI shows the Hands-style Local only status for either packaging cause and follows Plugins live', options, async t => {
  const server = await fixture(t, 'test');
  const choicesOf = server.panel.packagingChoicesOf.bind(server.panel);
  server.panel.packagingChoicesOf = (manifest, metadataOnly) => {
    const choices = choicesOf(manifest, metadataOnly);
    if (manifest?.name === 'sample') choices['host:'] = { ...choices['host:']!, available: true, packager: 'desktop', channel: 'desktop', reason: null };
    return choices;
  };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const source = `localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');
      window.__followRelayPackaging=true; window.__storageState={state:'ready'}; window.__seedSavedKey=true; window.__seedModels=['model-a'];
      window.__relayView={state:'not-set-up',permissions:true};
      window.__aiSettings={enabled:true,storage:'cloudflare',provider:'example-ai',key:'k1a2b3c4d'};
      window.__fixtureAppSettings={second:{...window.__aiSettings,storage:'this-pc'}};
      if (window===window.top) window.__holdAiReads = new Promise(resolve=>{window.__releaseAi=resolve});`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: source + STUB });
    const wait = async (js: string) => { for (let i=0;i<200;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const tab = `document.querySelector('#app-tab-ai')`, badge = `document.querySelector('[data-app-ai-local]:not([hidden])')`;
    const dot = `${tab}?.getAttribute('data-dot')`, select = `document.querySelector('[name=ai-storage] + button')`;
    const on = `document.querySelector('[name=ai-enabled]')`;
    const pluginFrame = `document.querySelector('#ai-plugins-tab')`, plugin = `${pluginFrame}.contentDocument`;
    const relay = `${plugin}?.querySelector('[aria-label="Packaged apps relay"]')`;
    const proof = async (name: string, scroll = true) => {
      if (!process.env.XRB_AI_PACKAGING_PROOF || !process.env.XRB_TEST_ROOT) return;
      if (scroll) await evaluate(`${tab}.scrollIntoView({block:'center',behavior:'instant'})`);
      await sleep(180);
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_AI_PACKAGING_PROOF}-${name}.png`), Buffer.from(image.data, 'base64'));
    };
    const measure = () => evaluate(`(() => {
      const box = el => { if (!el) return null; const {top,right,bottom,left,height} = el.getBoundingClientRect(); return {top,right,bottom,left,y:top+height/2}; };
      return { storage: box(${select}), key: box(document.querySelector('[name=ai-key] + button')), badge: box(${badge}) };
    })()`);
    async function selectStorage(label: string) {
      const choice = `[...document.querySelectorAll('[role=option]')].find(o=>o.textContent.trim()===${JSON.stringify(label)})`;
      await wait(`!!${select} && !${select}.disabled`);
      await wait(`(()=>{const item=${choice}; if(item){item.click();return true;} if(${select}?.getAttribute('aria-expanded')==='false') ${select}.click();return false;})()`);
      await wait(`${select}?.textContent.trim()===${JSON.stringify(label)} && !${select}.disabled`);
    }
    await navigate(`${server.url}?project=sample`, `!!document.querySelector('[data-id=sample]')`);
    await evaluate(`document.querySelector('[data-id=sample]').click()`);
    await wait(`!!${tab} && !!window.__releaseAi`);
    assert.deepEqual(await evaluate(`[${dot},!!${badge}]`), [null,false], 'no warning while waiting for the first live answer');
    await evaluate(`window.__releaseAi(); window.__holdAiReads=null;`);
    await wait(`!!${select}`);
    await wait(`${dot}==='warning' && !!${badge}`);
    const relayTip = 'Turn on Packaged apps to use AI in built apps.', storageTip = 'Choose Cloudflare to use AI in built apps.';
    const tooltip = `document.querySelector('.ds-tooltip[role=tooltip]:popover-open')`;
    assert.deepEqual(await evaluate(`[${tab}.getAttribute('aria-description'),${tab}.getAttribute('data-tooltip'),${badge}.textContent,${badge}.getAttribute('data-ds-tooltip-title'),${badge}.tagName,${badge}.classList.contains('busy')]`), ['Local only',null,'Local only',relayTip,'SPAN',true]);
    await proof('relay-off');
    const cloud = await measure();
    assert.equal(cloud.badge.left, cloud.key.left);
    assert.equal(cloud.badge.y, cloud.storage.y);
    await evaluate(`${badge}.scrollIntoView({block:'center',behavior:'instant'})`);
    await sleep(200);
    const hover = (await measure()).badge;
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:hover.left+6, y:hover.y });
    await wait(`${tooltip}?.textContent===${JSON.stringify(relayTip)}`);
    assert.equal(await evaluate(`(()=>{const range=document.createRange();range.selectNodeContents(${tooltip});return range.getClientRects().length;})()`), 1);
    await proof('tooltip', false);
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:30, y:28 });
    await evaluate(`${select}.focus({preventScroll:true})`);
    await send('Input.dispatchKeyEvent', { type:'keyDown', key:'Tab', code:'Tab', windowsVirtualKeyCode:9 });
    await send('Input.dispatchKeyEvent', { type:'keyUp', key:'Tab', code:'Tab', windowsVirtualKeyCode:9 });
    assert.equal(await evaluate(`document.activeElement===${badge} && ${badge}.matches(':focus-visible')`), true);
    await evaluate(`${badge}.blur(); window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab'})); ${badge}.focus({preventScroll:true})`);
    await wait(`${tooltip}?.textContent===${JSON.stringify(relayTip)}`);
    // Every panel redraw makes the App card again, and the panel redraws at moments the test does not choose while it
    // finishes loading. A redraw it sends itself shows that the badge keeps keyboard focus and its tooltip through one.
    await wait(`document.body.hasAttribute('data-panel-loaded')`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    await evaluate(`window.__card = document.querySelector('.app-settings-card'); true`);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await wait(`!window.__card.isConnected && document.activeElement===${badge} && ${tooltip}?.textContent===${JSON.stringify(relayTip)}`);
    await evaluate(`${badge}.blur()`);
    await evaluate(`document.querySelector('[data-collapse=app]').click()`);
    await wait(`!!${badge} && ${tab}.closest('[role=tablist]').hidden`);
    await evaluate(`document.querySelector('[data-collapse=app]').click()`);
    await wait(`${dot}==='warning' && !${tab}.closest('[role=tablist]').hidden`);

    // Another view of this panel uses the actual Plugins > AI action and BroadcastChannel, not a synthetic event on Apps.
    await evaluate(`(async()=>{window.__samePage=42;
      const {workspace}=await fetch('/api/ping').then(r=>r.json());
      localStorage.setItem('panel.agents.storage:'+encodeURIComponent(workspace)+':bundled:agents','cloudflare');
      const frame=document.createElement('iframe'); frame.id='ai-plugins-tab';
      frame.style.cssText='position:fixed;left:-6000px;width:1280px;height:900px'; frame.src='/plugins/?plugin=bundled%3Aagents';document.body.append(frame);})()`);
    await wait(`!!${relay} && !${relay}.disabled`);
    await evaluate(`${relay}.click()`);
    await wait(`!${badge} && !${dot}`);
    assert.equal(await evaluate('window.__samePage'), 42);
    const configured = await measure();
    assert.deepEqual({ ...configured.storage, top: 0, bottom: 0, y: 0 }, { ...cloud.storage, top: 0, bottom: 0, y: 0 }, 'removing the label does not move the dropdown horizontally');
    assert.equal(configured.key.top - configured.storage.top, cloud.key.top - cloud.storage.top, 'no field shifts in its card');
    // Cloudflare startup/reachability does not remove a configured destination or cause a warning.
    await evaluate(`${pluginFrame}.contentWindow.__relayView={state:'starting',permissions:true,address:'https://relay.example.test'};
      ${pluginFrame}.contentWindow.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('focus'));`);
    await wait(`!!${plugin}.querySelector('[data-agents-relay=starting]')`);
    assert.deepEqual(await evaluate(`[${dot},!!${badge}]`), [null,false]);

    await selectStorage('This PC');
    await wait(`${dot}==='warning' && !!${badge}`);
    await proof('this-pc');
    // The badge goes under the dropdown once the AI group is 460 px wide or narrower. Apps stacks its list above the app's
    // cards below 758 px, so a window just under that leaves the card wide; at 480 px the stacked card is narrow.
    await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 900, deviceScaleFactor: 1, mobile: false });
    const narrow = await measure();
    assert.ok(narrow.badge.top >= narrow.storage.bottom && narrow.badge.left === narrow.storage.left, JSON.stringify(narrow));
    assert.equal(await evaluate(`getComputedStyle(${badge}).whiteSpace`), 'nowrap');
    await proof('narrow');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await selectStorage('Cloudflare');
    await wait(`!${dot} && !${badge}`);
    await evaluate(`${relay}.click()`);
    await wait(`!!${plugin}.querySelector('dialog[open]')`);
    await evaluate(`[...${plugin}.querySelectorAll('dialog[open] button')].find(button=>button.textContent.trim()==='Remove').click()`);
    await wait(`${dot}==='warning' && !!${badge}`);
    await selectStorage('This PC');
    await wait(`${badge}?.getAttribute('data-ds-tooltip-title')===${JSON.stringify(storageTip)}`);
    await selectStorage('Cloudflare');
    await wait(`${badge}?.getAttribute('data-ds-tooltip-title')===${JSON.stringify(relayTip)}`);
    await evaluate(`${on}.click()`);
    await wait(`!${dot} && !${badge} && !${on}.checked`);
    await evaluate(`document.querySelector('[data-id=second]').click()`);
    await wait(`document.querySelector('[data-id=second]').getAttribute('aria-current')==='true'`);
    assert.equal(await evaluate(`fetch('/api/projects/second/ai').then(r=>r.json()).then(view=>view.settings.enabled)`), true);
    assert.deepEqual(await evaluate(`[${dot}??null,!!${badge}]`), [null,false], 'a test project cannot be packaged or published');
  });
});

test('Cloudflare deletion refreshes Keys and App AI on focus and keeps a refused Replace in its dialog', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setLocaleOverride', { locale: 'en-US' });
    await send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 980, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__storageState={state:'ready'}; window.__linkAppAi=true; window.__seedModels=['model-a']; window.__seedDefaultModel='model-a';
      window.__aiSettings={enabled:true,storage:'cloudflare'};
      window.__seedKeys=['first','second'].map(id=>({id,name:id.toUpperCase(),tokensMonth:12,createdAt:'2026-12-27T11:30:00Z',testedAt:'2026-12-27T12:03:00Z'}));
      window.offerChanges=0; const channel=new BroadcastChannel('panel-ai-offers'); channel.onmessage=()=>offerChanges++;
      ` + STUB });
    const wait = async (js: string) => { for (let i=0; i<150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const keys = `document.querySelector('.settings-owner-heading [data-tab=keys]')`;
    const row = (id: string) => `document.querySelector('[data-agents-key-id="${id}"]')`;
    const proof = async (label: string) => {
      if (!process.env.XRB_AI_DELETE_PROOF || !process.env.XRB_TEST_ROOT) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_AI_DELETE_PROOF}-${label}.png`), Buffer.from(image.data, 'base64'));
    };
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await wait(`!!${keys} && !!${row('first')}`);
    await evaluate(`${keys}.click()`);
    assert.equal(await evaluate(`${row('first')}.querySelector('[data-one-line]').textContent`), 'Last tested Dec 27, 2026, 12:03 PM');
    assert.match(await evaluate(`${keys}.textContent`), /2/);
    await proof('two-keys');
    const before = await evaluate('offerChanges');
    await evaluate(`window.__missingCloudKeys=['first'];window.dispatchEvent(new Event('focus'));`);
    await wait(`!${row('first')} && ${keys}?.textContent.includes('1') && offerChanges>${before}`);
    assert.deepEqual(await evaluate(`fetch('/api/projects/sample/ai').then(r=>r.json()).then(view=>view.providers[0].keys.map(k=>k.id))`), ['second']);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-section] [role=alert]')`), false, 'quiet deletion does not show an error');
    await proof('one-key');
    await evaluate(`document.querySelector('[aria-label="Actions for SECOND"]').click()`);
    await evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(item=>item.textContent==='Replace').click()`);
    await wait(`!!document.querySelector('[data-agents-key-dialog][open]')`);
    await evaluate(`window.__missingCloudKeys.push('second');document.dispatchEvent(new Event('visibilitychange'));`);
    await wait(`!${keys}`);
    assert.ok(await evaluate(`document.querySelector('[data-agents-key-dialog][open] h3')?.textContent.includes('SECOND')`), 'an in-progress Replace is not turned into Add or dismissed');
    await evaluate(`(()=>{const input=document.querySelector('#agents-api-key');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'sk-good-fixture');input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-agents-key-dialog][open] button[type=submit]').click();})()`);
    await wait(`document.querySelector('[data-agents-key-dialog][open]')?.textContent.includes('This key was deleted. Add it again.')`);
    assert.equal(await evaluate(`document.querySelector('#agents-api-key').type`), 'password');
    assert.deepEqual(await evaluate(`fetch('/api/projects/sample/ai').then(r=>r.json()).then(view=>[view.available,view.providers])`), [false, []]);
    await proof('replace-deleted');
    await evaluate(`document.querySelector('[data-agents-key-dialog][open] [data-agents-close]').click()`);
    assert.equal(await evaluate(`!!document.querySelector('[name=defaultModel]')`), false, 'no default model selector without a usable key');
    assert.equal(await evaluate(`document.querySelector('[data-agents-add-key=example-ai] button').textContent`), 'Add key');
    await proof('no-keys');
  });
});

test('Settings > Agents adds a provider and saves a key only once the provider accepts it', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    assert.equal(await evaluate(`document.querySelector('[data-storage-state]').dataset.storageState`), 'signed-out');
    assert.equal(await evaluate(`!!document.querySelector('.plugin-symbol-emoji.ds-glyph-detail')`), true, 'the Agents row draws its glyph with detail');

    await evaluate(`[...document.querySelectorAll('[data-agents-storage] button')].find(b => b.textContent.trim() === 'Sign in').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const exampleAi = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Example AI'))`;
    await wait(`!!${exampleAi}`);
    assert.deepEqual(await evaluate(`(() => { const option = ${exampleAi}; return [option.getAttribute('aria-label') ?? option.textContent.trim(), option.parentElement.querySelectorAll('.ds-option-group, [role=separator]').length]; })()`), ['Example AI', 0]);
    await evaluate(`${exampleAi}.click()`);
    await wait(`!!document.querySelector('[data-agents-provider="example-ai"]')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-add-key="example-ai"]').dataset.keyCount`), '0');

    await evaluate(`[...document.querySelectorAll('[data-agents-add-key="example-ai"] button')].find(b => b.textContent.trim() === 'Add key').click()`);
    await wait(`!!document.querySelector('dialog[open][data-agents-key-dialog="example-ai"]')`);
    const eye = `document.querySelector('dialog[open] [aria-label="Show key"]')`, input = `document.querySelector('#agents-api-key')`;
    await evaluate(`${input}.focus()`);
    assert.deepEqual(await evaluate(`(() => {
      const field = ${input}, eye = ${eye}, a = field.getBoundingClientRect(), b = eye.getBoundingClientRect(), name = document.querySelector('[name="agents-key-name"]').getBoundingClientRect();
      return [a.width === name.width, b.right < a.right, Math.abs(a.top+a.height/2-b.top-b.height/2) < .1, parseFloat(getComputedStyle(field).paddingRight) > a.right-b.left, getComputedStyle(field.parentElement).outlineStyle];
    })()`), [true, true, true, true, 'none']);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.equal(await evaluate(`document.activeElement === ${eye} && getComputedStyle(${eye}).outlineWidth === '2px'`), true);
    await evaluate(`(() => { const field = ${input}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'sk-sample'); field.dispatchEvent(new Event('input',{bubbles:true})); field.focus(); field.setSelectionRange(3,5); ${eye}.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})); })()`);
    assert.deepEqual(await evaluate(`[${input}.type, document.activeElement === ${input}, ${input}.selectionStart, ${input}.selectionEnd]`), ['text', true, 3, 5]);
    await evaluate(`document.querySelector('[aria-label="Hide key"]').click()`);
    await evaluate(`(() => { const name = document.querySelector('[name="agents-key-name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(name, 'SHOWROOM_AI'); name.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const submit = async (key: string) => {
      await evaluate(`(() => { const input = document.querySelector('#agents-api-key'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, ${JSON.stringify(key)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Save').click()`);
    };
    await submit('sk-bad-0000');
    await wait(`/rejected this key/.test(document.querySelector('dialog[open]')?.textContent ?? '')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-add-key="example-ai"]').dataset.keyCount`), '0', 'a rejected key is not saved');
    await submit('sk-good-1234');
    await wait(`!document.querySelector('dialog[open]')`);
    assert.equal(await evaluate(`document.querySelector('tr[data-agents-key="example-ai"]').dataset.keyState`), 'saved');
    assert.deepEqual(await evaluate(`(() => { const provider = document.querySelector('[data-agents-provider="example-ai"]'); return [!!provider.querySelector('input[role=switch]:checked'), !!provider.querySelector('.item'), provider.querySelector('[data-agents-add-key] button').textContent]; })()`), [false, false, 'Add key']);
    assert.equal(await evaluate(`document.documentElement.outerHTML.includes('sk-good-1234') || JSON.stringify(localStorage).includes('sk-good') || [...document.querySelectorAll('input')].some(i => i.value.includes('sk-good'))`), false, 'the typed key is not left in the page or storage');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-agents-keys] table thead th')].map(th => th.textContent.trim())`), ['Name', 'Provider', 'Date', 'Tokens', 'Status', 'Use', 'Actions']);
    assert.match(await evaluate(`document.querySelector('[data-agents-keys] table tbody').textContent`), /SHOWROOM_AI.*Last tested/);
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    assert.deepEqual(await evaluate(`(() => {const panel=document.querySelector('[data-agents-keys]');return [panel.querySelector('h2').textContent,panel.querySelector('table').getAttribute('aria-label')];})()`), ['Cloudflare','Cloudflare saved keys']);
    const useKey = `document.querySelector('[aria-label="Use SHOWROOM_AI"]')`;
    assert.deepEqual(await evaluate(`[${useKey}.checked, ${useKey}.closest('td').nextElementSibling.querySelector('button').getAttribute('aria-label')]`), [true, 'Actions for SHOWROOM_AI']);
    await evaluate(`${useKey}.click()`);
    await wait(`document.querySelector('[data-agents-key]').dataset.keyState === 'off'`);
    assert.deepEqual(await evaluate(`[${useKey}.checked, ${useKey}.closest('td').previousElementSibling.textContent]`), [false, 'Off']);
    assert.deepEqual(await evaluate(`window.__calls.find(c => c.action === 'key/update').body`), { id: 'example-ai', keyId: 'k00000001', enabled: false, storage: 'cloudflare' });
    await evaluate(`${useKey}.click()`);
    await wait(`document.querySelector('[data-agents-key]').dataset.keyState === 'saved'`);
    const action = async (label: string) => {
      await evaluate(`document.querySelector('[aria-label="Actions for SHOWROOM_AI"]').click()`);
      await evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === ${JSON.stringify(label)}).click()`);
    };
    await action('Replace');
    assert.equal(await evaluate(`!!document.querySelector('dialog[open] [name="agents-key-name"]')`), false);
    await evaluate(`document.querySelector('dialog[open] [aria-label="Show key"]').click()`);
    assert.equal(await evaluate(`document.querySelector('dialog[open] [name="agents-key"]').type`), 'text');
    await evaluate(`document.querySelector('dialog[open] [data-agents-close]').click()`);
    await action('Delete');
    assert.equal(await evaluate(`document.querySelector('dialog[open] h3').textContent`), 'Delete “SHOWROOM_AI”');
    assert.equal(await evaluate(`!!document.querySelector('dialog[open] input')`), false);
    await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Cancel').click()`);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'key/remove')`), false);
    await chooseStore(evaluate, 'this-pc');
    assert.equal(await evaluate(`!!document.querySelector('dialog.ask[open], [data-agents-key]')`), false);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'storage/select')`), false, 'the picker sends no write');
    await chooseStore(evaluate, 'cloudflare');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-key]')`), true, 'switching does not remove a key or sign out');
    const calls = await evaluate(`window.__calls.filter(c => c.action === 'key/save')`);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call: { url: string }) => !call.url.includes('sk-')), 'a key travels in a body, never a URL');
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    await action('Delete');
    await evaluate(`document.querySelector('dialog[open] .danger-solid').click()`);
    await wait(`!document.querySelector('[data-agents-keys] table') && !!document.querySelector('[data-agents-provider="example-ai"]')`);

  });
});

// Intent: the captain's ask to add several keys so a specific provider key can serve a specific app, and the approved plan: every key is a row with its own actions, the first is the Provider default, and names never repeat.
test('Settings > Agents keeps several named keys for one provider, refuses a repeated name and deletes one of two', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`document.querySelector('[data-agents-storage="cloudflare"] .agents-storage-status button').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const exampleAi = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Example AI'))`;
    await wait(`!!${exampleAi}`);
    await evaluate(`${exampleAi}.click()`);
    await wait(`!!document.querySelector('[data-agents-add-key="example-ai"] button')`);
    const type = (selector: string, value: string) => evaluate(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const addKey = async (name: string, key: string) => {
      await evaluate(`document.querySelector('[data-agents-add-key="example-ai"] button').click()`);
      await wait(`!!document.querySelector('dialog[open][data-agents-key-dialog="example-ai"]')`);
      await type('[name="agents-key-name"]', name);
      await type('#agents-api-key', key);
    };
    const save = `[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Save')`;
    await addKey('SHOWROOM_AI', 'sk-good-1111');
    await evaluate(`${save}.click()`);
    await wait(`!document.querySelector('dialog[open]')`);

    await addKey('showroom_ai', 'sk-good-2222');
    await wait(`/Another saved key has this name/.test(document.querySelector('dialog[open]').textContent)`);
    assert.equal(await evaluate(`${save}.disabled`), true, 'a repeated name, in any case, cannot be saved');
    await type('[name="agents-key-name"]', 'LOBBY_AI');
    assert.equal(await evaluate(`${save}.disabled`), false);
    await evaluate(`${save}.click()`);
    await wait(`!document.querySelector('dialog[open]')`);
    assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'key/save').map(c => c.body.name)`), ['SHOWROOM_AI', 'LOBBY_AI'], 'the repeated name was never sent');

    const rows = `[...document.querySelectorAll('[data-agents-keys] table tbody tr')].map(row => [row.querySelector('th').textContent, row.dataset.agentsKeyId])`;
    const shown: string[][] = await evaluate(rows);
    assert.equal(shown.length, 2);
    assert.match(shown[0]![0]!, /^SHOWROOM_AI.*Provider default/);
    assert.match(shown[1]![0]!, /^LOBBY_AI/);
    assert.doesNotMatch(shown[1]![0]!, /Provider default/);
    assert.notEqual(shown[0]![1], shown[1]![1], 'each key has its own id');
    assert.equal(await evaluate(`document.querySelector('[data-agents-add-key="example-ai"]').dataset.keyCount`), '2');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-add-key="example-ai"] button:not(:disabled)')`), true, 'Add key stays with two keys saved');

    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click(); document.querySelector('[aria-label="Actions for SHOWROOM_AI"]').click()`);
    await evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === 'Delete').click()`);
    await wait(`!!document.querySelector('dialog[open] .danger-solid')`);
    assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`), /apps on Provider default move to “LOBBY_AI”/);
    await evaluate(`document.querySelector('dialog[open] .danger-solid').click()`);
    await wait(`document.querySelectorAll('[data-agents-keys] table tbody tr').length === 1`);
    assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'key/remove').map(c => c.body)`), [{ id: 'example-ai', keyId: shown[0]![1], storage: 'cloudflare' }]);
    const left: string[][] = await evaluate(rows);
    assert.deepEqual(left.map(([, id]) => id), [shown[1]![1]], 'the other key stays');
    assert.match(left[0]![0]!, /^LOBBY_AI/);
    assert.doesNotMatch(left[0]![0]!, /Provider default/, 'alone, it carries no Provider default note');
  });
});

// Intent: a bug found while planning several keys - a saved key's three-dot menu closed on the same click that opened it, so
// Test, Replace and Delete could not be reached with the mouse. Clicks here are real mouse presses, not element.click().
test('A saved key\'s three-dot menu stays open on the click that opens it, and its Test can be clicked', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__seedSavedKey = true;' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`[...document.querySelectorAll('[data-agents-storage] button')].find(b => b.textContent.trim() === 'Sign in').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    const press = async (element: string) => {
      const point = await evaluate(`(() => { const r = (${element}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    const menu = `document.querySelector('[aria-label="Actions for Example AI key"]').parentElement.querySelector('[role=menu]')`;
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    await press(`document.querySelector('[aria-label="Actions for Example AI key"]')`);
    await sleep(200);
    assert.equal(await evaluate(`${menu}.hidden`), false, 'the menu is still open after the click that opened it');
    assert.deepEqual(await evaluate(`[...${menu}.querySelectorAll('[role=menuitem]')].map(item => [item.textContent.trim(), item.getBoundingClientRect().height > 0])`),
      [['Test', true], ['Replace', true], ['Delete', true]]);
    await press(`[...${menu}.querySelectorAll('[role=menuitem]')].find(item => item.textContent.trim() === 'Test')`);
    await wait(`window.__calls.some(c => c.action === 'key/test')`);
    assert.deepEqual(await evaluate(`window.__calls.find(c => c.action === 'key/test').body`), { id: 'example-ai', keyId: 'default', storage: 'cloudflare' });
  });
});

// Intent: a late plugin read, a plugin's answer or a projects-changed event draws the Settings page again. That redraw used to
// rebuild the AI card and close a saved key's open menu under the pointer, so Test was lost when it landed between two clicks.
test('A Settings page redraw keeps a saved key\'s open menu open, and its Test can still be clicked', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__seedSavedKey = true;' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`[...document.querySelectorAll('[data-agents-storage] button')].find(b => b.textContent.trim() === 'Sign in').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    const press = async (element: string) => {
      const point = await evaluate(`(() => { const r = (${element}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    const menu = `document.querySelector('[aria-label="Actions for Example AI key"]').parentElement.querySelector('[role=menu]')`;
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    // The page redraws at moments the test does not choose while it finishes loading; this test sends its own redraw.
    await wait(`document.body.hasAttribute('data-panel-loaded')`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    await press(`document.querySelector('[aria-label="Actions for Example AI key"]')`);
    await wait(`${menu}.hidden === false`);
    // The sidebar gets the inventory even while the open menu holds the content redraw.
    const sidebar = `import('/state/panel-store.ts').then(({ panelStore }) => panelStore.settingsFilters.getSnapshot())`;
    await evaluate(`${sidebar}.then(snapshot => { window.__sidebar = snapshot; })`);
    const reads = await evaluate(`window.__calls.filter(c => c.action === 'state').length`);
    server.hub.send('projects-changed', {});
    await wait(`${sidebar}.then(snapshot => snapshot !== window.__sidebar)`);
    assert.equal(await evaluate(`${menu}.hidden`), false, 'the menu is still open after the page received the inventory');
    await press(`[...${menu}.querySelectorAll('[role=menuitem]')].find(item => item.textContent.trim() === 'Test')`);
    await wait(`window.__calls.some(c => c.action === 'key/test')`);
    assert.deepEqual(await evaluate(`window.__calls.find(c => c.action === 'key/test').body`), { id: 'example-ai', keyId: 'default', storage: 'cloudflare' });
    await wait(`window.__calls.filter(c => c.action === 'state').length > ${reads}`);
  });
});

test('Key dialog normalizes whitespace, masks a pending key and routes errors to their own field', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { state: 'ready' }; window.__seedProviderOff = true;` + STUB });
    const dialog = `document.querySelector('[data-agents-key-dialog][open]')`;
    const name = `${dialog}.querySelector('[name="agents-key-name"]')`, key = `${dialog}.querySelector('[name="agents-key"]')`;
    const submit = `${dialog}.querySelector('button[type="submit"]')`;
    const open = async () => { await evaluate(`document.querySelector('[data-agents-add-key] button').click()`); await wait(`!!${dialog}`); };
    const set = (input: string, value: string) => evaluate(`(e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true})); })(${input})`);
    const paste = (value: string) => evaluate(`(e => { const data = new DataTransfer(); data.setData('text/plain', ${JSON.stringify(value)}); e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data})); })(${name})`);
    const fieldState = () => evaluate(`[${name}.getAttribute('aria-invalid'), ${key}.getAttribute('aria-invalid'), document.activeElement === ${name} ? 'name' : document.activeElement === ${key} ? 'key' : 'other']`);
    await navigate(`${server.url}settings/?module=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await open();
    await set(name, 'xr-buildtests');
    await evaluate(`${name}.focus(); ${name}.setSelectionRange(8,8)`);
    await send('Input.insertText', { text: ' ' });
    assert.deepEqual(await evaluate(`[${name}.value, ${name}.selectionStart]`), ['xr-build-tests', 9]);
    await send('Input.insertText', { text: ' ' });
    assert.deepEqual(await evaluate(`[${name}.value, ${name}.selectionStart]`), ['xr-build-tests', 9], 'one dash for repeated typing in the middle');
    await send('Input.insertText', { text: '_' });
    assert.deepEqual(await evaluate(`[${name}.value, ${name}.selectionStart]`), ['xr-build-_tests', 10], 'an explicitly typed underscore stays');
    await evaluate(`${name}.select()`);
    await paste('  xr-build \t\n tests  ');
    assert.deepEqual(await evaluate(`[${name}.value, ${name}.selectionStart, ${name}.maxLength]`), ['xr-build-tests', 14, 100]);
    await set(key, 'sk-good-fixture');
    await set(name, 'xr-build?tests');
    assert.ok(await evaluate(`${name}.closest('.ds-field-label').textContent.includes('Use letters A–Z, numbers, - and _.') && ${submit}.disabled`));
    await evaluate(`${name}.select()`);
    await paste('x'.repeat(101));
    assert.ok(await evaluate(`${name}.closest('.ds-field-label').textContent.includes('up to 100 characters') && ${submit}.disabled`));
    await evaluate(`${name}.select()`);
    await paste('x'.repeat(100));
    assert.ok(await evaluate(`!${submit}.disabled`));
    await set(name, 'xr-build_tests');
    await evaluate(`${name}.focus(); ${name}.setSelectionRange(0,0)`);
    await send('Input.insertText', { text: ' ' });
    await evaluate(`${name}.setSelectionRange(${name}.value.length,${name}.value.length)`);
    await send('Input.insertText', { text: ' ' });
    assert.equal(await evaluate(`${name}.value`), '-xr-build_tests-');
    await evaluate(`document.querySelector('[aria-label="Show key"]').click()`);
    assert.equal(await evaluate(`${key}.type`), 'text');
    await evaluate(`window.__holdKeySave = new Promise(resolve => { window.__releaseKeySave = resolve; });
      window.__keySaveError = { field: 'name', problem: 'Cloudflare already has a secret with this name.' }; ${submit}.click();`);
    await wait(`${key}.disabled && ${submit}.getAttribute('aria-busy') === 'true'`);
    assert.equal(await evaluate(`window.__calls.findLast(call => call.action === 'key/save').body.name`), 'xr-build_tests', 'trim only whitespace-derived end dashes on save');
    assert.deepEqual(await evaluate(`[${key}.type, ${key}.value === 'sk-good-fixture']`), ['password', true]);
    await evaluate(`window.__releaseKeySave()`);
    await wait(`!${key}.disabled && document.activeElement === ${name}`);
    assert.deepEqual(await fieldState(), ['true', null, 'name']);
    assert.ok(await evaluate(`${name}.closest('.ds-field-label').textContent.includes('Cloudflare already has a secret with this name.') && ${key}.value === 'sk-good-fixture'`));
    await set(name, 'different');
    await evaluate(`window.__keySaveError = { field: 'key', problem: 'The provider rejected this key.' }; ${submit}.click()`);
    await wait(`!${key}.disabled && document.activeElement === ${key}`);
    assert.deepEqual(await fieldState(), [null, 'true', 'key']);
    assert.ok(await evaluate(`${key}.closest('.ds-field-label').textContent.includes('The provider rejected this key.')`));
    await set(name, 'available');
    assert.equal((await fieldState())[1], 'true', 'editing the name does not clear a key error');
    await set(key, 'sk-good-next');
    assert.equal((await fieldState())[1], null);
    await evaluate(`window.__keySaveError = { problem: 'The key works, but Cloudflare could not save it. Try again.' }; ${submit}.click()`);
    await wait(`${dialog}.querySelector('form > p[role="alert"]')?.textContent.includes('could not save')`);
    assert.deepEqual((await fieldState()).slice(0, 2), [null, null]);
    assert.deepEqual(await evaluate(`[${key}.type, ${key}.value === 'sk-good-next']`), ['password', true]);
    await evaluate(`window.__keySaveError = null; ${submit}.click()`);
    await wait(`!${dialog} && !!document.querySelector('[data-agents-key]')`);
    await open();
    assert.ok(await evaluate(`${key}.value === ''`));
    await set(key, 'sk-good-unsaved');
    await evaluate(`${dialog}.querySelector('[data-agents-close]').click()`);
    await wait(`!${dialog}`);
    await open();
    assert.ok(await evaluate(`${key}.value === ''`));
  });
});

test('Add and Replace keep the Save label and button positions while disabled without a spinner', options, async t => {
  const server = await fixture(t);
  for (const replace of [false, true]) await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { selected: 'this-pc', state: 'ready' }; window.__seedSavedKey = ${replace}; window.__seedProviderOff = true;` + STUB });
    const dialog = `document.querySelector('[data-agents-key-dialog][open]')`;
    const submit = `${dialog}.querySelector('[type=submit]')`;
    await navigate(`${server.url}settings/?module=bundled%3Aagents`, `!!document.querySelector('[data-agents-add-key] button')`);
    if (replace) {
      await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click(); document.querySelector('[aria-label="Actions for Example AI key"]').click()`);
      await wait(`[...document.querySelectorAll('[role=menuitem]')].some(item=>item.textContent==='Replace')`);
      await evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(item=>item.textContent==='Replace').click()`);
    } else await evaluate(`document.querySelector('[data-agents-add-key] button').click()`);
    await wait(`!!${dialog}`);
    assert.equal(await evaluate('document.activeElement?.name'), replace ? 'agents-key' : 'agents-key-name', 'real opening focuses the first editable field');
    if (!replace) {
      await send('Input.insertText', { text: 'SHOWROOM_AI' });
    }
    await evaluate(`${dialog}.querySelector('[name="agents-key"]').focus()`);
    await send('Input.insertText', { text: 'sk-good-fixture' });
    const measure = () => evaluate(`(async () => {
      await document.fonts.ready;
      const save = ${submit}, cancel = [...${dialog}.querySelectorAll('button')].find(b => b.textContent === 'Cancel');
      const r = document.createRange(); r.selectNodeContents(save);
      return { label: save.textContent, width: save.getBoundingClientRect().width, cancel: cancel.getBoundingClientRect().left,
        position: r.getBoundingClientRect().left - save.getBoundingClientRect().left };
    })()`);
    const before = await measure();
    await evaluate(`window.__holdKeySave = new Promise(resolve => { window.__releaseKeySave = resolve; }); window.__keySaveError = { problem:'Try again.' }; ${submit}.click();`);
    await wait(`${submit}.getAttribute('aria-busy') === 'true'`);
    assert.deepEqual(await measure(), before);
    assert.deepEqual(await evaluate(`[${submit}.disabled, getComputedStyle(${submit}, '::before').animationName, ${dialog}.querySelector('.ds-visually-hidden[role=status]').textContent,
      [...${dialog}.querySelectorAll('input, button[data-agents-close]')].every(e=>e.disabled)]`), [true, 'none', 'Saving', true]);
    await evaluate('window.__releaseKeySave()');
    await wait(`!${submit}.disabled`);
    assert.deepEqual(await measure(), before);
    assert.equal(before.label, 'Save');
  });
});

test('AI remembers only the storage view by workspace without a default flash or app change', options, async t => {
  const server = await fixture(t);
  const ping = await (await fetch(new URL('/api/ping', server.url))).json();
  const key = `panel.agents.storage:${encodeURIComponent(ping.workspace)}:bundled:agents`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB + `;(() => {
      window.__views = [];
      new MutationObserver(() => { const choice = document.querySelector('[data-agents-storage]')?.dataset.agentsStorage;
        if (choice && choice !== window.__views.at(-1)) window.__views.push(choice); }).observe(document, {subtree:true, childList:true, attributes:true});
      const blocked = sessionStorage.getItem('block-agent-storage');
      if (blocked) for (const name of ['getItem','setItem']) { const original = Storage.prototype[name]; Storage.prototype[name] = function(key, ...args) {
        if (key.startsWith('panel.agents.storage:')) throw new DOMException('Blocked', 'SecurityError'); return original.call(this,key,...args);
      }; }
      const fetchBefore = window.fetch;
      window.fetch = async (...args) => {
        const route = new URL(String(args[0]?.url ?? args[0]), location.href).pathname;
        if (route === '/api/ping' && sessionStorage.getItem('fake-workspace')) {
          const response = await fetchBefore(...args), ping = await response.json();
          return Response.json({ ...ping, workspace: sessionStorage.getItem('fake-workspace') });
        }
        return fetchBefore(...args);
      };
    })();` });
    const url = `${server.url}plugins/?plugin=bundled%3Aagents`, store = `document.querySelector('[data-agents-storage]')`;
    const opened = `${store}?.hasAttribute('data-storage-state')`;
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['this-pc']);
    await chooseStore(evaluate, 'cloudflare');
    assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(key)})`), 'cloudflare');
    assert.equal(await evaluate(`fetch('/api/projects/sample/ai').then(answer => answer.json()).then(app => app.settings.storage)`), 'this-pc');
    assert.deepEqual(await evaluate(`window.__calls.filter(call => call.action === 'ai/put' || call.action === 'storage/select')`), []);
    const signedOut = `${store}?.dataset.storageState === 'signed-out' && !![...${store}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Sign in')`;
    await wait(signedOut);
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['cloudflare']);
    assert.ok(await evaluate(signedOut));
    await evaluate(`document.querySelector('#plugin-nav [data-plugin]:not([data-plugin="bundled:agents"])').click()`);
    await wait(`!${store}`);
    await evaluate(`document.querySelector('#plugin-nav [data-plugin="bundled:agents"]').click()`);
    await wait(signedOut);
    assert.deepEqual(await evaluate('window.__views'), ['cloudflare']);
    await navigate(`${server.url}settings/?module=control-panel`, '!!document.querySelector("#panel-appearance")');
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['cloudflare']);
    assert.deepEqual(await evaluate(`window.__calls.filter(call => call.action === 'ai/put' || call.action === 'storage/select')`), []);
    // The same browser origin can later point at a different workspace; don't reuse its preference.
    await evaluate(`sessionStorage.setItem('fake-workspace','another workspace')`);
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['this-pc']);
    await evaluate(`sessionStorage.removeItem('fake-workspace'); localStorage.setItem(${JSON.stringify(key)},'unknown')`);
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['this-pc']);
    await evaluate(`sessionStorage.setItem('block-agent-storage','yes')`);
    await navigate(url, opened);
    assert.deepEqual(await evaluate('window.__views'), ['this-pc']);
    await chooseStore(evaluate, 'cloudflare');
    assert.ok(await evaluate(signedOut));
    assert.deepEqual(await evaluate(`window.__calls.filter(call => call.action === 'ai/put' || call.action === 'storage/select')`), []);
  });
});

test('AI tabs share the compact counted strip and remember Keys without jumping to an empty table', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i=0;i<180;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState={selected:'this-pc',state:'ready'}; window.__seedSavedKey=!sessionStorage.getItem('no-keys'); window.__seedKeyProblem='Fixture refusal';` + STUB });
    const url = `${server.url}plugins/?plugin=bundled%3Aagents`, heading = `document.querySelector('.settings-plugin-card .ds-card-heading')`;
    const tabs = `${heading}.querySelector('[role=tablist].ds-tabs-compact')`, tab = (name: string) => `${tabs}.querySelector('[data-tab=${name}]')`;
    const panel = (name: string) => `document.getElementById(${tab(name)}.getAttribute('aria-controls'))`;
    const height = () => evaluate(`${heading}.getBoundingClientRect().height`);
    await navigate(url, `!!${heading} && !!${tabs}`);
    const originalHeight = await height();
    const settingsInset = await evaluate(`${panel('settings')}.querySelector('h2').getBoundingClientRect().top-${heading}.getBoundingClientRect().bottom`);
    assert.deepEqual(await evaluate(`[${tab('keys')}.querySelector('.ds-tab-count').textContent, ${panel('keys')}.hidden, ${panel('settings')}.hidden]`), ['1',true,false]);
    assert.match(await evaluate(`${panel('settings')}.textContent`), /refused the saved keys/);
    await evaluate(`${tab('settings')}.focus()`);
    await send('Input.dispatchKeyEvent', { type:'rawKeyDown', key:'ArrowRight', code:'ArrowRight', windowsVirtualKeyCode:39 });
    await send('Input.dispatchKeyEvent', { type:'keyUp', key:'ArrowRight', code:'ArrowRight', windowsVirtualKeyCode:39 });
    assert.deepEqual(await evaluate(`[${panel('keys')}.hidden, ${panel('settings')}.hidden, document.activeElement===${tab('keys')}, ${panel('keys')}.querySelector('h3')?.textContent ?? null]`), [false,true,true,null]);
    assert.deepEqual(await evaluate(`(() => {const p=${panel('keys')}, title=p.querySelector('h2'), table=p.querySelector('table'), bounds=title.getBoundingClientRect();
      return [title.textContent,table.getAttribute('aria-label'),bounds.top-${heading}.getBoundingClientRect().bottom,table.getBoundingClientRect().top-bounds.bottom,!!p.querySelector('.ds-section-divider, .ds-help:not(table .ds-help)')];})()`), ['This PC','This PC saved keys',settingsInset,16,false]);
    await evaluate(`${panel('keys')}.querySelector('[role=switch]').click()`);
    await wait(`${panel('keys')}.querySelector('[data-key-state]').dataset.keyState === 'off'`);
    assert.equal(await evaluate(`${tab('keys')}.querySelector('.ds-tab-count').textContent`), '1', 'off keys still count');
    await navigate(url, `!!${heading} && !!${tabs} && !${panel('keys')}.hidden`);
    await evaluate(`${panel('keys')}.querySelector('button').click()`);
    await wait(`[...document.querySelectorAll('[role=menuitem]')].some(item=>item.textContent==='Delete')`);
    await evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(item=>item.textContent==='Delete').click()`);
    await evaluate(`document.querySelector('dialog[open] [data-confirm-ok]').click()`);
    await wait(`!${tabs} && !!document.querySelector('[data-agents-add-key] button')`);
    assert.equal(await height(), originalHeight, 'losing the final key does not change the header height');
    assert.equal(await evaluate(`${heading}.querySelector('h2').textContent`), 'Settings');
    await evaluate(`document.querySelector('[data-agents-add-key] button').click()`);
    await send('Input.insertText', {text:'NEW_KEY'});
    await evaluate(`document.querySelector('[name=agents-key]').focus()`);
    await send('Input.insertText', {text:'sk-good-fixture'});
    await evaluate(`document.querySelector('[data-agents-key-dialog] [type=submit]').click()`);
    await wait(`!!${tabs} && ${panel('keys')}.hidden`);
    assert.equal(await evaluate(`${tab('keys')}.querySelector('.ds-tab-count').textContent`), '1');
    await evaluate(`${tab('keys')}.click(); sessionStorage.setItem('no-keys','1');`);
    await navigate(url, `!!${heading} && !!document.querySelector('[data-agents-storage][data-storage-state]')`);
    assert.deepEqual(await evaluate(`[!!${tabs}, ${heading}.querySelector('h2').textContent]`), [false,'Settings']);
    assert.equal(await height(), originalHeight);
  });
});

test('This PC is picked by default, Providers is available and the picker has only the two real stores', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { selected: 'this-pc', state: 'ready', signInLabel: undefined };` + STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/?module=bundled%3Aagents`, `!!document.querySelector('[aria-label="Key storage"]:not(:disabled)')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-agents-section] h2')].map(h => h.textContent)`), ['Key storage', 'Providers']);
    assert.equal(await evaluate(`document.querySelector('[data-agents-section] .agents-storage-selection').children.length`), 1, 'This PC shows only the picker');
    const description = `document.querySelector('[data-agents-section] .settings-destination-title .ds-help').textContent`;
    const storageHelp = 'Choose where your provider keys are saved. This PC is for local testing; built apps can’t use it.';
    assert.equal(await evaluate(description), storageHelp);
    const storage = '[aria-label="Key storage"]';
    const open = () => evaluate(`document.querySelector('${storage}').click()`);
    const choices = () => evaluate(`[...document.querySelectorAll('[role="option"]')].map(o => [o.textContent.trim(), o.getAttribute('aria-selected'), o.disabled])`);
    const requests = () => evaluate(`window.__calls.filter(c => c.action === 'storage/select').map(c => c.body)`);
    const choose = (label: string) => evaluate(`[...document.querySelectorAll('[role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(label)})?.click()`);
    assert.equal(await evaluate(`document.querySelector('${storage}').textContent.trim()`), 'This PC');
    await open();
    assert.deepEqual(await choices(), [['This PC', 'true', false], ['Cloudflare', 'false', false]]);
    const sizes = await evaluate(`[...document.querySelectorAll('[aria-label="Key storage"],[aria-label="Add provider"]')].map(b => [b.offsetWidth, b.offsetHeight])`);
    assert.equal(sizes.length, 2);
    assert.deepEqual(sizes[0], sizes[1]);
    await choose('This PC');
    assert.deepEqual(await requests(), []);
    await open();
    await choose('Cloudflare');
    for (let turn = 0; turn < 100 && !await evaluate(`!!document.querySelector('[data-agents-storage="cloudflare"][data-storage-state] ${storage}:not(:disabled)')`); turn++) await sleep(20);
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Add provider"]')`), false);
    await open();
    assert.deepEqual(await choices(), [['This PC', 'false', false], ['Cloudflare', 'true', false]]);
    assert.equal(await evaluate(description), storageHelp);
    // Measured from each option's own edge: the list may widen to its longest label and move left to fit the window.
    const optionGeometry = () => evaluate(`[...document.querySelectorAll('[role=option] .ds-option-label')].map(e => e.getBoundingClientRect().x - e.closest('[role=option]').getBoundingClientRect().x)`);
    const signedOutGeometry = await optionGeometry();
    await choose('Cloudflare');
    assert.deepEqual(await requests(), []);
    assert.doesNotMatch(await evaluate(`document.querySelector('[data-agents-section]').textContent`), /Encrypted in your|Choose where to store provider keys/);
    const controls = `document.querySelector('.agents-storage-status')`;
    assert.equal(await evaluate(`${controls}.textContent.trim()`), 'Sign in', 'no signed-out pill or duplicate name');
    const picker = `document.querySelector('${storage}')`;
    assert.equal(await evaluate(`!!${picker}.querySelector('.ds-status-dot')`), false);
    const width = await evaluate(`${picker}.offsetWidth`);
    const rowGeometry = `(() => { const s = document.querySelector('${storage}').getBoundingClientRect(); const a = ${controls}.getBoundingClientRect();return [Math.round(a.x - s.right), a.y < s.bottom && a.bottom > s.top]; })()`;
    assert.deepEqual(await evaluate(rowGeometry), [8, true], 'actions sit directly after the picker');
    const account = 'Long test account name '.repeat(5).trim(), store = `Cloudflare (${account})`;
    await evaluate(`window.__signedInAccount = ${JSON.stringify(account)}; ${controls}.querySelector('button').click()`);
    for (let turn = 0; turn < 100 && !await evaluate(`!!document.querySelector('[data-storage-state="ready"]')`); turn++) await sleep(20);
    assert.equal(await evaluate(`${controls}.textContent.trim()`), 'Sign out');
    assert.deepEqual(await evaluate(rowGeometry), [8, true]);
    assert.deepEqual(await evaluate(`[${picker}.textContent.trim(), !!${picker}.querySelector('.ds-status-dot.ok'), ${picker}.offsetWidth,
      ${picker}.getAttribute('aria-description'), ${picker}.closest('.dropdown').dataset.dsTooltipTitle, ${picker}.scrollWidth > ${picker}.clientWidth,
      getComputedStyle(${picker}).textOverflow, !!document.querySelector('[data-storage-state]').nextElementSibling]`), [store, true, width, store + ', Signed in', store, true, 'ellipsis', false]);
    await open();
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role=option]')].map(o => [o.textContent.trim(), !!o.querySelector('.ds-status-dot.ok'), o.getAttribute('aria-label')])`),
      [['This PC', false, null], [store, true, store + ', Signed in']]);
    assert.deepEqual(await optionGeometry(), signedOutGeometry, 'text does not move when a dot appears');
    await open();
    await chooseStore(evaluate, 'this-pc');
    assert.deepEqual(await evaluate(`[${picker}.textContent.trim(), !!${picker}.querySelector('.ds-status-dot'), !!${controls}]`), ['This PC', false, false]);
    await open();
    assert.equal(await evaluate(`[...document.querySelectorAll('[role=option]')][1].querySelector('.ds-status-dot.ok') !== null`), true);
    await open();
    await chooseStore(evaluate, 'cloudflare');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(100);
    assert.equal(await evaluate(`(() => {const a = ${controls}.getBoundingClientRect(); const s = document.querySelector('.agents-storage-selection').getBoundingClientRect(); return a.left >= s.left && a.right <= s.right;})()`), true, 'compound actions fit the narrow row');
  });
});

test('A foreground storage read shows the Saving spinner but never mixes the visible stores', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { selected: 'this-pc', state: 'ready', signInLabel: undefined }; window.__seedSavedKey = true;
      window.__holdState = new Promise(resolve => { window.__releaseState = resolve; });` + STUB });
    const keyShown = () => evaluate(`!!document.querySelector('[data-agents-key]')`);
    const spinner = `document.querySelector('.settings-saving-slot .settings-saving')`;
    const picker = `document.querySelector('[name="agents-storage"]').closest('.dropdown').querySelector('.dropdown-btn')`;
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Add provider"]')`), false, 'no guessed provider sections before the reply');
    assert.equal(await keyShown(), false, 'no guessed key rows');
    await wait(`!!${spinner} && ${picker}.disabled`);
    assert.equal(await evaluate(`!!document.querySelector('.settings-owner-heading [aria-label="Refresh"]')`), false);
    await evaluate(`window.__releaseState()`);
    await wait(`!${picker}.disabled`);
    assert.equal(await keyShown(), true, 'default storage and keys arrive together');
    await wait(`!${spinner}`);
    await evaluate(`window.__holdStore = new Promise(resolve => { window.__releaseStore = resolve; }); ${picker}.click();
      [...document.querySelectorAll('[role=option]')].find(option => option.textContent === 'Cloudflare').click()`);
    await wait(`${picker}.disabled && !!${spinner}`);
    assert.equal(await keyShown(), false, 'never show local keys in the Cloudflare view');
    await evaluate(`window.__releaseStore()`);
    await wait(`!${picker}.disabled && ${picker}.textContent.trim() === 'Cloudflare'`);
    const sections = `[...document.querySelectorAll('[data-agents-section] h2')].map(h => h.textContent)`;
    assert.deepEqual(await evaluate(sections), ['Key storage']);
    assert.equal(await evaluate(`document.querySelector('.agents-storage-status')?.textContent.trim()`), 'Sign in');
    await evaluate(`document.querySelector('.agents-storage-status button').click()`);
    await wait(`!!document.querySelector('[data-storage-state="ready"]')`);
    assert.deepEqual(await evaluate(sections), ['Key storage', 'Providers']);
    assert.equal(await keyShown(), false, 'signing in does not copy local keys');
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click(); [...document.querySelectorAll('[role=option]')].find(o => o.textContent === 'Example AI').click()`);
    await wait(`!!document.querySelector('[data-agents-provider]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-provider]')`), true);
  });
});

test('The AI header shows delayed Saving for a write, not its quiet read, and a failed read offers Retry', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i=0;i<180;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__pluginRefusal='state'; window.__storageState={selected:'this-pc',state:'ready'}; window.__seedSavedKey=true;` + STUB });
    const slot = `document.querySelector('.settings-owner-heading .settings-saving-slot')`, spinner = `${slot}?.querySelector('.settings-saving')`;
    const retry = `[...document.querySelectorAll('[data-agents-section] button')].find(button=>button.textContent==='Retry')`;
    const position = () => evaluate(`(() => {const a=${slot}.getBoundingClientRect();return [a.left,a.width];})()`);
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!${slot} && !!${retry}`);
    assert.equal(await evaluate(`!!${spinner}`), false);
    await evaluate(`window.__pluginRefusal=null;window.__holdState=new Promise(r=>window.__releaseState=r);${retry}.click()`);
    await wait(`!!${spinner}`);
    await evaluate('window.__releaseState()');
    await wait(`!!document.querySelector('[data-tab=keys]')&&!${spinner}`);
    await evaluate(`document.querySelector('[data-tab=keys]').click()`);
    const initial = await position();
    await evaluate(`window.__holdAction='key/update';
      window.__actionRelease=new Promise(r=>window.__finishWrite=r);document.querySelector('[data-agents-key] [role=switch]').click()`);
    await wait(`!!${spinner}`);
    assert.deepEqual(await position(), initial);
    await evaluate(`window.__holdState=new Promise(r=>window.__releaseState=r);window.__finishWrite()`);
    await wait(`!${spinner} && document.querySelector('[data-agents-key]').dataset.keyState==='off' && window.__calls.filter(c=>c.action==='state').length>=3`);
    assert.equal(await evaluate(`document.querySelector('[data-tab=keys]').getAttribute('aria-selected')`), 'true');
    assert.deepEqual(await position(), initial);
    await evaluate('window.__releaseState()');
  });
});

// The plugin list reloads, and the plugin card is drawn again, after discovery and on later changes. A view that already
// holds its answer re-reads quietly then (the leftover of the 2026-12-25 steady AI tab fix); the reload is made here, not waited for.
test('Sign-in and relay poll reads never busy the AI header', options, async t => {
  const server = await fixture(t);
  for (const phase of ['signing-in','ready']) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState={state:${JSON.stringify(phase)}};window.__relayView=${phase === 'ready' ? "{state:'ready'}" : 'undefined'};` + STUB });
    const wait = async (js: string) => { for (let i=0;i<320;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const spinner = `!!document.querySelector('.settings-saving-slot .settings-saving')`;
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`window.__readsBefore=window.__calls.length; void (window.__holdState=new Promise(r=>window.__releaseState=r))`);
    await wait(`window.__calls.length > window.__readsBefore`);
    await sleep(330);
    assert.equal(await evaluate(spinner), false, 'a poll read');
    // The AI section stays through a redraw; the plugin's description is made again on each one.
    await evaluate(`window.__readsBefore=window.__calls.length; window.__described=document.querySelector('.plugin-description'); true`);
    await evaluate(`import('/features/plugins/plugin-manager.ts').then(manager => manager.loadManagedPlugins())`);
    await wait(`!!document.querySelector('.plugin-description') && document.querySelector('.plugin-description') !== window.__described && window.__calls.length > window.__readsBefore`);
    await sleep(330);
    assert.equal(await evaluate(spinner), false, 'the card drawn again after a plugin list reload');
    await evaluate('window.__releaseState()');
  });
});

test('Packaged apps needs Cloudflare, sign-in and a saved key unless its relay already exists', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const cases = [
      { storage: { selected: 'this-pc', state: 'ready' }, key: true },
      { storage: { selected: 'cloudflare', state: 'signed-out' }, key: true },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: false },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: true, offered: true },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: true, relay: 'ready', badge: 'Ready' },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: true, relay: 'starting' },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: true, relay: 'checking' },
      { storage: { selected: 'cloudflare', state: 'ready' }, key: true, relay: 'unreachable' },
      { storage: { selected: 'cloudflare', state: 'signed-out' }, key: false, relay: 'ready', badge: 'Ready' },
      { storage: { selected: 'cloudflare', state: 'signed-out' }, key: false, relay: 'unreachable' },
    ];
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const testCase = ${JSON.stringify(cases)}[Number(new URL(location.href).searchParams.get('fixture'))];
      window.__storageState = testCase.storage; window.__seedSavedKey = testCase.key;
      if (testCase.relay) window.__relayView = { state: testCase.relay };
      window.__holdState = new Promise(resolve => { window.__releaseState = resolve; });` + STUB });
    const section = `document.querySelector('[data-agents-relay]')`;
    const picker = `document.querySelector('[name="agents-storage"]').closest('.dropdown').querySelector('.dropdown-btn')`;
    let offPosition: number[] | undefined;
    const wait = async (js: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    for (const [id, sample] of cases.entries()) {
      await navigate(`${server.url}plugins/?plugin=bundled%3Aagents&fixture=${id}`, `!!document.querySelector('[data-agents-section]')`);
      assert.equal(await evaluate(`!!${section}`), false, 'no first-paint relay guess');
      await evaluate(`window.__releaseState()`);
      await wait(`!${picker}.disabled`);
      if (sample.storage.selected === 'cloudflare') await chooseStore(evaluate, 'cloudflare');
      const badge = `${section}?.querySelector('.state:not([aria-hidden=true])')`;
      const shape = `[${badge}?.textContent ?? null, ${section}?.querySelector('[role=switch]')?.disabled ?? null, ${section}?.classList.contains('ds-section-divider') ?? false]`;
      const expected = sample.relay || sample.offered ? [sample.badge ?? null, false, true] : [null, null, false];
      assert.deepEqual(await evaluate(shape), expected, JSON.stringify(sample));
      const location = () => evaluate(`(async () => {await document.fonts.ready;const a=${section}.querySelector('[role=switch]').getBoundingClientRect(),b=${section}.querySelector('.settings-destination-head').getBoundingClientRect();return [a.left-b.left,Math.round((a.top+a.height/2)-(b.top+b.height/2))];})()`);
      if (sample.relay && sample.storage.state === 'ready') assert.deepEqual(await location(), offPosition);
      if (sample.offered) {
        const toggle = `${section}.querySelector('[role=switch]')`;
        assert.deepEqual(await evaluate(`[${toggle}.getAttribute('aria-label'),${toggle}.checked,!!${badge}]`), ['Packaged apps relay', false, false]);
        offPosition = await location();
        await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click(); document.querySelector('[data-agents-key] button').click()`);
        await evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(button => button.textContent === 'Delete')?.click()`);
        await wait(`!!document.querySelector('dialog.ask[open]')`);
        await evaluate(`document.querySelector('dialog.ask[open] .danger-solid').click()`);
        await wait(`!${section}`);
      }
      assert.equal(await evaluate(`window.__calls.some(c => c.action === 'relay/remove')`), false);
    }
  });
});

test('Packaged apps stays on through a calm relay retry, recovers live and confirms Remove', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 980, deviceScaleFactor: 1, mobile: false });
    const starting = 'Cloudflare is starting the relay. This can take a few minutes.';
    const problem = 'The relay does not answer. XR Build keeps trying.';
    const hint = 'Choose Wait if you share the app: each new device shows a code until you allow it. Published pages always wait.';
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__storageState={state:'ready'}; window.__seedSavedKey=true;
      window.relayReady={state:'ready',permissions:true,address:'https://relay.example.test',values:{newDevices:'wait'},fields:[
        {key:'newDevices',label:'New devices',type:'select',hint:${JSON.stringify(hint)},options:[{value:'wait',label:'Wait for my approval'}]}
      ]}; window.__relayView={...relayReady,state:'starting',retryAfterMs:2500,problem:${JSON.stringify(starting)}};
      ` + STUB });
    const relay = `document.querySelector('[data-agents-relay]')`;
    const wait = async (js: string) => { for (let i=0; i<270; i++) { if (await evaluate(js)) return; await sleep(30); } assert.fail(js); };
    const proof = async (label: string) => {
      if (!process.env.XRB_RELAY_HEALTH_PROOF || !process.env.XRB_TEST_ROOT) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_RELAY_HEALTH_PROOF}-${label}.png`), Buffer.from(image.data, 'base64'));
    };
    const header = `({badge:${relay}.querySelector('.state')?.textContent??null,on:${relay}.querySelector('[role=switch]').checked,right:${relay}.getBoundingClientRect().right-${relay}.querySelector('[role=switch]').getBoundingClientRect().right})`;
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    await wait(`${relay}?.dataset.agentsRelay==='starting'`);
    const cold = await evaluate(header);
    assert.deepEqual(cold, { badge: null, on: true, right: cold.right });
    assert.equal(await evaluate(`${relay}.querySelector('p[role=status]')?.textContent`), starting);
    assert.equal(await evaluate(`!!${relay}.querySelector('[role=alert]')`), false);
    await proof('starting');
    await evaluate(`window.__relayView=relayReady`);
    await wait(`${relay}?.dataset.agentsRelay==='ready'`);
    assert.deepEqual(await evaluate(header), { ...cold, badge: 'Ready' });
    assert.ok(await evaluate(`${relay}.textContent.includes(${JSON.stringify(hint)})`));
    await proof('ready');
    await evaluate(`window.__relayView={...relayReady,state:'unreachable',retryAfterMs:2500,problem:${JSON.stringify(problem)}}`);
    await wait(`${relay}?.dataset.agentsRelay==='unreachable'`);
    assert.deepEqual(await evaluate(header), cold);
    assert.equal(await evaluate(`${relay}.querySelector('[role=alert]').textContent`), problem);
    assert.equal(await evaluate(`/Not answering|answered 404/.test(${relay}.textContent)`), false);
    await proof('unreachable');
    await evaluate(`window.__relayView=relayReady`);
    await wait(`${relay}?.dataset.agentsRelay==='ready'`);
    assert.equal(await evaluate(`!!${relay}.querySelector('[role=alert]')`), false);
    await evaluate(`${relay}.querySelector('[role=switch]').click()`);
    await wait(`!!document.querySelector('dialog[open] [data-ask-ok]') || !!document.querySelector('dialog[open] .danger-solid')`);
    assert.deepEqual(await evaluate(`(()=>{const d=document.querySelector('dialog[open]'),buttons=[...d.querySelectorAll('.ds-dialog-actions button')];return [d.querySelector('h3').textContent, buttons.map(b=>b.textContent.trim()), buttons[0].getBoundingClientRect().width-buttons[1].getBoundingClientRect().width]})()`), ['Remove the relay?', ['Cancel','Remove'], 0]);
    await proof('remove');
  });
});

test('Cloudflare signing-in and unavailable actions stay beside the storage picker with details below', options, async t => {
  const server = await fixture(t);
  for (const storage of [{ state: 'signing-in', signInUrl: 'https://example.test/sign-in' }, { state: 'unavailable', problem: 'Storage fixture unavailable.' }]) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.open = () => null; window.__storageState = ${JSON.stringify(storage)};` + STUB });
    const row = `document.querySelector('.agents-storage-selection')`;
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!${row}`);
    await chooseStore(evaluate, 'cloudflare');
    assert.equal(await evaluate(`document.querySelectorAll('[data-agents-section] .ds-section-divider').length`), 0);
    const contents = await evaluate(`[${row}.querySelector('.agents-storage-status').textContent.trim(), ${row}.querySelector('.agents-storage-status button').disabled, ${row}.nextElementSibling?.textContent ?? null]`);
    if (storage.state === 'signing-in') {
      assert.deepEqual(contents, ['AuthorizeCancel', false, null]);
      await evaluate(`${row}.querySelector('[data-storage-action=cancel]').click()`);
      assert.deepEqual(await evaluate(`[window.__calls.some(c => c.action === 'storage/cancel-sign-in'),window.__calls.some(c => c.action === 'storage/sign-out')]`), [true,false]);
    } else assert.deepEqual(contents, ['UnavailableSign in', true, storage.problem]);
  });
});

test('Cloudflare opens from the click and only navigates a reserved tab; Authorize is the fallback', options, async t => {
  const server = await fixture(t);
  const providerPage = 'http://127.0.0.1:48927/stand-in-authorize';
  for (const sample of ['sign-in','blocked','cancel','failure','relay']) await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i=0;i<320;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const sample=${JSON.stringify(sample)};
      window.__storageState={state:sample==='relay'?'ready':'signed-out'}; window.__seedSavedKey=sample==='relay';
      window.__holdOauth=true;window.__oauthFails=sample==='failure';window.__tabEvents=[];
      if (sessionStorage.getItem('reload-oauth')) {window.__storageState={state:'signing-in',signInUrl:${JSON.stringify(providerPage)}};}
      document.addEventListener('click',()=>{window.__clickInProgress=true;queueMicrotask(()=>window.__clickInProgress=false);},true);
      window.open=(url,target,features)=>{
        __tabEvents.push({kind:'open',url,target,features:features??null,duringClick:!!window.__clickInProgress,calls:window.__calls.length});
        if (sample==='blocked'||url!=='about:blank')return null;
        const tab={opener:window,closed:false,close(){this.closed=true;__tabEvents.push({kind:'close'});}};
        tab.document={body:{append(){}},createElement(){return {click(){__tabEvents.push({kind:'navigate',href:this.href,policy:this.referrerPolicy,rel:this.rel,opener:!!tab.opener});}};}};
        return tab;
      };
    })();` + STUB });
    const url=`${server.url}plugins/?plugin=bundled%3Aagents`;
    const button = (action: string) => sample === 'relay' && action === 'authorize'
      ? `document.querySelector('[data-relay-authorization] button.primary')`
      : `document.querySelector('[data-storage-action=${action}]')`;
    await navigate(url, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate,'cloudflare');
    const action = sample==='relay' ? 'relay/authorize' : 'storage/sign-in';
    if (sample==='relay') {
      await evaluate(`document.querySelector('[aria-label="Packaged apps relay"]').click()`);
      await wait(`!!document.querySelector('dialog[open] [data-confirm-ok]')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog[open] .ds-dialog-actions button')].map(b=>[b.textContent,b.classList.contains('primary')])`), [['Cancel',false],['Allow',true]]);
      assert.match(await evaluate(`document.querySelector('dialog[open] .ds-dialog-description').textContent`), /Free for light use; heavier use is about \$5 a month\.\n\nOn the Cloudflare page, turn on this permission, then click Authorize\./);
      assert.equal(await evaluate(`document.querySelector('dialog[open] [role=img]').getAttribute('aria-label')`), 'On the Cloudflare page the switch Account API Tokens Write is on');
      await evaluate(`document.querySelector('dialog[open] [data-confirm-cancel]').click()`);
      assert.deepEqual(await evaluate(`[window.__tabEvents.length,window.__calls.some(c=>c.action==='relay/authorize'),document.querySelector('[data-agents-storage]').dataset.storageState,document.querySelector('[aria-label="Packaged apps relay"]').checked]`), [0,false,'ready',false]);
      await evaluate(`document.querySelector('[aria-label="Packaged apps relay"]').click(); document.querySelector('dialog[open] [data-confirm-ok]').click()`);
    } else await evaluate(`${button('sign-in')}.focus(); ${button('sign-in')}.click()`);
    await wait(`window.__calls.some(c=>c.action===${JSON.stringify(action)})`);
    assert.deepEqual(await evaluate(`(() => {const e=window.__tabEvents[0];return [e.kind,e.url,e.duringClick,e.calls===window.__calls.findIndex(c=>c.action===${JSON.stringify(action)})];})()`), ['open','about:blank',true,true]);
    if (sample==='failure') {
      await wait(`window.__tabEvents.some(e=>e.kind==='close') && !${button('sign-in')}.disabled`);
      assert.equal(await evaluate(`!!${button('authorize')}`),false);
      return;
    }
    await wait(`!!${button('authorize')} && ${button('authorize')}.disabled`);
    assert.equal(await evaluate(`document.querySelector('${sample==='relay'?'[data-relay-authorization]':'.agents-storage-status'}').textContent`),'AuthorizeCancel');
    if (sample==='cancel') {
      await evaluate(`${button('cancel')}.click()`);
      await wait(`!!${button('sign-in')} && window.__tabEvents.some(e=>e.kind==='close')`);
      assert.equal(await evaluate(`window.__tabEvents.some(e=>e.kind==='navigate')`),false);
      return;
    }
    await evaluate(`window.__oauthUrl=${JSON.stringify(providerPage)}`);
    await wait(`!${button('authorize')}.disabled`);
    if (sample==='sign-in') assert.equal(await evaluate(`document.activeElement===${button('authorize')}`),true);
    if (sample!=='blocked') assert.deepEqual(await evaluate(`window.__tabEvents.find(e=>e.kind==='navigate')`),{kind:'navigate',href:providerPage,policy:'no-referrer',rel:'noopener noreferrer',opener:false});
    else assert.equal(await evaluate(`window.__tabEvents.some(e=>e.kind==='navigate')`),false);
    await evaluate(`${button('authorize')}.focus();${button('authorize')}.click();${button('authorize')}.click()`);
    const retry = {kind:'open',url:providerPage,target:'_blank',features:'noopener,noreferrer',duringClick:true};
    assert.deepEqual(await evaluate(`window.__tabEvents.slice(-2).map(({calls,...event})=>event)`),[retry,retry]);
    if (sample==='sign-in') {
      await evaluate('window.__finishOauth=true');
      await wait(`!!${button('sign-out')} && document.activeElement===${button('sign-out')}`);
    }
    if (sample==='relay') return;
    await evaluate(`sessionStorage.setItem('reload-oauth','1')`);
    await navigate(url, `!!${button('authorize')} && !${button('authorize')}.disabled`);
    assert.deepEqual(await evaluate('window.__tabEvents'),[],'loading an existing pending flow never opens a tab');
  });
});

test('Packaged apps asks only once and reflects setup started by the service', options, async t => {
  const server = await fixture(t);
  // One browser serves every sample: each sample loads the page fresh, with its own init script, and removes that script
  // and the page's storage afterwards, so no sample sees another's state. Each sample starts a Chrome of its own otherwise.
  await withBrowser(async ({ navigate, evaluate, send }) => {
  for (const sample of ['success','cancel','sign-out','failure','ordinary','left','already','setup-fails','invalid-scope']) {
    const wait = async (js: string) => { for (let i=0;i<320;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(`${sample}: ${js}`); };
    const init = await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.open=()=>null;window.__holdOauth=true;
      window.__storageState={state:${JSON.stringify(sample==='ordinary'?'signed-out':'ready')},account:'Studio'};window.__seedSavedKey=true;
      if (${sample==='already'}) window.__relayView={state:'not-set-up',permissions:true};` + STUB });
    const url=`${server.url}plugins/?plugin=bundled%3Aagents`, relay=`document.querySelector('[aria-label="Packaged apps relay"]')`;
    await navigate(url, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate,'cloudflare');
    if (sample==='ordinary') await evaluate(`document.querySelector('[data-storage-action=sign-in]').click(); window.__finishOauth='granted'`);
    else {
      assert.match(await evaluate(`document.querySelector('[data-agents-relay] .ds-help').textContent`), /Free for light use; heavier use is about \$5 a month/);
      if (sample==='already') await evaluate(`window.__holdAction='relay/setup'; window.__actionRelease=new Promise(r=>window.__releaseRelay=r); ${relay}.click()`);
      else {
        await evaluate(`${relay}.click()`);
        assert.match(await evaluate(`document.querySelector('dialog[open] .ds-dialog-description').textContent`), /small Worker.*\$5 a month/);
        await evaluate(`document.querySelector('dialog[open] [data-confirm-ok]').click()`);
        await wait(`!!document.querySelector('[data-relay-authorization]')`);
        assert.deepEqual(await evaluate(`[document.querySelector('[data-agents-storage]').dataset.storageState,
          document.querySelector('[data-storage-action=sign-out]').textContent, document.querySelector('[aria-label="Key storage"]').textContent,
          !!document.querySelector('[data-agents-provider]'),!!document.querySelector('.settings-owner-heading [data-tab=keys]'), !!${relay}]`), ['ready','Sign out','Cloudflare (Studio)',true,true,false]);
        assert.match(await evaluate(`document.querySelector('[data-agents-relay] .ds-help').textContent`), /turn on Account API Tokens Write, then click Authorize/);
      }
    }
    if (sample==='cancel') {
      await evaluate(`document.querySelector('[data-relay-authorization] button:last-child').click()`);
      await wait(`!!${relay} && !!document.querySelector('[data-storage-action=sign-out]')`);
      assert.deepEqual(await evaluate(`window.__calls.filter(c=>/cancel-authorize|sign-out/.test(c.action)).map(c=>c.action)`), ['relay/cancel-authorize']);
    } else if (sample==='sign-out') {
      await evaluate(`document.querySelector('[data-storage-action=sign-out]').click(); document.querySelector('dialog[open] [data-confirm-ok]').click()`);
      await wait(`!!document.querySelector('[data-storage-action=sign-in]') && !document.querySelector('[data-relay-authorization]')`);
    } else if (sample!=='already') {
      if(sample==='left') {
        await evaluate(`document.querySelector('#plugin-nav [data-plugin]:not([data-plugin="bundled:agents"])').click()`);
        await wait(`!document.querySelector('[data-agents-section]')`);
        await evaluate(`document.querySelector('#plugin-nav [data-plugin="bundled:agents"]').click()`);
        await wait(`!!document.querySelector('[data-relay-authorization]')`);
      }
      await evaluate(`window.__finishOauth=${JSON.stringify(sample==='failure'?'failed':sample==='invalid-scope'?'invalid-scope':'granted')}`);
      await wait(`!!document.querySelector('[data-storage-action=sign-out]') && !document.querySelector('[data-relay-authorization]')`);
    }
    if (sample==='invalid-scope') {
      assert.deepEqual(await evaluate(`[${relay}.checked,${relay}.disabled,document.querySelector('[data-agents-relay] p[role=alert]:not(.ds-notice-row)').textContent]`), [false,false,'Cloudflare does not know a permission XR Build asked for.']);
      assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='relay/authorize').length`),1);
      if (process.env.XRB_TEST_ROOT) {
        const png=await send('Page.captureScreenshot',{format:'png'});
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'126-after-invalid-scope.png'),Buffer.from(png.data,'base64'));
      }
    }
    const deployed = ['success','left','already','setup-fails'].includes(sample);
    if (deployed) {
      await wait(`${relay}?.checked && ${relay}.disabled && !!document.querySelector('.settings-saving')`);
      await evaluate(`window.__finishRelaySetup=${JSON.stringify(sample==='setup-fails'?'failed':'ready')}; window.__releaseRelay?.()`);
      await wait(`${relay} && !${relay}.disabled`);
      assert.equal(await evaluate(`${relay}.checked`),sample!=='setup-fails');
      if(sample==='setup-fails') {
        assert.equal(await evaluate(`document.querySelector('[data-agents-relay] p[role=alert]:not(.ds-notice-row)').textContent`), 'Cloudflare did not allow creating the relay. The sign-in is missing a Workers permission.');
        if (process.env.XRB_TEST_ROOT) {
          const png = await send('Page.captureScreenshot', { format: 'png' });
          await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, '125-after-upload-refused.png'), Buffer.from(png.data, 'base64'));
        }
      }
    }
    assert.equal(await evaluate(`window.__relayDeployments`),deployed?1:0,sample);
    assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`),false,'there is no second question');
    assert.deepEqual(await evaluate(`window.__calls.filter(c=>c.action==='relay/setup').map(c=>c.body.consent)`),sample==='already'?[true]:[]);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: init.identifier });
    await evaluate(`localStorage.clear();sessionStorage.clear()`);
  }
  });
});

// Intent: the standing direction to build panel UI from the patterns it already has, and the ask to go over the whole
// Agents page against them. A provider is a settings section like a publish destination: flush with the card's other
// sections under a divider, with no box of its own, and its fields show while its switch is on.
test('A provider without keys has a shared warning and Add key, with only trash in the heading', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { selected: 'this-pc', state: 'ready', signInLabel: undefined };` + STUB });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-storage-state]')`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const exampleAi = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Example AI'))`;
    await wait(`!!${exampleAi}`);
    await evaluate(`${exampleAi}.click()`);
    await wait(`!!document.querySelector('[data-agents-add-key="example-ai"]')`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const added = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.trim() === 'Example AI')`;
    assert.deepEqual(await evaluate(`(() => { const node = ${added}, probe = document.createElement('span'); probe.style.color = 'var(--ds-interactive)'; node.append(probe);
      const shape = [node.disabled, node.getAttribute('aria-selected'), getComputedStyle(node).color === getComputedStyle(probe).color,
        getComputedStyle(node,'::after').content !== 'none', Number(getComputedStyle(node).opacity) < 1, getComputedStyle(node).cursor]; probe.remove(); return shape; })()`), [true, 'true', false, true, true, 'default']);
    await evaluate(`${added}.dispatchEvent(new MouseEvent('click',{bubbles:true})); document.body.click()`);
    assert.equal(await evaluate(`window.__calls.filter(c => c.action === 'provider/add').length`), 1, 'an already-added provider cannot be added twice');
    const shape = await evaluate(`(() => {
      const box = element => { const r = element.getBoundingClientRect(), s = getComputedStyle(element); return { left: Math.round(r.left), width: Math.round(r.width), sides: [s.borderLeftWidth, s.borderRightWidth, s.borderBottomWidth], top: s.borderTopWidth, inset: s.paddingLeft }; };
      const provider = document.querySelector('[data-agents-provider="example-ai"]'), storage = document.querySelector('[name="agents-storage"]').closest('section');
      const item = provider.querySelector('[data-agents-add-key].item'), text = item.querySelector('.item-message');
      return { provider: box(provider), storage: box(storage), heading: provider.querySelector('h2').textContent, message: text.textContent,
        remove: [...provider.querySelectorAll('.settings-destination-head button[aria-label]')].map(b => b.getAttribute('aria-label')),
        toggle: !!provider.querySelector('input[role=switch]'), tone: item.classList.contains('tone-warn'), color: getComputedStyle(text).color,
        muted: getComputedStyle(storage.querySelector('.ds-help')).color, button: item.querySelector('.aside .value button.small').textContent };
    })()`);
    assert.deepEqual([shape.provider.left, shape.provider.width], [shape.storage.left, shape.storage.width], 'the provider section is as wide as Key storage and starts at the same edge');
    assert.deepEqual([shape.provider.sides, shape.provider.inset], [['0px', '0px', '0px'], '0px'], 'it has no box of its own');
    assert.equal(shape.provider.top, '1px', 'a divider separates it from the section above');
    assert.deepEqual([shape.heading, shape.message, shape.remove], ['Example AI', 'Add a key to use Example AI.', ['Remove Example AI']]);
    assert.deepEqual([shape.toggle, shape.tone, shape.button], [false, true, 'Add key']);
    assert.equal(shape.color, shape.muted);
    assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'provider/update')`), []);
    const measure = () => evaluate(`(async () => {
      await document.fonts.ready;
      const p = document.querySelector('[data-agents-provider="example-ai"]'), title = p.querySelector('h2'), head = title.closest('.settings-destination-head');
      const trash = head.querySelector('button'), next = p.querySelector('[data-agents-add-key]');
      const paper = document.createElement('canvas').getContext('2d');
      const ink = e => {
        const style = getComputedStyle(e), probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; e.append(probe);
        const baseline = probe.getBoundingClientRect().top; probe.remove();
        paper.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        const text = paper.measureText(e.textContent.trim().toUpperCase());
        return [baseline - text.actualBoundingBoxAscent, baseline + text.actualBoundingBoxDescent];
      };
      const titleInk = ink(title), a = trash.getBoundingClientRect(), h = head.getBoundingClientRect();
      const label = p.querySelector('[name=defaultModel]')?.closest('.ds-field-label').firstElementChild;
      const nextTop = (label ?? (next.matches('.item') ? next : next.querySelector('button'))).getBoundingClientRect().top;
      const storage = document.querySelector('[data-agents-storage]').closest('section'), providers = storage.nextElementSibling;
      const inset = (section, heading) => ink(heading)[0] - section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).borderTopWidth);
      const refreshRect = document.querySelector('.settings-saving-slot').getBoundingClientRect();
      return { inkGap: nextTop - titleInk[1], titleTop: inset(p, title), providersTitle: inset(providers, providers.querySelector('h2')),
        keyStorageTitle: inset(storage, storage.querySelector('h2')), headHeight: h.height, button: [a.width, a.height],
        centered: Math.abs(h.top+h.height/2-a.top-a.height/2), clear: nextTop >= a.bottom, refreshClear: refreshRect.bottom <= storage.getBoundingClientRect().top };
    })()`);
    const without = await measure();
    const form = `document.querySelector('[data-agents-key-dialog][open]')`;
    await evaluate(`document.querySelector('[data-agents-add-key] button').click()`);
    await wait(`!!${form}`);
    await evaluate(`${form}.querySelector('[name="agents-key-name"]').focus()`);
    await send('Input.insertText', { text: 'SHOWROOM_AI' });
    await evaluate(`${form}.querySelector('[name="agents-key"]').focus()`);
    await send('Input.insertText', { text: 'sk-good-fixture' });
    await evaluate(`${form}.querySelector('[type=submit]').click()`);
    await wait(`!${form} && !!document.querySelector('[data-agents-key]')`);
    const withKey = await measure();
    t.diagnostic(`Provider visible gap: no key ${without.inkGap}px; saved ${withKey.inkGap}px`);
    t.diagnostic(`Provider heading inset ${without.titleTop}px; Providers ${without.providersTitle}px; Key storage ${without.keyStorageTitle}px`);
    assert.deepEqual(withKey, without, 'saving a key does not move or resize the title, action or gap');
    assert.ok(Math.abs(withKey.inkGap - 16) <= 1, JSON.stringify(withKey));
    assert.ok(Math.abs(withKey.titleTop - withKey.providersTitle) <= 1);
    assert.deepEqual(withKey.button, [28, 28]);
    assert.ok(withKey.headHeight < 28 && withKey.centered <= .1 && withKey.clear && withKey.refreshClear);
    const modelRow = `document.querySelector('[name=defaultModel]').closest('.ds-select-action-row')`;
    const geometry = () => evaluate(`(() => {
      const row = ${modelRow}, select = row.querySelector('.dropdown-btn').getBoundingClientRect(), add = row.querySelector('[data-agents-add-key] button').getBoundingClientRect(), storage = document.querySelector('.agents-storage-selection');
      const field = row.closest('.ds-field-label');
      return { next: add.left-select.right, dy: add.top+add.height/2-select.top-select.height/2, wraps: add.top >= select.bottom,
        gap: getComputedStyle(row).columnGap, storageGap: getComputedStyle(storage).columnGap, hintBelow: field.querySelector('.ds-help').getBoundingClientRect().top >= row.getBoundingClientRect().bottom,
        imageBelow: document.querySelector('[name=imageModel]').closest('.ds-field-label').getBoundingClientRect().top >= field.getBoundingClientRect().bottom };
    })()`);
    const { dy, ...layout } = await geometry();
    assert.ok(Math.abs(dy) < .02, `the button and dropdown centers differ by ${dy}px`);
    assert.deepEqual(layout, { next:8, wraps:false, gap:'8px', storageGap:'8px', hintBelow:true, imageBelow:true });
    await evaluate(`document.querySelector('.settings-plugin-card').style.width='236px'`);
    assert.equal((await geometry()).wraps, true);
  });
});

test('Builds delete, Unpublish and provider removal use the same danger colors', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    const move = (x: number, y: number) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    const element = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
    const color = (selector: string) => `(e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, getComputedStyle(e.querySelector('svg')).color]; })(${element(selector)})`;
    const danger = `(() => { const e = document.createElement('span'); e.style.color = 'var(--ds-error)'; e.style.backgroundColor = 'var(--ds-error-subtle)';
      document.body.append(e); const { color, backgroundColor } = getComputedStyle(e); e.remove(); return [color, backgroundColor, color]; })()`;
    async function hover(selector: string) {
      const button = element(selector);
      await evaluate(`${button}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      const { x, y } = await evaluate(`(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))(${button}.getBoundingClientRect())`);
      await move(x, y);
      await wait(`${button}.matches(':hover')`);
    }
    const results = [];
    for (const [state, selector] of [['build', '[aria-label="Delete package"]'], ['publish', '.publication-live-unpublish']]) {
      await navigate(`${server.url}gallery/fixtures/workflow-card.html?state=${state}`, `!!${element(selector)}`);
      await move(1, 1);
      assert.notDeepEqual(await evaluate(color(selector)), await evaluate(danger), `${state} is neutral at rest`);
      await hover(selector);
      await sleep(220); // Let the shared button transition settle.
      const hovered = await evaluate(color(selector));
      assert.deepEqual(hovered, await evaluate(danger), `${state} shows the danger colors`);
      results.push(hovered);
    }
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { selected: 'this-pc', state: 'ready' }; window.__seedProviderOff = true;` + STUB });
    const selector = '[aria-label="Remove Example AI"]';
    await navigate(`${server.url}settings/?module=bundled%3Aagents`, `!!${element(selector)}`);
    await move(1, 1);
    const idle = await evaluate(color(selector));
    await hover(selector);
    await wait(`JSON.stringify(${color(selector)}) === JSON.stringify(${danger})`);
    assert.deepEqual(results, [await evaluate(color(selector)), await evaluate(color(selector))]);
    await move(1, 1);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await wait(`${element(selector)}.matches(':focus-visible') && JSON.stringify(${color(selector)}) === JSON.stringify(${danger})`);
    await evaluate(`${element(selector)}.disabled = true`);
    await hover(selector);
    await wait(`JSON.stringify(${color(selector)}) === ${JSON.stringify(JSON.stringify(idle))}`);
  });
});

test('An off provider without keys stays manageable and a saved but unusable key shows a reason', options, async t => {
  const server = await fixture(t);
  const cases = [
    { __seedProviderOff: true, __storageState: { state: 'ready' }, notice: 'Add a key to use Example AI.', action: 'Add key' },
    { __seedSavedKey: true, __storageState: { selected: 'this-pc', state: 'unavailable', signInLabel: undefined }, notice: 'Key storage is unavailable. Example AI cannot use its keys.', action: null },
    { __seedSavedKey: true, __seedKeyProblem: 'Fixture test failed', __storageState: { state: 'ready' }, notice: 'Example AI refused the saved keys.', action: 'Add key' },
  ];
  for (const sample of cases) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.assign(window, ${JSON.stringify(sample)}); window.__seedProviderFields = [{ key: 'address', type: 'text', label: 'Address' }];` + STUB });
    const provider = `document.querySelector('[data-agents-provider="example-ai"]')`;
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    if (!('selected' in sample.__storageState) || sample.__storageState.selected !== 'this-pc') await chooseStore(evaluate, 'cloudflare');
    for (let turn = 0; turn < 150 && !await evaluate(`!!${provider}`); turn++) await sleep(20);
    assert.deepEqual(await evaluate(`[${provider}.querySelector('.item-message').textContent, ${provider}.querySelector('[data-agents-add-key] button')?.textContent ?? null,
      !!${provider}.querySelector('[aria-label="Remove Example AI"]'), !!${provider}.querySelector('[name="agents-field:address"]'), ${provider}.querySelectorAll('.item').length]`),
      [sample.notice, sample.action, true, true, 1]);
    const spacing = await evaluate(`(() => {
      const section = ${provider}, row = section.querySelector('.item'), head = section.querySelector('.settings-destination-head');
      const after = row.nextElementSibling;
      return [row.getBoundingClientRect().top - (row.previousElementSibling ?? head).getBoundingClientRect().bottom, after.getBoundingClientRect().top - row.getBoundingClientRect().bottom];
    })()`);
    t.diagnostic(`AI provider (${sample.notice}): ${JSON.stringify(spacing)} CSS px`);
    assert.deepEqual(spacing, [16, 16]);
    assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'provider/update')`), []);
  });
});

// Intent: the task's direction on stable UI - while data loads the normal controls stay drawn, only the affected ones are
// disabled and say Refreshing; no loading text or placeholder stands in for them.
test('While its first answer is on the way the page draws its dropdowns, disabled, saying Refreshing', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__holdState = new Promise(resolve => { window.__releaseState = resolve; });' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]') && window.__calls.some(c => c.action === 'state')`);
    const storageButton = `document.querySelector('[name="agents-storage"]').closest('.dropdown').querySelector('.dropdown-btn')`;
    assert.deepEqual(await evaluate(`[${storageButton}.textContent.trim(), ${storageButton}.disabled]`), ['This PC', true]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-agents-section] h2')].map(h => h.textContent)`), ['Key storage']);
    assert.equal(await evaluate(`/Loading|Reading/i.test(document.querySelector('[data-agents-section]').textContent)`), false);
    await evaluate(`window.__releaseState()`);
    await wait(`!!document.querySelector('[data-agents-storage="this-pc"][data-storage-state]')`);
    assert.deepEqual(await evaluate(`[${storageButton}.textContent.trim(), ${storageButton}.disabled]`), ['This PC', false]);
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Add provider"]')`), true);
  });
});

test('A provider shows its basic model or a disabled No chat model available field', options, async t => {
  const server = await fixture(t);
  for (const listed of [['model-a', 'model-b'], []]) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__seedSavedKey = true; window.__storageState = { state: 'ready' }; window.__seedModels = ${JSON.stringify(listed)}; window.__seedDefaultModel = ${JSON.stringify(listed[0] ?? '')};` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    assert.deepEqual(await evaluate(`(()=>{const b=document.querySelector('[name="defaultModel"] + button');return [b.textContent.trim(),b.disabled]})()`), listed.length ? ['model-a', false] : ['No chat model available', true]);
  });
});

test('The Cloudflare view hides signed-out keys and storage selection never prompts or sends a mutation', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__seedSavedKey = true;' + STUB });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-key], [aria-label="Add provider"]')`), false);
    await chooseStore(evaluate, 'this-pc');
    assert.equal(await evaluate(`!!document.querySelector('dialog.ask[open]')`), false);
    assert.deepEqual(await evaluate(`window.__calls.map(c => c.action).filter(action => action !== 'state')`), []);
  });
});

test('Cloudflare sign-out requires red confirmation with copy for saved keys and an empty account', options, async t => {
  const server = await fixture(t);
  for (const saved of [false, true]) await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { state: 'ready' }; window.__seedSavedKey = ${saved};` + STUB });
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await chooseStore(evaluate, 'cloudflare');
    const signOut = `document.querySelector('.agents-storage-status button')`, dialog = `document.querySelector('dialog.ask[open]')`;
    await evaluate(`${signOut}.click()`);
    await wait(`!!${dialog}`);
    assert.deepEqual(await evaluate(`[${dialog}.querySelector('h3').textContent, ${dialog}.querySelector('p').textContent, [...${dialog}.querySelectorAll('.ds-dialog-actions button')].map(b => [b.textContent, b.classList.contains('danger-solid')])]`),
      ['Sign out of Cloudflare?', saved ? 'Your keys stay in your Cloudflare account. Apps on this PC that use them stop working until you sign in again.' : 'You can sign in again at any time.', [['Cancel', false], ['Sign out', true]]]);
    await evaluate(`${dialog}.click(); ${dialog}.querySelector('[data-confirm-close]').click()`);
    await wait(`!${dialog}`);
    await evaluate(`${signOut}.click()`);
    await wait(`!!${dialog}`);
    await evaluate(`${dialog}.querySelector('[data-confirm-cancel]').click()`);
    await wait(`!${dialog}`);
    await evaluate(`${signOut}.click()`);
    await wait(`!!${dialog}`);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(`!${dialog}`);
    assert.equal(await evaluate(`window.__calls.filter(c => c.action === 'storage/sign-out').length`), 0);
    await evaluate(`${signOut}.click()`);
    await wait(`!!${dialog}`);
    await evaluate(`${dialog}.querySelector('.danger-solid').click()`);
    await wait(`${signOut}.textContent === 'Sign in'`);
    assert.equal(await evaluate(`window.__calls.filter(c => c.action === 'storage/sign-out').length`), 1);
  });
});

const aiSwitch = `document.querySelector('[name="ai-enabled"]')`;
const aiFields = `Array.from(document.querySelectorAll('[data-ai-section] .settings-grid [name^="ai-"]:not([name="ai-storage"])'), el => el.name)`;
const aiFieldNames = ['ai-provider', 'ai-key', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'];

// The switch belongs to the app, not the Runtime card whose settings are managed by Run presets.
test('The AI tab has one accessible switch in the active heading and saves without clearing fields', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiSettings = { provider: 'example-ai', key: 'k1a2b3c4d', model: 'model-b', maxTokens: 4096, callsPerMinute: 25 };` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!${aiSwitch}`);
    assert.deepEqual(await evaluate(`['.app-settings-card', '.component-settings-card'].map(card => !!document.querySelector(card + ' [data-ai-section]'))`), [true, false], 'AI is in the App card only');
    assert.deepEqual(await evaluate(aiFields), [], 'configured but off shows no fields');
    // Intent (captain): a switch shows the word for its state, On or Off, one word at a time.
    assert.deepEqual(await evaluate(`(() => { const s = ${aiSwitch}, row = s.closest('.ds-flex'); return [s.checked,
      s.getAttribute('aria-label'), s.parentElement.getAttribute('data-ds-tooltip-title'), s.parentElement.innerText.trim(),
      row.querySelector('h3').textContent, Math.round(row.getBoundingClientRect().right - row.querySelector('[data-ai-settings]').getBoundingClientRect().right),
      document.querySelectorAll('[name="ai-enabled"]').length]; })()`), [false, 'AI', 'Enable AI', 'Off', 'AI', 0, 1]);
    const setAccess = async (enabled: boolean, writes: number) => {
      await evaluate(`${aiSwitch}.click()`);
      await wait(`window.__calls.filter(c => c.action === 'ai/put').length === ${writes} && !document.querySelector('[data-ai-section]').hasAttribute('aria-busy')`);
      assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'ai/put').at(-1).body`),
        { settings: { enabled, storage: 'this-pc', provider: 'example-ai', key: 'k1a2b3c4d', model: 'model-b', maxTokens: 4096, callsPerMinute: 25 }, revision: writes });
      assert.deepEqual(await evaluate(aiFields), enabled ? aiFieldNames : []);
    };
    await setAccess(true, 1);
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    await wait(`!!${aiSwitch}?.closest('.ds-card-heading')`);
    assert.deepEqual(await evaluate(`[${aiSwitch}.parentElement.nextElementSibling.nextElementSibling.dataset.collapse, document.querySelectorAll('[name="ai-enabled"]').length]`), ['app', 1]);
    await evaluate(`document.querySelector('.app-section-tabs [data-tab]:not([data-tab="ai"])').click()`);
    await wait(`!${aiSwitch}`);
    await evaluate(`document.querySelector('.app-section-tabs [data-tab="ai"]').click()`);
    await wait(`!!${aiSwitch}?.closest('.ds-card-heading')`);
    await setAccess(false, 2);
    await setAccess(true, 3);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-ai-section] input[type="number"]'), el => el.value)`), ['4096', '25']);
  });
});

const dropdown = (name: string) => `document.querySelector('[name="${name}"]').closest('.dropdown').querySelector('.dropdown-btn')`;
// A read while the plugin services are away says nothing about whether the key still exists.
test('The AI switch keeps its name and updates the hovered action hint in both layouts', options, async t => {
  const server = await fixture(t);
  for (const tabbed of [true,false]) await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','${tabbed?'1':'0'}');`+STUB});
    await navigate(server.url,`!!${aiSwitch} && !${aiSwitch}.checked`);
    const at = await evaluate(`(async()=>{const s=${aiSwitch};s.scrollIntoView({block:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=${aiSwitch}.parentElement.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    const wait = async (js:string) => { for(let i=0;i<200;i++){if(await evaluate(js))return;await sleep(20)}
      assert.fail(`${js}; tabbed=${tabbed} ${JSON.stringify(await evaluate(`(()=>({at:${JSON.stringify(at)},pointer:document.elementFromPoint(${at.x},${at.y})?.outerHTML.slice(0,200),label:${aiSwitch}?.parentElement.outerHTML,scroll:[scrollX,scrollY]}))()`))}`);
    };
    await send('Input.dispatchMouseEvent',{ type:'mouseMoved',...at });
    const hint = `document.querySelector('.ds-tooltip[role="tooltip"]')`;
    await wait(`${hint}?.textContent==='Enable AI'`);
    const geometry = async (side: string) => {
      const shape = await evaluate(`(()=>{const sw=${aiSwitch}.parentElement,gear=document.querySelector('[data-ai-settings]'),collapse=document.querySelector('.app-settings-card .card-collapse');const [s,g,c]=[sw,gear,collapse].map(e=>e.getBoundingClientRect());const cy=r=>r.y+r.height/2;return {switchGap:g.left-s.right,switchCenter:cy(g)-cy(s),chevronGap:c.left-g.right,chevronCenter:cy(c)-cy(g)};})()`);
      assert.deepEqual([shape.switchGap,shape.switchCenter],[8,0]);
      if(tabbed)assert.deepEqual([shape.chevronGap,shape.chevronCenter],[8,0]);
      t.diagnostic(`${tabbed?'tabbed':'stacked'}/${side}: ${JSON.stringify(tabbed ? shape : {switchGap:shape.switchGap,switchCenter:shape.switchCenter})}`);
      if(process.env.XRB_TEST_ROOT){const png=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`111-after-${tabbed?'tabbed':'stacked'}-${side}.png`),Buffer.from(png.data,'base64'));}
    };
    await geometry('off');
    await send('Input.dispatchMouseEvent',{ type:'mousePressed',button:'left',clickCount:1,...at });
    await send('Input.dispatchMouseEvent',{ type:'mouseReleased',button:'left',clickCount:1,...at });
    await wait(`${hint}?.textContent==='Disable AI' && ${aiSwitch}.checked`);
    await geometry('on');
    assert.equal(await evaluate(`${aiSwitch}.getAttribute('aria-label')`),'AI');
    await evaluate(`window.__aiServicesAway=true`);
    for (let i=0;i<100 && !server.hub.size;i++) await sleep(20);
    server.hub.send('hands-in-use',{handsInUse:[]});
    await wait(`${aiSwitch}?.disabled && !${hint}`);
    assert.equal(await evaluate(`${aiSwitch}.parentElement.hasAttribute('data-ds-tooltip-title')`),false);
  });
});

test('The AI tab keeps known providers during reload, then hides and restores unconfigured app fields live', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiSettings = { enabled: true, maxTokens: 4096, callsPerMinute: 25 };` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('[data-ai-section]:not([aria-busy])')`);
    assert.deepEqual(await evaluate(aiFields), aiFieldNames);
    const steady = await evaluate(`document.querySelector('#app-section-ai').textContent`);
    // The host outlives every redraw: each change under it records what the AI panel showed then.
    await evaluate(`(() => {
      window.__aiSeen = [];
      new MutationObserver(() => { window.__aiSeen.push(document.querySelector('#app-section-ai')?.textContent ?? '(no AI panel)'); })
        .observe(document.querySelector('.settings-host'), { subtree: true, childList: true, characterData: true });
    })()`);
    const redraw = async () => {
      await evaluate(`document.querySelector('.app-settings-card').dataset.drawnBefore = ''`);
      server.hub.send('hands-in-use', { handsInUse: [] });
      await wait(`!!document.querySelector('.app-settings-card:not([data-drawn-before])')`);
    };
    // Two of the redraws read while the panel's plugin services are away.
    for (let count = 0; count < 5; count++) { await evaluate(`window.__aiServicesAway = ${count === 2 || count === 3}`); await redraw(); }
    assert.ok(await evaluate(`window.__aiAwayAnswers`) >= 1, 'a redraw read its answer while plugin services were away');
    // The last redraw reads an answer that did change. Reads answer in order, so once it shows, every earlier read has too.
    await evaluate(`window.__aiNoKey = true`);
    await redraw();
    await wait(`!!document.querySelector('#app-section-ai .settings-ai-unconfigured')`);
    const changed = await evaluate(`document.querySelector('#app-section-ai').textContent`);
    const seen: string[] = await evaluate(`window.__aiSeen`);
    assert.deepEqual([...new Set(seen)], [steady, changed], 'the AI controls showed nothing else before the answer changed');
    assert.ok(seen.filter(text => text === steady).length >= 6, 'each redraw made the card again and drew the same AI controls');
    assert.match(changed, /Configure AI to use it in this app\..*Configure/);
    assert.deepEqual(await evaluate(aiFields), [], 'unconfigured fields are not rendered');
    assert.equal(await evaluate(`!!${aiSwitch}`), false);

    await evaluate(`window.__aiNoKey = false`);
    await redraw();
    await wait(`!document.querySelector('#app-section-ai .settings-ai-unconfigured')`);
    assert.deepEqual(await evaluate(aiFields), aiFieldNames);
    assert.equal(await evaluate(`document.querySelector('#app-section-ai').textContent`), steady, 'fields return on the same page');
    assert.equal(await evaluate(`${aiSwitch}.checked`), true);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-ai-section] input[type="number"]'), el => el.value)`), ['4096', '25']);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'ai/put')`), false, 'hiding and restoring the fields writes nothing');
  });
});

// Intent: the captain's ask that a specific provider key serves a specific app, and the approved plan: Provider key offers
// Provider default, naming the provider's first key, or one named key; a chosen key that was deleted stays shown as not
// available with an error, so the app's calls are refused instead of moving to a key nobody chose.
test('The AI tab chooses only named enabled keys, and shows a deleted choice as not available', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiKeys = [{ id: 'k1a2b3c4d', name: 'SHOWROOM_AI' }, { id: 'k5e6f7a8b', name: 'LOBBY_AI' }];
      window.__aiSettings = { enabled: true, provider: 'example-ai', ...JSON.parse(localStorage.getItem('test.aiSettings') || '{}') };` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('[data-ai-section]:not([aria-busy])') && !${dropdown('ai-key')}.disabled`);
    assert.equal(await evaluate(`${dropdown('ai-key')}.textContent.trim()`), 'SHOWROOM_AI');
    await evaluate(`${dropdown('ai-key')}.click()`);
    await wait(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes('LOBBY_AI'))`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role=option]')].map(o => o.textContent.trim())`), ['SHOWROOM_AI', 'LOBBY_AI']);
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.trim() === 'LOBBY_AI').click()`);
    await wait(`window.__calls.some(c => c.action === 'ai/put')`);
    assert.equal(await evaluate(`window.__calls.find(c => c.action === 'ai/put').body.settings.key`), 'k5e6f7a8b');
    assert.equal(await evaluate(`${dropdown('ai-key')}.textContent.trim()`), 'LOBBY_AI');
    assert.equal(await evaluate(`document.querySelector('#app-section-ai').textContent.includes('was deleted')`), false);

    await evaluate(`localStorage.setItem('test.aiSettings', JSON.stringify({ key: 'k0deleted' }))`);
    await navigate(server.url, `!!document.querySelector('[data-ai-section]:not([aria-busy])') && !${dropdown('ai-key')}.disabled`);
    assert.equal(await evaluate(`${dropdown('ai-key')}.textContent.trim()`), 'Deleted key (not available)');
    assert.match(await evaluate(`document.querySelector('#app-section-ai').textContent`), /This key was deleted\. Choose another key; until then this app’s AI calls are refused\./);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'ai/put')`), false, 'showing a deleted choice saves nothing');
  });
});

test('AI rebuild, Run and writes lock every field without losing a number draft', options, async t => {
  const server=await fixture(t);
  await withBrowser(async ({navigate,evaluate,send})=>{
    const wait=async (js:string)=>{for(let i=0;i<200;i++){if(await evaluate(js))return;await sleep(25);}assert.fail(js);};
    const token=`document.querySelector('[name=ai-max-tokens]')`, rate=`document.querySelector('[name=ai-calls-per-minute]')`;
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__aiSettings={enabled:true,maxTokens:2048,callsPerMinute:20};localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');`+STUB});
    await navigate(server.url,`!!${token} && !${token}.disabled`);
    for(let i=0;i<100&&!server.hub.size;i++) await sleep(20);
    const locked=`${aiSwitch}?.disabled && ${token}?.disabled && ${rate}?.disabled && [...document.querySelectorAll('[data-ai-section] [data-number-step],[data-ai-section] .dropdown-btn')].every(b=>b.disabled)`;
    const writes=`window.__calls.filter(c=>c.action==='ai/put')`;
    await evaluate(`(()=>{const input=${token};input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'512'); input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    let release!:()=>void;
    const held=new Promise<void>(resolve=>{release=resolve;});
    const rebuild=server.panel.jobs.start('host-rebuild',null,'Fixture Rebuild',()=>held);
    try {
      await wait(locked);
      assert.deepEqual(await evaluate(`[${token}.value,${writes}.length,getComputedStyle(${token}.closest('.ds-number-control')).opacity,getComputedStyle(document.querySelector('[data-ai-section] .dropdown-btn')).opacity]`),['512',0,'0.45','0.45']);
      if(process.env.XRB_TEST_ROOT){const png=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'135-after-ai-locked.png'),Buffer.from(png.data,'base64'));}
    } finally { release(); await server.panel.jobs.wait(rebuild); }
    await wait(`${token} && !${token}.disabled`);
    server.hub.send('run',{phase:'running',projectId:'sample',startedMs:999,mode:'built',warning:null});
    await wait(locked);
    assert.deepEqual(await evaluate(`[${token}.value,${writes}.length]`),['512',0]);
    server.hub.send('run',{phase:'idle',projectId:'sample',startedMs:null,warning:null});
    await wait(`${token} && !${token}.disabled`);
    await evaluate(`window.__holdNextAiPut=new Promise(r=>window.__releaseAiPut=r);${token}.focus();${token}.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
    await wait(`${writes}.length===1 && (${locked})`);
    assert.equal(await evaluate(`${writes}[0].body.settings.maxTokens`),512);
    await evaluate('window.__releaseAiPut()');
    await wait(`${token} && !${token}.disabled`);
    await evaluate(`window.__aiServicesAway=true; window.dispatchEvent(new Event('focus'));`);
    await wait(locked);
    assert.equal(await evaluate(`${writes}.length`),1);
  });
});

test('The AI key field names the saved switched-off choice without offering it as an option', options, async t => {
  const server = await fixture(t);
  for (const allOff of [false, true]) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiSettings = { enabled: true, provider: 'example-ai', key: 'off-key' };
      window.__aiDisabledKeys = [{ provider: 'example-ai', id: 'off-key', name: 'Muted studio' }]; window.__aiNoKey=${allOff};
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` + STUB });
    if (allOff) {
      await navigate(server.url, `!!document.querySelector('[data-ai-configure]')`);
      assert.equal(await evaluate(`!!${aiSwitch} || !!document.querySelector('[name="ai-key"]')`), false);
      return;
    }
    await navigate(server.url, `!!document.querySelector('[name="ai-key"]')`);
    assert.equal(await evaluate(`${dropdown('ai-key')}.textContent.trim()`), 'Muted studio (off)');
    assert.match(await evaluate(`document.querySelector('[data-ai-section]').textContent`), /The key chosen for this app is switched off\./);
    assert.equal(await evaluate(`${dropdown('ai-key')}.disabled`), allOff);
    if (!allOff) {
      await evaluate(`${dropdown('ai-key')}.click()`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role=option]')].map(button => button.textContent.trim())`), ['SHOWROOM_AI']);
    }
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'ai/put')`), false);
  });
});

test('Before its first answer the AI tab shows only the heading, then the saved settings', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    // Each drawing of the tab until the read is released is recorded as it is drawn: a second after the read begins the
    // Configure fallback replaces the bare heading, so a look at one later moment races that timer.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiSettings = { enabled: true };
      window.__holdAiReads = new Promise(resolve => { window.releaseAiReads = () => { window.__aiReleased = true; resolve(); }; });
      window.__drawnBeforeAnswer = [];
      new MutationObserver(() => {
        const section = document.querySelector('#app-section-ai');
        if (!section || window.__aiReleased) return;
        const drawn = JSON.stringify({ text: section.textContent.trim(), fields: ${aiFields}, access: !!${aiSwitch} });
        if (window.__drawnBeforeAnswer.at(-1) !== drawn) window.__drawnBeforeAnswer.push(drawn);
      }).observe(document, { subtree: true, childList: true, characterData: true });` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#app-section-ai')`);
    const shown = `({
      loading: document.querySelector('#app-section-ai').textContent.includes('Loading'),
      access: ${aiSwitch}?.checked ?? null,
      provider: [${dropdown('ai-provider')}.textContent, ${dropdown('ai-provider')}.disabled],
      key: [${dropdown('ai-key')}.textContent, ${dropdown('ai-key')}.disabled],
      model: [${dropdown('ai-model')}.textContent, ${dropdown('ai-model')}.disabled],
      numbers: [...document.querySelectorAll('#app-section-ai input[type=number]')].map(input => [input.name, input.value, input.disabled]),
      oneGroup: new Set([...document.querySelectorAll('#app-section-ai input[type=number]')].map(input => input.closest('.ds-compact-fields'))).size === 1 && !!document.querySelector('#app-section-ai .ds-compact-fields input[type=number]'),
      row: !!document.querySelector('#app-section-ai .settings-ai-unconfigured'),
    })`;
    const drawn: Array<{ text: string; fields: string[]; access: boolean }> = (await evaluate('window.__drawnBeforeAnswer')).map((state: string) => JSON.parse(state));
    assert.deepEqual([['', 'AI'].includes(drawn[0].text), drawn[0].fields, drawn[0].access], [true, [], false], `first drawing: ${JSON.stringify(drawn[0])}`);
    for (const state of drawn) assert.deepEqual([state.fields, state.access], [[], false], `no field or switch before the answer: ${JSON.stringify(state)}`);
    await evaluate(`window.releaseAiReads()`);
    await wait(`!!${aiSwitch}`);
    assert.deepEqual(await evaluate(shown), {
      loading: false, access: true, provider: ['Example AI', false], key: ['SHOWROOM_AI', false], model: ['model-a', false],
      numbers: [['ai-max-tokens', '2048', false], ['ai-calls-per-minute', '10', false]], oneGroup: true, row: false,
    });
  });
});

test('A new App AI page works with an old running panel and never stays blank on a slow reply', options, async t => {
  const server = await fixture(t);
  for (const mode of ['empty', 'configured', 'slow']) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');
      window.__legacyAppAi=true; window.__aiSettings={enabled:true,provider:'example-ai'};
      window.__aiNoKey=${mode === 'empty'};
      if (${mode === 'slow'}) window.__holdAiReads=new Promise(r=>window.releaseAiReads=r);` + STUB });
    const notice = `document.querySelector('#app-section-ai [data-ai-configure]')`;
    await navigate(server.url, `!!document.querySelector('#app-section-ai')`);
    const wait = async (js: string) => { for (let i=0;i<80;i++) { if (await evaluate(js)) return; await sleep(20); } assert.fail(js); };
    if (mode === 'configured') {
      await wait(`!!${aiSwitch} && ${aiSwitch}.checked && !!document.querySelector('[name=ai-model]')`);
      assert.equal(await evaluate(`!!${notice}`), false);
    } else {
      await wait(`!!${notice}`);
      assert.equal(await evaluate(`${notice}.closest('.item').querySelector('.item-message').textContent`), 'Configure AI to use it in this app.');
      assert.equal(await evaluate(`!!${aiSwitch}`), false);
      if (mode === 'slow') {
        await evaluate(`window.releaseAiReads()`);
        await wait(`!!${aiSwitch} && ${aiSwitch}.checked && !${notice}`);
      }
    }
  });
});

test('An AI read refusal retries quietly, then offers Configure if nothing was ever known', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiReadRefused = true; window.__aiSettings = { enabled: true };` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#app-section-ai [data-ai-configure]')`);
    const shown = `({ alert: document.querySelector('#app-section-ai [role="alert"]')?.textContent ?? null,
      row: !!document.querySelector('#app-section-ai .settings-ai-unconfigured'),
      controls: ${aiFields}, access: ${aiSwitch}?.checked ?? null })`;
    assert.deepEqual(await evaluate(shown), {
      alert: null, row: true,
      controls: [], access: null,
    });
    // The next redraw reads again; this time the read succeeds. A redraw sent before the page's event stream opens never reaches it.
    await evaluate(`window.__aiReadRefused = false`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await wait(`!!${aiSwitch}`);
    assert.deepEqual(await evaluate(shown), {
      alert: null, row: false,
      controls: aiFieldNames, access: true,
    });

  });
});

test('AI keeps a known unconfigured state during reload, offers restart after failure, and recovers live', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(js)) return; await sleep(30); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiServicesAway = true; window.__aiNoKey = true;
      localStorage.setItem('panel.selected','sample'); localStorage.setItem('panel.applicationTab','ai');` + STUB + `
      const stashedFetch = window.fetch;
      window.fetch = (input, init) => { if (String(input).endsWith('/api/restart')) { window.__restart = JSON.parse(init.body); return Promise.resolve(new Response(JSON.stringify({error:'Fixture refuses restart'}), {status:409})); } return stashedFetch(input, init); };` });
    const notice = `document.querySelector('[data-ai-services]')`, configure = `document.querySelector('[data-ai-configure]')`;
    await navigate(server.url, `window.__aiAwayAnswers >= 1 && !!document.querySelector('#app-section-ai')`);
    assert.deepEqual(await evaluate(`[!!${notice}, ${aiFields}]`), [false, []], 'only the title or the timed Configure fallback, never a checking row');
    const serviceSpacing = () => evaluate(`(() => {
      const row = ${notice}, card = row.closest('.app-settings-card'), header = row.previousElementSibling ?? card.querySelector('.settings-owner-heading');
      const r = row.getBoundingClientRect(), c = card.getBoundingClientRect();
      return [r.top - header.getBoundingClientRect().bottom, c.bottom - r.bottom - parseFloat(getComputedStyle(card).borderBottomWidth)];
    })()`);
    await evaluate(`window.__aiServicesAway = false`);
    await until(`!!${configure}`);
    const known = await evaluate(`document.querySelector('[data-ai-section]').textContent`);
    await evaluate(`window.__aiServicesAway = true; window.__aiAwayAnswers = 0`);
    await until(`!!document.xrbConsole`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await until(`window.__aiAwayAnswers >= 1`);
    assert.equal(await evaluate(`document.querySelector('[data-ai-section]').textContent`), known, 'an unavailable read keeps the known prompt');
    await evaluate(`window.__aiServicesRecovery = 'restart'`);
    await until(`!!${notice}?.querySelector('button')`);
    assert.deepEqual(await evaluate(`[${notice}.querySelector('.item-message').textContent, ${notice}.classList.contains('tone-warn'), ${notice}.querySelector('button').textContent, !!${configure}, ${aiFields}]`), ['AI is not loaded. Restart the panel to use it.', true, 'Restart', false, []]);
    // Below 758 px a card's padding narrows to 12 px. Without a set size the browser's own window, which differs between
    // computers, chose the layout.
    const restart: number[][] = [];
    for (const width of [1280, 700]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await until(`innerWidth === ${width}`);
      restart.push(await serviceSpacing());
    }
    t.diagnostic(`App AI service (restart) at 1280 and 700 px: ${JSON.stringify(restart)} CSS px`);
    assert.deepEqual(restart, [[16, 16], [16, 16]]);
    await evaluate(`${notice}.querySelector('button').click()`);
    await until(`window.__restart?.confirm === true`);
    await evaluate(`window.__aiServicesAway = false`);
    await until(`!${notice} && !!${configure}`);
  });
});

test('Configure hides the gear without moving the arrow; both links reuse one Plugins > AI tab and keep the app', options, async t => {
  const server = await fixture(t);
  const plugins: Array<{ id: string; key: string }> = (await (await fetch(new URL('/api/plugins/manage', server.url))).json()).plugins;
  const agents = plugins.find(plugin => plugin.key === 'bundled:agents')!.id, other = plugins.find(plugin => plugin.key !== 'bundled:agents')!.id;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__aiNoKey = true; window.__aiSettings={storage:'cloudflare'}; window.__storageState={state:'ready', account:'Fixture studio'}; window.__seedSavedKey=true;
      window.__holdAiReads = new Promise(resolve => { window.__releaseAiRead = () => { window.__holdAiReads = null; resolve(); }; });
      window.__gearPainted = false;
      new MutationObserver(() => { window.__gearPainted ||= !!document.querySelector('[data-ai-settings]'); }).observe(document, { subtree: true, childList: true });` + STUB });
    // The link chooses AI even when another plugin was last open.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');localStorage.setItem('panel.managedPlugin',${JSON.stringify(other)});` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    const gear = `document.querySelector('[data-ai-settings]')`;
    const notice = `document.querySelector('#app-section-ai [data-ai-configure]')`;
    const arrow = `(() => { const card=document.querySelector('.app-settings-card'), c=card.getBoundingClientRect(), r=card.querySelector('.card-collapse').getBoundingClientRect();return [c.right-r.right,r.top-c.top,r.width,r.height];})()`;
    await navigate(server.url, `!!document.querySelector('#app-section-ai:not([hidden])')`);
    assert.equal(await evaluate(`!!${gear} || window.__gearPainted`), false, 'no flash before the first answer');
    const arrowAtLoad = await evaluate(arrow);
    await evaluate(`window.__releaseAiRead()`);
    await wait(`!!${notice}`);
    assert.deepEqual(await evaluate(aiFields), []);
    assert.deepEqual(await evaluate(`[!!${aiSwitch}, !!${gear}, window.__gearPainted]`), [false, false, false]);
    assert.deepEqual(await evaluate(arrow), arrowAtLoad);
    assert.equal(await evaluate(`!!document.querySelector('#app-section-ai .settings-ai-unconfigured.tone-warn[role="status"]')`), true, 'the notice uses the shared warning stripe');
    assert.deepEqual(await evaluate(`(() => { const message = document.querySelector('#app-section-ai .item-message'), help = document.createElement('span');
      help.className = 'ds-help'; message.after(help);
      const result = [getComputedStyle(message).fontWeight, getComputedStyle(message).color === getComputedStyle(help).color];
      help.remove(); return result; })()`), ['400', true], 'the warning sentence uses regular weight and the Help text color');
    const spacing = await evaluate(`(() => { const notice = document.querySelector('.settings-ai-unconfigured'), card = notice.closest('.app-settings-card');
      const n = notice.getBoundingClientRect(), c = card.getBoundingClientRect(), h = (notice.previousElementSibling ?? card.querySelector('.settings-owner-heading')).getBoundingClientRect();
      return [n.top - h.bottom, c.bottom - n.bottom - parseFloat(getComputedStyle(card).borderBottomWidth)]; })()`);
    t.diagnostic(`AI warning inset (CSS px above/below): ${JSON.stringify(spacing)}`);
    assert.deepEqual(spacing, [20, 16], 'the folded card keeps its existing body and bottom insets');
    if (process.env.XRB_AI_GEAR_PROOF && process.env.XRB_TEST_ROOT) {
      await evaluate(`document.querySelector('.app-settings-card').scrollIntoView({block:'center'})`);
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_AI_GEAR_PROOF}.png`), Buffer.from(image.data, 'base64'));
    }
    const pages = async () => (await send('Target.getTargets')).targetInfos.filter((target: { type:string })=>target.type==='page') as Array<{ targetId:string; url:string }>;
    const before = new Set((await pages()).map(target => target.targetId));
    const link = (query: string) => evaluate(`(()=>{const a=${query};const url=new URL(a.href);return [a.tagName,a.target,url.pathname,url.searchParams.get('plugin'),url.searchParams.get('storage')];})()`);
    const expected = ['A','xrb-ai-settings','/plugins/','bundled:agents','cloudflare'];
    assert.deepEqual(await link(notice), expected);
    // Keep an unsent field in Apps; the link must not navigate or reload its document.
    await evaluate(`window.__sourceDocument=document; window.__draft=document.createElement('input'); window.__draft.name='fixture-draft';
      window.__draft.value='unsaved'; window.__draft.hidden=true; document.querySelector('#dashboard').append(window.__draft);`);
    // Every panel redraw makes the App card again, and the panel redraws at moments the test does not choose while it
    // finishes loading. A redraw it sends between focus and key shows that the link keeps keyboard focus through one.
    const enter = async (target: string) => {
      await wait(`document.body.hasAttribute('data-panel-loaded')`);
      for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
      await evaluate(`window.__card = document.querySelector('.app-settings-card'); ${target}.focus()`);
      server.hub.send('hands-in-use', { handsInUse: [] });
      await wait(`!window.__card.isConnected && document.activeElement === ${target}`);
      await send('Input.dispatchKeyEvent', {type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    };
    await enter(notice);
    let opened: { targetId:string; url:string } | undefined;
    for (let i=0;i<120&&!opened;i++) { opened=(await pages()).find(target=>!before.has(target.targetId)&&target.url.includes('/plugins/')); if (!opened) await sleep(30); }
    assert.ok(opened, 'Configure opened a real browser tab');
    const settings = `window.__settingsTab.document`;
    await evaluate(`window.__settingsTab=window.open('', 'xrb-ai-settings'); true`);
    await wait(`!!${settings}.querySelector('#plugin-detail [name=agents-storage]')`);
    assert.deepEqual(await evaluate(`[localStorage.getItem('panel.managedPlugin'), ${settings}.querySelector('#plugin-detail .plugin-identity h3').textContent, ${settings}.querySelector('#plugin-detail [name=agents-storage]').value]`), [agents, 'AI', 'cloudflare']);
    assert.equal(await evaluate(`window.__sourceDocument===document && window.__draft.isConnected && window.__draft.value==='unsaved' && location.pathname==='/'`), true);

    // Stand in for a newly saved key. Deliver the actual cross-tab offer announcement while Apps stays in the background.
    await evaluate(`window.__aiNoKey=false; const channel=new window.__settingsTab.BroadcastChannel('panel-ai-offers'); channel.postMessage(null); channel.close(); true`);
    await wait(`!!${aiSwitch} && !!${gear} && !${notice}`);
    assert.deepEqual(await evaluate(arrow), arrowAtLoad, 'the arrow stays in place when the gear and switch return');
    assert.deepEqual(await link(gear), expected);
    await wait(`!!${settings}.querySelector('[aria-label="Key storage"]:not(:disabled)')`);
    await evaluate(`${settings}.querySelector('[aria-label="Key storage"]').click()`);
    await wait(`!![...${settings}.querySelectorAll('[role=option]')].find(o=>o.textContent.trim().startsWith('This PC'))`);
    await evaluate(`[...${settings}.querySelectorAll('[role=option]')].find(o=>o.textContent.trim().startsWith('This PC')).click()`);
    await wait(`${settings}.querySelector('[name=agents-storage]')?.value==='this-pc'`);
    await send('Page.bringToFront');
    await enter(gear);
    await wait(`${settings}.querySelector('[name=agents-storage]')?.value==='cloudflare'`);
    assert.deepEqual((await pages()).filter(target=>!before.has(target.targetId)).map(target=>target.targetId), [opened.targetId], 'the gear reused the same settings tab and selected the app storage');
    assert.deepEqual(await evaluate(`window.__calls.filter(c=>c.action==='ai/put')`), []);
    assert.equal(await evaluate(`window.__sourceDocument===document && window.__draft.isConnected && window.__draft.value==='unsaved'`), true);
    await evaluate(`window.__settingsTab.close()`);
    // Reload with cached ready UI but hold the authoritative response: the switch may paint, the gear must not.
    await navigate(server.url, `!!document.querySelector('#app-section-ai:not([hidden])')`);
    await wait(`!!${aiSwitch}`);
    assert.equal(await evaluate(`!!${gear} || window.__gearPainted`), false);
    await evaluate(`window.__releaseAiRead()`);
    await wait(`!!${notice}`);
    assert.deepEqual(await evaluate(`[!!${aiSwitch}, !!${gear}, window.__gearPainted]`), [false, false, false]);
  });
});

test('The AI tab shows no controls when the app has a saved provider but no usable key', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiNoKey = true;
      window.__aiSettings = { enabled: true, provider: 'example-ai', key: 'k1a2b3c4d', model: 'model-b' };
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await navigate(server.url, `!!document.querySelector('#app-section-ai:not([hidden]) [data-ai-configure]')`);
    assert.equal(await evaluate(`document.querySelector('.app-section-tabs [data-tab="ai"]').getAttribute('aria-selected')`), 'true');
    assert.deepEqual(await evaluate(aiFields), []);
    assert.equal(await evaluate(`!!${aiSwitch}`), false);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'ai/put')`), false);
  });
});

test('Plugins header icons use Apps’ edge inset without moving the card contents', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` + STUB });
    const measure = `(([button, card]) => { const el = document.querySelector(button), base = el.closest(card).getBoundingClientRect(), r = el.getBoundingClientRect();
      return [base.right - r.left - r.width / 2, r.top - base.top + r.height / 2, base.right - r.right]; })`;
    await navigate(server.url, `!!document.querySelector('#project-tools') && !!document.querySelector('.app-settings-card .card-collapse')`);
    const app = await evaluate(`[['#project-tools','.project-hero'],['.component-settings-card .card-collapse','.component-settings-card'],['.app-settings-card .card-collapse','.app-settings-card']].map(${measure})`);
    assert.deepEqual(app, [[27,22,13],[27,22,13],[27,22,13]]);
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('.settings-plugin-card .ds-card-heading .settings-saving-slot')`);
    const buttons = [['#open-plugin-folder','.plugin-hero-card'], ['#plugin-sort','.ds-workspace-sidebar']];
    assert.deepEqual(await evaluate(`${JSON.stringify(buttons)}.map(${measure})`), [[27,31,13],[27,22,13]]);
    assert.equal(await evaluate(`(() => { const right = () => document.querySelector('.plugin-roles').getBoundingClientRect().right;
      const before = right(), action = document.querySelector('.plugin-hero-links'); action.classList.remove('ds-card-edge-actions');
      const unchanged = right() === before; action.classList.add('ds-card-edge-actions'); return unchanged; })()`), true);
  });
});

test('App AI selects only enabled offers, fills dependent choices, and never saves on opening', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.applicationCollapsed','1');
      window.__storageState={state:'ready',account:'Studio'}; window.__aiSettings={enabled:true};
      const p=(id,label,keys,model,defaultModel='')=>({id,label,keys:keys.map(name=>({id:name,name})),models:[model],defaultModel});
      window.__localOffer=[{...p('local','Local provider',['Local key'],'local-model','local-model'),models:['local-model','other-model']}];
      window.__cloudOffer=[p('anthropic','Anthropic',['Cloud key','Second key'],'claude-example','claude-example'),p('example-ai','Example AI',['Third key'],'example-model','example-model')];
      window.__storeOfferOverrides={'this-pc':[],cloudflare:window.__cloudOffer};` + STUB });
    const picker = `document.querySelector('#app-section-ai [aria-label="Key storage"]')`;
    const labels = () => evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`);
    const select = (name:string, label:string) => evaluate(`${dropdown(name)}.click();[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()===${JSON.stringify(label)}).click()`);
    const wait = async (js:string) => { for(let i=0;i<200;i++){if(await evaluate(js))return;await sleep(20)}assert.fail(js); };
    await navigate(server.url, `!!${picker} && !!document.querySelector('[name=ai-model]')`);
    assert.deepEqual(await evaluate(`[${picker}.textContent.trim(),${dropdown('ai-provider')}.textContent.trim(),${dropdown('ai-key')}.textContent.trim(),${dropdown('ai-model')}.textContent.trim(),${dropdown('ai-model')}.disabled]`), ['Cloudflare (Studio)','Anthropic','Cloud key','claude-example',false]);
    assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='ai/put').length`),0);
    if (process.env.XRB_MODEL_PROOF && process.env.XRB_TEST_ROOT) {
      await evaluate(`document.querySelector('.app-settings-card').scrollIntoView({block:'center'})`);
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_MODEL_PROOF}-app.png`), Buffer.from(image.data, 'base64'));
    }
    if (process.env.XRB_AI_CARD_PROOF && process.env.XRB_TEST_ROOT) {
      await evaluate(`document.querySelector('.app-settings-card').scrollIntoView({block:'center'})`);
      const png = await send('Page.captureScreenshot',{format:'png'});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'116-after-automatic-choices.png'),Buffer.from(png.data,'base64'));
    }
    await evaluate(`${picker}.click()`);
    assert.deepEqual(await labels(),['Cloudflare (Studio)']);
    await evaluate(`document.body.click(); ${dropdown('ai-provider')}.click()`);
    assert.deepEqual(await labels(),['Anthropic','Example AI']);
    await evaluate(`document.body.click(); ${dropdown('ai-key')}.click()`);
    assert.deepEqual(await labels(),['Cloud key','Second key']);
    await evaluate(`document.body.click(); ${aiSwitch}.click()`);
    await wait(`${aiSwitch}?.checked===false`);
    await evaluate(`${aiSwitch}.click()`);
    await wait(`window.__calls.filter(c=>c.action==='ai/put').length===2`);
    const savedRoute = () => evaluate(`(()=>{const b=window.__calls.findLast(c=>c.action==='ai/put').body, {storage,provider,key,model}=b.settings;return [storage,provider,key,model,b.selectRoute??false]})()`);
    assert.deepEqual(await savedRoute(),['cloudflare','anthropic','Cloud key','',true]);
    await evaluate(`window.__storeOfferOverrides['this-pc']=window.__localOffer; window.dispatchEvent(new Event('focus'))`);
    await wait(`JSON.parse(${picker}.closest('.dropdown').dataset.labels).cloudflare==='Cloudflare (Studio)' && ${picker}.closest('.dropdown').dataset.options.includes('this-pc')`);
    await select('ai-storage','This PC');
    await wait(`${dropdown('ai-model')}?.textContent.trim()==='local-model'`);
    assert.deepEqual(await savedRoute(),['this-pc','local','Local key','',true]);
    await select('ai-model','other-model');
    await wait(`window.__calls.findLast(c=>c.action==='ai/put').body.settings.model==='other-model'`);
    assert.deepEqual(await savedRoute(),['this-pc','local','Local key','other-model',false]);
    await evaluate(`window.__localOffer[0].models=['local-model']; window.dispatchEvent(new Event('focus'))`);
    await wait(`${dropdown('ai-model')}?.textContent.trim()==='local-model'`);
    await evaluate(`window.__storeOfferOverrides['this-pc']=null; window.dispatchEvent(new Event('focus'))`);
    await wait(`${dropdown('ai-provider')}?.disabled===true`);
    assert.match(await evaluate(`${picker}.textContent`),/This PC/,'unreadable store retains the saved choice');
    await evaluate(`window.__storeOfferOverrides['this-pc']=[]; const offers=new BroadcastChannel('panel-ai-offers'); offers.postMessage(null); offers.close();`);
    await wait(`${picker}.textContent.trim()==='This PC (unavailable)'`);
    assert.equal(await evaluate(`window.__calls.filter(c=>c.action==='ai/put').length`),4,'a gone choice is not routed or saved to another payer');
  });
});

test('An extension gap pauses known AI controls and retries only reads', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (js: string) => { for (let i = 0; i < 450; i++) { if (await evaluate(js)) return; await sleep(30); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState = { state: 'ready' }; window.__seedSavedKey = true; window.__relayView={state:'ready'};` + STUB });
    const view = `document.querySelector('[data-agents-section]')`, picker = `document.querySelector('${pluginStorage}')`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.addEventListener('error', event => { window.__viewException = event.error?.message; });` });
    try { await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!${view}`); }
    catch (error) { assert.fail(await evaluate('window.__viewException') ?? String(error)); }
    await chooseStore(evaluate, 'cloudflare');
    await evaluate(`window.__pluginGap = true; window.__pluginGapRecovery = 'restart'`);
    await wait(`${picker}.disabled && window.__calls.filter(c => c.action === 'state').length >= 5`);
    assert.deepEqual(await evaluate(`[!!${view}.querySelector('[data-agents-key]'), /Extension unavailable|Checking AI|Restart the panel/.test(${view}.textContent)]`), [true, false]);
    await evaluate(`window.__pluginGap = false; window.__pluginGapRecovery = null`);
    await wait(`!${picker}.disabled`);
    const signOut = `document.querySelector('.agents-storage-status button')`;
    await evaluate(`window.__gapOnAction = 'storage/sign-out'; ${signOut}.click(); document.querySelector('dialog.ask[open] .danger-solid').click()`);
    await wait(`${picker}.disabled`);
    assert.doesNotMatch(await evaluate(`${view}.textContent`), /Extension unavailable|Not saved/);
    await evaluate(`window.__pluginGap = false`);
    await wait(`!${picker}.disabled && ${view}.textContent.includes('Not saved. Try again.')`);
    assert.deepEqual(await evaluate(`[${signOut}.textContent, window.__calls.filter(c => c.action === 'storage/sign-out').length]`), ['Sign out', 1]);
    await evaluate(`window.__pluginRefusal = 'state'`);
    await wait(`${view}.textContent.includes('The provider was not found.')`);
    assert.equal(await evaluate(`${picker}.disabled`), false, 'a real operation error is not an extension gap');
  });
});

test('The AI tab limits match the contract', () => {
  assert.deepEqual(PAGE_LIMITS, APP_AI_LIMITS);
  assert.equal(PAGE_DEFAULTS.maxTokens, APP_AI_DEFAULTS.maxTokens);
  assert.equal(PAGE_DEFAULTS.callsPerMinute, APP_AI_DEFAULTS.callsPerMinute);
});
