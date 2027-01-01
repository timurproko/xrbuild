import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import ts from 'typescript-5';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { HttpError } from '../src/http.ts';
import type { RemoteUpdateStatus } from '../src/remote-updates.ts';
import { withBrowser, sleep, EVENTS_OPEN } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { runSettingsClient, storeDebugLayouts } from './run-settings.client.ts';

/** The app's saved Debug choice: whether new runs carry the in-app overlay, and its layouts. */
async function savedDebug(server: { url: string }, overlay: boolean, layouts: string[] | undefined, message: string) {
  const read = async () => { const view = await runSettingsClient(server.url).view('sample'); return { overlay: !!view.debugOverlayEnabled, layouts: view.values.debug?.layoutIds }; };
  for (let i = 0; i < 60 && JSON.stringify(await read()) !== JSON.stringify({ overlay, layouts }); i++) await sleep(50);
  assert.deepEqual(await read(), { overlay, layouts }, message);
}

async function fixture(t: TestContext, mode = 'enabled', realRepo = false, layouts = true, update?: RemoteUpdateStatus) {
  const root = await temporaryDirectory(t, { prefix: 'app-debug' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo);
  if (mode !== 'absent') {
    await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
    await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  }
  for (const id of ['sample', 'other', 'headset']) {
    const dir = path.join(workspace, 'projects/unsorted', id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: id, kind: 'app', entry: 'dist', target: id === 'headset' ? 'webxr' : 'host',
      ...(id === 'sample' ? { inputs: ['mouse', 'keyboard', 'hand'], publication: { enabled: true, publisher: 'fixture', slug: id, id: '55555555-5555-4555-8555-555555555555' } } : {}) }));
  }
  if (mode === 'disabled') await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  if (layouts) await storeDebugLayouts(workspace);
  const server = createServer({ repo: realRepo ? REPO : repo, workspace, port: await freePort() });
  if (realRepo) server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  if (update) {
    server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
    server.panel.remoteUpdates.status = update;
  }
  server.panel.awaitPublicationStatus = true;
  server.panel.publishers = { found: [{ dir: workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: 'https://example.test/apps/sample/' }),
    publish: async () => { throw Error('No publication permitted'); }, unpublish: async () => { throw Error('No publication permitted'); } } }], problems: [] };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, async () => {
    (server.panel.runner as any).s = { ...server.panel.runner.state(), phase: 'idle' };
    await server.close();
  });
  return server;
}

/** Seeds the default Debug preset with an explicit five-card board, so layout tests do not depend on the built-in presets. */
const FIVE_CARDS = ['core.frame', 'core.session', 'core.machine', 'core.renderer', 'core.system'];
async function seedDefaultCards(server: Awaited<ReturnType<typeof fixture>>, cards: unknown[]) {
  const store = await fetch(server.url + 'api/debug/presets').then(r => r.json());
  store.document.presets.find((p: any) => p.id === store.document.defaultPreset).cards = cards;
  const saved = await fetch(server.url + 'api/debug/presets', { method: 'PUT', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(store) });
  assert.equal(saved.status, 200);
}

/**
 * Board edits land in the Custom values and leave saved presets unchanged; Save preset� writes them into the default
 * preset, which is what an app that chose no preset shows while it runs.
 */
async function saveBoardToDefault(server: Awaited<ReturnType<typeof fixture>>, evaluate: (expression: string) => Promise<any>) {
  const until = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(20); } assert.fail(expression); };
  const { document: before } = await fetch(server.url + 'api/debug/presets').then(r => r.json());
  assert.ok(before.custom && before.defaultPreset, 'the board holds Custom values and a default preset to save them to');
  await until(`!document.querySelector('#debug-presets [data-presets-button]').disabled`);
  await evaluate(`document.querySelector('#debug-presets [data-presets-button]').click()`);
  await until(`!!document.querySelector('.debug-presets-menu:not([hidden]) [data-preset-store]')`);
  await evaluate(`document.querySelector('.debug-presets-menu [data-preset-store]').click()`);
  await until(`!!document.querySelector('.debug-preset-save[open]')`);
  await evaluate(`(()=>{const d=document.querySelector('.debug-preset-save[open]'),t=d.querySelector('[data-preset-save-target]');t.value=${JSON.stringify(before.defaultPreset)};t.dispatchEvent(new Event('change',{bubbles:true}));d.querySelector('[data-preset-save-ok]').click()})()`);
  for (let i = 0; i < 100; i++) {
    const { document: after } = await fetch(server.url + 'api/debug/presets').then(r => r.json());
    if (JSON.stringify(after.presets.find((p: any) => p.id === before.defaultPreset)?.cards) === JSON.stringify(before.custom.cards)) return;
    await sleep(20);
  }
  assert.fail('Save preset did not write the Custom values into the default preset');
}

/** A running app as the panel reports it (no host is started): the console's Debug targets it on every page. */
function fakeRun(server: Awaited<ReturnType<typeof fixture>>, projectId: string | null, channelUrl = 'ws://debug-fixture.test/channel', debugLayoutIds: string[] = []) {
  const run = projectId ? { ...server.panel.runner.state(), projectId, phase: 'running', startedMs: Date.now(), debugLayoutIds, channelUrl } : { ...server.panel.runner.state(), phase: 'idle' };
  (server.panel.runner as any).s = run; server.hub.send('run', run);
  return run;
}

test('Debug preset keyboard and drag order keep the saved default and the selected board', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const server = await fixture(t, 'enabled', false, false);
  const url = new URL('api/debug/presets', server.url);
  const read = async () => (await fetch(url)).json();
  const initial = await read();
  const created = await fetch(new URL(`${url.pathname}/create`, url), { method: 'POST', headers: { Origin: url.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'duplicate', source: initial.document.defaultPreset, name: 'Lab', revision: initial.revision }) });
  assert.equal(created.status, 200);
  const { document: original, createdId } = await created.json();
  const ids = original.presets.map((p: { id: string }) => p.id), defaultId = original.defaultPreset;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const menu = `document.querySelector('.debug-presets-menu')`;
    const row = (id: string) => `${menu}.querySelector('[data-preset-id="${id}"]')`;
    const list = `[...${menu}.querySelectorAll('[data-preset-id]')].map(e=>e.dataset.presetId)`;
    const until = async (test: () => Promise<boolean>, message: string) => {
      for (let i=0; i<100; i++) { if (await test()) return; await sleep(30); }
      assert.fail(message);
    };
    const visit = async () => {
      await navigate(new URL('debug/', server.url).href, `!!document.querySelector('#debug-presets [data-presets-button]')`);
      await evaluate(`document.querySelector('#debug-presets [data-presets-button]').click()`);
      await until(() => evaluate(`${list}.length===4`), 'the four Debug presets load');
    };
    const proof = async (suffix: string) => {
      if (!process.env.XRB_PRESET_PROOF || !process.env.XRB_TEST_ROOT) return;
      const clip = await evaluate(`(()=>{const b=${menu}.getBoundingClientRect();return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16,scale:1}})()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_PRESET_PROOF}-debug${suffix}.png`), Buffer.from(data, 'base64'));
    };
    await visit(); await proof('');
    assert.deepEqual(await evaluate(list), ids);
    assert.equal(await evaluate(`${row(defaultId)}.getAttribute('aria-checked')`), 'true');
    await evaluate(`${row(ids[1])}.focus();${row(ids[1])}.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,cancelable:true,bubbles:true}))`);
    await until(async () => (await read()).document.presets[0].id === ids[1], 'keyboard moves Cameras ahead of the default');
    assert.equal((await read()).document.defaultPreset, defaultId, 'moving ahead of the saved default changes only order');
    await until(() => evaluate(`!document.querySelector('#debug-presets [data-presets-button]').disabled`), 'keyboard reorder settles');
    await evaluate(`(()=>{const from=${row(createdId)},to=${row(ids[1])},dt=new DataTransfer(),r=to.getBoundingClientRect();
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      for(const type of ['dragover','drop'])to.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt,clientY:r.top+1}));
      from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    await until(async () => (await read()).document.presets[0].id === createdId, 'drag moves a custom preset above the built-ins');
    await visit(); await proof('-reordered');
    const saved = (await read()).document;
    assert.deepEqual(await evaluate(list), [createdId, ids[1], ids[0], ids[2]]);
    assert.equal(await evaluate(`${row(defaultId)}.getAttribute('aria-checked')`), 'true');
    assert.equal(saved.defaultPreset, defaultId);
    assert.deepEqual(saved.presets.find((p: { id: string })=>p.id===defaultId), original.presets[0]);
  });
});

test('app and Debug pages use the same responsive card grid and quiet idle widgets', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Debug lives in the console drawer: open it on Debug so its widgets and controls are laid out.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1')` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    const layouts: unknown[][] = [];
    for (const [route, selector] of [['', '#run-debug'], ['debug/', '#debug-board']]) {
      // The console shows widgets for the running app; the Debug page shows its board either way.
      if (route) fakeRun(server, null); else fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
      await navigate(server.url + route, `!document.querySelector('${selector}')?.hidden && document.querySelectorAll('${selector} > .app-debug-card').length===4`);
      assert.doesNotMatch(await evaluate(`document.querySelector('${selector}').textContent`), /No app is running/);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${selector} > .app-debug-card')).map(c=>c.dataset.topic)`), ['core.frame', 'core.renderer', 'core.session', 'core.machine']);
      const routeLayouts: unknown[] = [];
      for (const [width, columns] of [[1000, 3], [650, 2], [280, 1]]) {
        const layout = await evaluate(`(()=>{
          const grid=document.querySelector('${selector}');grid.style.width='${width}px';
          const style=getComputedStyle(grid),bounds=grid.getBoundingClientRect();
          const cards=Array.from(grid.children).map(c=>c.getBoundingClientRect());
          const meters=grid.querySelector('.app-debug-machine-meters'),mb=meters.getBoundingClientRect(),rows=Array.from(meters.children).map(c=>c.getBoundingClientRect());
          return {columns:style.gridTemplateColumns.split(' ').length,gap:style.gap,align:style.alignItems,
            machineVertical:rows.length===4&&rows.every((r,i)=>Math.abs(r.left-mb.left)<1&&Math.abs(r.width-mb.width)<1&&(!i||r.top>=rows[i-1].bottom)),
            fits:cards.every(c=>c.left>=bounds.left-1&&c.right<=bounds.right+1),
            even:cards.every(c=>cards.every(other=>Math.abs(other.top-c.top)>1||Math.abs(other.height-c.height)<1)),
            rows:cards.map(c=>cards.findIndex(other=>Math.abs(other.top-c.top)<1)),widths:cards.map(c=>Math.round(c.width))};
        })()`);
        assert.equal(layout.columns, columns, `${route || 'app'} at ${width}px`);
        assert.equal(layout.fits, true, 'narrow grids do not overflow');
        assert.equal(layout.align, 'stretch');
        assert.equal(layout.even, true, 'cards in the same row have equal heights');
        assert.equal(layout.machineVertical, true, 'Machine always stacks four full-width meters, never a 2x2 grid');
        routeLayouts.push(layout);
      }
      layouts.push(routeLayouts);
    }
    assert.deepEqual(layouts[0], layouts[1], 'same available width produces identical columns, gaps, card widths and row grouping');
    assert.ok(await evaluate(`document.querySelectorAll('#debug-board .debug-remove').length===4`), 'board editing controls remain exclusive to the Debug page');
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null, 'the board has no repeated lifecycle text');
    server.hub.send('run', { ...server.panel.runner.state(), phase: 'running', projectId: 'sample', projectName: 'sample', channelUrl: `ws://127.0.0.1:${await freePort()}/` });
    await sleep(50);
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null, 'running state stays in the header, not above the widgets');
    server.hub.send('run', { ...server.panel.runner.state(), phase: 'idle' });
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null);
  });
});

test('Debug uses one right sidebar with shared Library/Overlay tabs and an icon-triggered preset menu', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden && !!document.querySelector('.debug-panel-tabs .ds-tab-indicator')`);
    for (const width of [1600, 1100, 1001]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`(()=>{const b=document.querySelector('#debug-board').getBoundingClientRect(),s=document.querySelector('#debug-sidebar').getBoundingClientRect();return s.left>b.right&&s.right<=innerWidth&&s.width>=290&&s.bottom<=innerHeight})()`), `right sidebar fits at ${width}px`);
    }
    const selected = async (id: string) => {
      await wait(`document.querySelector('#debug-${id}-tab').getAttribute('aria-selected')==='true'`);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#debug-sidebar > [role="tabpanel"]')).filter(p=>!p.hidden).map(p=>p.id)`), [`debug-${id}`]);
      assert.equal(await evaluate(`document.querySelector('#debug-${id}-tab').tabIndex`), 0);
      assert.ok(await evaluate(`(()=>{const el=document.querySelector('#debug-sidebar'),s=el.getBoundingClientRect(),p=el.querySelector('[role="tabpanel"]:not([hidden])'),r=p.getBoundingClientRect(),padding=parseFloat(getComputedStyle(el).paddingBottom),gap=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-workspace-block-end'));return s.bottom<=innerHeight-gap+2&&Math.abs(s.bottom-r.bottom-padding-1)<2})()`), 'every tab fits its content or viewport cap without a stretched empty region');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#debug-${id}-tab')).borderRadius`), '0px');
      if (id === 'library') {
        assert.ok(await evaluate(`(()=>{const sample=document.createElement('h2');document.body.append(sample);const reference=getComputedStyle(sample),panel=document.querySelector('#debug-library'),headings=Array.from(panel.querySelectorAll('h2'));return headings.length>0&&headings.every(h=>{const s=getComputedStyle(h);return ['fontSize','fontWeight','color','lineHeight','letterSpacing','textTransform'].every(key=>s[key]===reference[key])})&&Math.abs(headings[0].getBoundingClientRect().top-panel.getBoundingClientRect().top-parseFloat(getComputedStyle(panel).paddingTop))<1})()`), 'Widgets groups use shared section-heading typography without fixed-height heading space');
      }
      await wait(`(()=>{const i=document.querySelector('.debug-panel-tabs .ds-tab-indicator').getBoundingClientRect(),t=document.querySelector('#debug-${id}-tab').getBoundingClientRect();return Math.abs(i.left-t.left)<1&&Math.abs(i.width-t.width)<1})()`);
    };
    await selected('library');
    await wait(`document.querySelectorAll('#debug-board .debug-remove svg').length===4`);
    assert.equal(await evaluate(`document.querySelectorAll('#debug-board .debug-remove[data-no-tooltip]:not([data-tooltip]):not([title])').length`), 4);
    await evaluate(`import('/design-system/design-system.js').then(({iconSvg})=>{const b=document.createElement('button');b.id='reference-icon';b.className='ds-icon-button';b.dataset.noTooltip='';b.style.cssText='position:fixed;right:8px;top:8px;z-index:100';b.innerHTML=iconSvg('folder');document.body.append(b)})`);
    const reference = await evaluate(`(()=>{const b=document.querySelector('#reference-icon'),r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return {width:r.width,height:r.height,iconWidth:s.width,iconHeight:s.height}})()`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#debug-board .debug-remove')).map(b=>{const r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return {width:r.width,height:r.height,iconWidth:s.width,iconHeight:s.height}})`), Array(4).fill(reference), 'close icons use the same glyph and target dimensions as the shared Folder icon');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#debug-board .debug-remove')).every(b=>{const r=b.getBoundingClientRect(),c=b.closest('.app-debug-card').getBoundingClientRect();return c.right-r.right<=8&&r.top-c.top<=8})`), 'standard-size icons retain corner alignment');
    const hover = async (selector: string) => {
      const point = await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(180);
      return evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${selector}'));return {background:s.backgroundColor,color:s.color,borderRadius:s.borderRadius,width:s.width,height:s.height}})()`);
    };
    assert.deepEqual(await hover('#debug-board .debug-remove'), await hover('#reference-icon'), 'hover sizing, shape and colors match the shared icon button');
    await evaluate(`document.querySelector('#reference-icon').remove()`);
    for (const id of ['overlay', 'library']) { await evaluate(`document.querySelector('#debug-${id}-tab').click()`); await selected(id); }
    await evaluate(`document.querySelector('#debug-library-tab').focus()`);
    for (const [key, id] of [['ArrowRight', 'overlay'], ['ArrowRight', 'library'], ['ArrowLeft', 'overlay'], ['Home', 'library'], ['End', 'overlay']]) {
      await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
      await selected(id);
      assert.equal(await evaluate(`document.activeElement.id`), `debug-${id}-tab`);
    }
    await evaluate(`document.querySelector('#debug-overlay-position button').click();document.querySelector('.ds-select-options [data-value="vertical:bottom"]').click()`);
    for (let i = 0; i < 100; i++) {
      const state = await fetch(server.url + 'api/debug/presets').then(r => r.json());
      if (state.document.overlay.position === 'bottom') break;
      await sleep(30);
    }
    assert.equal((await fetch(server.url + 'api/debug/presets').then(r => r.json())).document.overlay.position, 'bottom');
    await selected('overlay');
    await evaluate(`document.querySelector('#debug-library-tab').click()`);
    await selected('library');
    await evaluate(`document.querySelector('#debug-library button[data-topic="core.cameras"]').click()`);
    await wait(`document.querySelectorAll('#debug-board .app-debug-card').length===5`);
    await selected('library');
    await evaluate(`document.querySelector('#debug-board .debug-remove').click()`);
    await wait(`document.querySelectorAll('#debug-board .app-debug-card').length===4 && !document.querySelector('#debug-board [data-topic="core.frame"]')`);
    for (const width of [900, 420]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`(()=>{const b=document.querySelector('#debug-board').getBoundingClientRect(),s=document.querySelector('#debug-sidebar').getBoundingClientRect();return s.top>=b.bottom&&s.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})()`), `sidebar stacks without overflow at ${width}px`);
    }
  });
});

test('Debug sidebar resizes like Hands with independent saved width, keyboard and reset', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('xrb.hands.panelWidth','777');` });
    const ready = `!!document.querySelector('#debug-sidebar') && !document.querySelector('#debug-root').hidden && !!document.querySelector('#debug-splitter[aria-valuenow]')`;
    await navigate(server.url + 'debug/', ready);
    assert.equal(await evaluate(`document.querySelector('#debug-board').closest('.ds-card').classList.contains('debug-board-panel')`), true);
    assert.equal(await evaluate(`document.querySelector('.debug-board-panel > .ds-card-heading, .debug-board-panel > h2')`), null, 'the board does not repeat the Debug page heading');
    await evaluate(`document.querySelector('#debug-library-tab').click()`);
    assert.doesNotMatch(await evaluate(`document.querySelector('#debug-library').textContent`), /No app is running/);
    const before = await evaluate(`document.querySelector('#debug-sidebar').getBoundingClientRect().width`);
    const point = await evaluate(`(()=>{const r=document.querySelector('#debug-splitter').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+30}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x - 120, y: point.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x - 120, y: point.y, button: 'left', clickCount: 1 });
    assert.equal(await evaluate(`Math.round(document.querySelector('#debug-sidebar').getBoundingClientRect().width)`), Math.round(before + 120));
    const saved = await evaluate(`localStorage.getItem('xrb.debug.panelWidth')`);
    assert.equal(await evaluate(`localStorage.getItem('xrb.hands.panelWidth')`), '777');
    await navigate(server.url + 'debug/', ready);
    assert.equal(await evaluate(`Math.round(document.querySelector('#debug-sidebar').getBoundingClientRect().width)`), Number(saved));
    await evaluate(`document.querySelector('#debug-splitter').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true}))`);
    assert.equal(await evaluate(`Number(localStorage.getItem('xrb.debug.panelWidth'))`), Number(saved) + 64);
    await evaluate(`document.querySelector('#debug-splitter').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    assert.equal(await evaluate(`localStorage.getItem('xrb.debug.panelWidth')`), null);
    assert.equal(await evaluate(`Math.round(document.querySelector('#debug-sidebar').getBoundingClientRect().width)`), 340);
  });
});

test('Debug Start/Stop owns only its background session and uses exact tooltips', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      globalThis.__requests=[];globalThis.__diagnostic={owned:false,blocked:false,state:{phase:'idle',projectId:null}};const nativeFetch=fetch;
      globalThis.fetch=async(url,options={})=>{
        if(String(url)==='/api/debug/session')return new Response(JSON.stringify(__diagnostic),{headers:{'content-type':'application/json'}});
        if(options.method==='POST'&&['/api/debug/session/start','/api/debug/session/stop'].includes(String(url))){
          __requests.push({url:String(url),body:JSON.parse(options.body)});
          return new Promise(resolve=>{globalThis.__finishAction=fail=>resolve(new Response(JSON.stringify(fail?{error:'Fixture launch/stop failed'}:{ok:true}),{status:fail?500:200,headers:{'content-type':'application/json'}}))});
        }
        return nativeFetch(url,options);
      };` });
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-start-stop svg') && !document.querySelector('#debug-root').hidden`);
    await wait(`!document.querySelector('#debug-start-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').dataset.tooltip`), 'Start', 'background Start is independent of Apps selection');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Ready');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').dataset.tone`), 'idle');
    assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector('#debug-live-state'),c=s.parentElement;return {control:c.classList.contains('ds-run-control'),status:s.classList.contains('ds-run-status'),children:Array.from(c.children).map(e=>e.id||(e.matches('[data-run-pause]')?'pause':e.className))}})()`),
      { control: true, status: true, children: ['debug-start-stop', 'pause', 'debug-live-state'] }, 'status sits inside the run control after Start/Stop and Pause');
    assert.ok(await evaluate(`document.querySelector('.ds-run-control [data-run-pause]').classList.contains('ds-run-pause') && document.querySelector('.ds-run-control [data-run-pause]').disabled`), 'Pause is part of the run control and idle without a running session');
    await evaluate(`for(const e of document.querySelectorAll('.ds-app-bar [data-maintenance]'))e.hidden=false`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('.ds-run-control').getBoundingClientRect();return Array.from(document.querySelectorAll('.ds-app-bar [data-maintenance]')).every(e=>e.getBoundingClientRect().right<r.left)})()`), 'the run control follows restart, rebuild and update when all are shown');
    assert.deepEqual(await evaluate(`__requests`), []);
    // Start/Stop sits in the run control pill, which owns the visible surface and outline; the button itself fills it.
    const chrome = () => evaluate(`(()=>{const b=document.querySelector('#debug-start-stop'),c=b.closest('.ds-run-control'),r=b.getBoundingClientRect(),s=getComputedStyle(b),p=getComputedStyle(c);return {background:s.backgroundColor,surface:p.backgroundColor,border:p.borderTopWidth,borderStyle:p.borderTopStyle,width:r.width,height:r.height}})()`);
    const idleChrome = await chrome();
    assert.notEqual(idleChrome.surface, 'rgba(0, 0, 0, 0)', 'idle Start retains a visible control surface');
    assert.equal(idleChrome.border, '1px'); assert.equal(idleChrome.borderStyle, 'solid');
    const center = await evaluate(`(()=>{const r=document.querySelector('#debug-start-stop').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...center }); await sleep(160);
    const hoverChrome = await chrome();
    assert.notEqual(hoverChrome.background, idleChrome.background, 'hover remains distinct from idle');
    assert.equal(hoverChrome.width, idleChrome.width); assert.equal(hoverChrome.height, idleChrome.height);
    await evaluate(`localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.flat.sample','1');localStorage.setItem('panel.fullscreen.sample','1');dispatchEvent(new StorageEvent('storage',{key:'panel.selected'}));`);
    await wait(`!document.querySelector('#debug-start-stop').disabled`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#debug-start-stop').closest('.ds-run-control').getBoundingClientRect();return Math.abs((r.left+r.right)/2-innerWidth/2)<1})()`), 'the run control is centred in the header');
    await evaluate(`document.querySelector('#debug-start-stop').click()`);
    await wait(`__requests.length===1`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').disabled`), true);
    assert.deepEqual(await evaluate(`__requests[0]`), { url: '/api/debug/session/start', body: {} }, 'no app selection, provider or launch options are sent');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Starting');
    const run = { ...server.panel.runner.state(), phase: 'starting', projectId: 'debug:background', startedMs: Date.now() };
    await evaluate(`__diagnostic=${JSON.stringify({ owned: true, blocked: false, state: run })}`);
    server.hub.send('debug-session', { owned: true, blocked: false, state: run });
    await wait(`document.querySelector('#debug-start-stop').getAttribute('aria-label')==='Stop'`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').disabled`), true);
    const running = { ...run, phase: 'running' };
    await evaluate(`__diagnostic=${JSON.stringify({ owned: true, blocked: false, state: running })}`);
    server.hub.send('debug-session', { owned: true, blocked: false, state: running });
    await evaluate(`__finishAction(false)`);
    await wait(`!document.querySelector('#debug-start-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Running');
    await evaluate(`localStorage.removeItem('panel.selected');dispatchEvent(new StorageEvent('storage',{key:'panel.selected'}));document.querySelector('#debug-start-stop').click()`);
    await wait(`__requests.length===2`);
    assert.equal(await evaluate(`__requests[1].url`), '/api/debug/session/stop');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Stopping');
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').dataset.tooltip`), 'Stop');
    await evaluate(`__finishAction(true)`);
    await wait(`!document.querySelector('#debug-start-stop').disabled`);
    assert.match(await evaluate(`document.body.textContent`), /Fixture launch\/stop failed/);
    await evaluate(`document.querySelector('#debug-start-stop').click()`);
    await wait(`__requests.length===3`);
    const idle = { ...run, phase: 'idle' };
    await evaluate(`__diagnostic=${JSON.stringify({ owned: true, blocked: false, state: idle })}`);
    server.hub.send('debug-session', { owned: true, blocked: false, state: idle });
    await evaluate(`__finishAction(false)`);
    await wait(`document.querySelector('#debug-start-stop').getAttribute('aria-label')==='Start' && !document.querySelector('#debug-start-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Stopped');
    const occupied = { owned: false, blocked: true, state: { ...run, phase: 'running', projectId: 'ordinary-app' } };
    await evaluate(`__diagnostic=${JSON.stringify(occupied)}`); server.hub.send('debug-session', occupied);
    await wait(`document.querySelector('#debug-start-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').dataset.tooltip`), 'Start');
    await evaluate(`document.querySelector('#debug-start-stop').click()`);
    assert.equal(await evaluate(`__requests.length`), 3, 'Debug never stops an ordinary app');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Busy');
  });
  assert.equal(server.panel.jobs.list().length, 0, 'browser fixture intercepted explicit actions; opening Debug performed no work');
});

test('Debug Library refreshes disabled plugin visibility without rewriting saved cards', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t), workspace = server.panel.workspace;
  const plugin = path.join(workspace, 'plugins/topic-fixture'); await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture meters', type: 'plugin', version: '1.0.0',
    debugTopics: [{ topic: 'counter', title: 'Counter', group: 'Fixture', kind: 'record', fields: [{ key: 'count' }] }] }));
  const first = await fetch(server.url + 'api/debug/presets').then(r => r.json());
  first.document.presets.find((p: any) => p.id === 'performance').cards.push('plugin.topic-fixture.counter');
  const stored = await fetch(server.url + 'api/debug/presets', { method: 'PUT', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(first) }).then(r => r.json());
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    const entry = '#debug-library [data-topic="plugin.topic-fixture.counter"]';
    await navigate(server.url + 'debug/', `!!document.querySelector('${entry}') && !document.querySelector('#debug-root').hidden`);
    await evaluate(`document.querySelector('#debug-library-tab').click()`);
    assert.equal(await evaluate(`!!document.querySelector('#debug-board [data-topic="plugin.topic-fixture.counter"]')`), true);
    await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['topic-fixture'], settings: {} }));
    server.hub.send('plugins-changed', {});
    await wait(`!document.querySelector('${entry}')`);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('#debug-library h2')).some(h=>h.textContent==='Fixture meters')`), false);
    assert.ok(await evaluate(`!!document.querySelector('#debug-library [data-topic="core.frame"]')`), 'stopped supported sources remain in Library');
    assert.ok(await evaluate(`!!document.querySelector('#debug-board [data-topic="plugin.topic-fixture.counter"]')`), 'the saved board card stays intact');
    await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: [], settings: {} }));
    await evaluate(`dispatchEvent(new Event('focus'))`);
    await wait(`!!document.querySelector('${entry}')`);
    assert.equal(await evaluate(`!!document.querySelector('#debug-board [data-topic="plugin.topic-fixture.counter"]')`), true);
    const after = await fetch(server.url + 'api/debug/presets').then(r => r.json());
    assert.deepEqual(after.document, stored.document); assert.equal(after.revision, stored.revision);
  });
});

// The request: a gear at the right of a Widgets row, shown on hover, opens checkboxes for the items of that widget's card;
// unticking one hides it, and saving the template keeps the choice. While an app runs the Widgets list keeps its stopped
// groups and rows. At about 1040 px the board shows two cards side by side. A later request: a preset saved while an app
// runs reaches that app at once, so the rows keep adding widgets, with their grips, while it runs.
test('Widgets rows choose the items a card shows, keep their layout and still add widgets while an app runs, and the board fits two cards a row at 1040 px', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await seedDefaultCards(server, FIVE_CARDS);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(20); } assert.fail(expression); };
    const machine = '#debug-board [data-topic="core.machine"]', row = '#debug-library .debug-library-row[data-topic="core.machine"]', dialog = 'dialog.debug-widget-items-dialog[open]';
    const columns = (width: number) => evaluate(`(async()=>{const board=document.querySelector('#debug-board'),panel=document.querySelector('.debug-panel');
      return {width:innerWidth,columns:getComputedStyle(board).gridTemplateColumns.split(' ').length,beside:panel.getBoundingClientRect().left>=board.getBoundingClientRect().right,
        firstRow:Array.from(board.children).filter(c=>Math.abs(c.getBoundingClientRect().top-board.children[0].getBoundingClientRect().top)<1).length};})()`).then((layout: any) => { assert.equal(layout.width, width); return layout; });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board > .app-debug-card').length===5 && !!document.querySelector('${row}')`);
    await evaluate(`document.querySelector('#debug-library-tab').click()`);
    assert.deepEqual(await columns(1040), { width: 1040, columns: 2, beside: true, firstRow: 2 }, 'two cards side by side beside the sidebar at 1040 px');
    await send('Emulation.setDeviceMetricsOverride', { width: 1001, height: 900, deviceScaleFactor: 1, mobile: false });
    assert.deepEqual(await columns(1001), { width: 1001, columns: 2, beside: true, firstRow: 2 }, 'and at the narrowest width that keeps the sidebar beside the board');
    await send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 900, deviceScaleFactor: 1, mobile: false });

    const gear = `document.querySelector('${row} > .debug-widget-items-button')`;
    assert.equal(await evaluate(`getComputedStyle(${gear}).opacity`), '0', 'the gear stays out of sight until the row is hovered');
    const point = await evaluate(`(()=>{const r=document.querySelector('${row}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await wait(`getComputedStyle(${gear}).opacity==='1'`);
    assert.deepEqual(await evaluate(`(()=>{const g=${gear},r=g.getBoundingClientRect(),row=document.querySelector('${row}').getBoundingClientRect();return {label:g.getAttribute('aria-label'),icon:!!g.querySelector('svg'),right:Math.round(row.right-r.right),inside:r.top>=row.top&&r.bottom<=row.bottom}})()`), { label: 'Machine items', icon: true, right: 5, inside: true }, 'a gear icon at the row\'s right edge');

    await evaluate(`${gear}.click()`);
    await wait(`!!document.querySelector('${dialog}')`);
    const items = () => evaluate(`Array.from(document.querySelectorAll('${dialog} label.toggle')).map(l=>[l.textContent.trim(),l.querySelector('input[type=checkbox]').checked])`);
    assert.equal(await evaluate(`document.querySelector('${dialog} #debug-widget-items-title').textContent`), 'Machine');
    assert.deepEqual(await items(), [['CPU', true], ['GPU', true], ['RAM', true], ['VRAM', true], ['Drives', true], ['History graph', true]], 'every item is shown until unticked');
    assert.equal(await evaluate(`!!document.querySelector('${machine} .app-chart-graph')`), true);
    await evaluate(`Array.from(document.querySelectorAll('${dialog} label.toggle')).find(l=>l.textContent.trim()==='History graph').querySelector('input').click()`);
    await wait(`!document.querySelector('${machine} .app-chart-graph')`);
    for (let i = 0; i < 100 && JSON.stringify((await debugLibrary(server)).document.custom?.hidden) !== JSON.stringify({ 'core.machine': ['history'] }); i++) await sleep(20);
    assert.deepEqual((await debugLibrary(server)).document.custom?.hidden, { 'core.machine': ['history'] }, 'the choice is kept with the board\'s other edits');
    await evaluate(`document.querySelector('${dialog} .ds-dialog-close').click()`);
    await wait(`!document.querySelector('dialog.debug-widget-items-dialog')`);

    await saveBoardToDefault(server, evaluate);
    const library = await debugLibrary(server);
    assert.deepEqual(library.document.presets.find((p: any) => p.id === library.document.defaultPreset).hidden, { 'core.machine': ['history'] }, 'Save preset stores the choice with the template');
    await navigate(server.url + 'debug/', `!!document.querySelector('${machine} .app-debug-machine') && !!document.querySelector('${row}')`);
    assert.equal(await evaluate(`!!document.querySelector('${machine} .app-chart-graph')`), false, 'the saved template opens without the history graph');
    await evaluate(`${gear}.click()`);
    await wait(`!!document.querySelector('${dialog}')`);
    assert.deepEqual((await items()).at(-1), ['History graph', false], 'and its gear shows the choice');
    await evaluate(`document.querySelector('${dialog} .ds-dialog-close').click()`);
    await wait(`!document.querySelector('dialog.debug-widget-items-dialog')`);

    const listed = `Array.from(document.querySelectorAll('#debug-library .debug-library-group')).map(g=>[g.querySelector('h2').textContent,Array.from(g.querySelectorAll('.debug-library-row')).map(r=>[r.dataset.topic,r.querySelector('.debug-widget-item').textContent,!!r.querySelector('.debug-widget-items-button')])])`;
    const stopped = await evaluate(listed);
    const rowsAdd = `Array.from(document.querySelectorAll('#debug-library .debug-widget-item')).every(b=>!b.disabled&&b.draggable&&!!b.querySelector('[data-app-icon="grip"]'))`;
    assert.equal(await evaluate(rowsAdd), true, 'stopped rows can be dragged onto the board');
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await wait(`document.querySelector('${machine}').dataset.reason.startsWith('The running app')`);
    assert.deepEqual(await evaluate(listed), stopped, 'a running app changes no group, row or line of the list');
    assert.equal(await evaluate(rowsAdd), true, 'running rows keep their grip and can still be dragged onto the board');
    assert.equal(await evaluate(`!!document.querySelector('${machine} .app-chart-graph')`), false, 'the running board keeps the choice');
    const boardTopics = `Array.from(document.querySelectorAll('#debug-board > .app-debug-card')).map(c=>c.dataset.topic)`, shown = await evaluate(boardTopics);
    await evaluate(`document.querySelector('#debug-library .debug-widget-item[data-topic="core.cameras"]').click()`);
    await wait(`${boardTopics}.length===${shown.length + 1}`);
    assert.deepEqual(await evaluate(boardTopics), [...shown, 'core.cameras'], 'a row clicked while the app runs adds its widget at the end of the board');
    for (let i = 0; i < 100 && !(await debugLibrary(server)).document.custom?.cards.some((card: any) => (typeof card === 'string' ? card : card.topic) === 'core.cameras'); i++) await sleep(20);
    assert.ok((await debugLibrary(server)).document.custom?.cards.some((card: any) => (typeof card === 'string' ? card : card.topic) === 'core.cameras'), 'and saves it with the board\'s other edits, ready for Save preset');
    fakeRun(server, null);
    await wait(`document.querySelector('${machine}').dataset.reason==='No app is running.'`);

    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url, `!!document.querySelector('#run-debug [data-topic="core.machine"] .app-debug-machine')`);
    assert.equal(await evaluate(`!!document.querySelector('#run-debug [data-topic="core.machine"] .app-chart-graph')`), false, 'the app\'s Debug widgets leave the history graph out too');
    assert.equal(await evaluate(`!!document.querySelector('#run-debug [data-topic="core.frame"] .app-debug-frame-chart')`), true, 'and keep what the template shows');
  });
});

test('Debug drag grips highlight full destination slots and persist their positions across grid layouts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await seedDefaultCards(server, FIVE_CARDS);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .debug-drag-handle svg').length===5`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.debug-drag-handle')).every(b=>{const r=b.getBoundingClientRect(),card=b.closest('.app-debug-card'),p=card.getBoundingClientRect(),x=card.querySelector('.debug-remove').getBoundingClientRect();return Math.abs((r.left+r.right-p.left-p.right)/2)<1&&Math.abs(r.top-x.top)<1&&Math.abs(r.height-x.height)<1&&b.querySelectorAll('circle').length===6})`), 'six-dot grips stay centered and share the close button top inset and height');
    const order = () => evaluate(`Array.from(document.querySelectorAll('#debug-board > .app-debug-card')).map(c=>c.dataset.topic)`);
    const waitOrder = async (expected: string[]) => { for (let i = 0; i < 100; i++) { if (JSON.stringify(await order()) === JSON.stringify(expected)) return; await sleep(30); } assert.deepEqual(await order(), expected); };
    const drag = async (topic: string, target: string, edge: string, commit = true) => {
      const unchanged = await order();
      const marker = await evaluate(`(()=>{const source=document.querySelector('#debug-board [data-topic="${topic}"]'),target=document.querySelector('#debug-board [data-topic="${target}"]'),r=target.getBoundingClientRect(),transfer=new DataTransfer();source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));const point={clientX:'${edge}'==='left'?r.left+2:'${edge}'==='right'?r.right-2:r.left+r.width/2,clientY:'${edge}'==='top'?r.top+2:'${edge}'==='bottom'?r.bottom-2:r.top+r.height/2};target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer,...point}));globalThis.__drag={source,target,transfer,point};const s=getComputedStyle(target,'::after'),after=target.getBoundingClientRect();return {slot:target.hasAttribute('data-drop-slot'),outline:getComputedStyle(target).outlineStyle,fullSize:Math.abs(parseFloat(s.width)-r.width)<3&&Math.abs(parseFloat(s.height)-r.height)<3,filled:s.backgroundColor!=='rgba(0, 0, 0, 0)',hidden:Array.from(target.children).every(c=>getComputedStyle(c).visibility==='hidden'),steady:r.left===after.left&&r.top===after.top&&r.width===after.width&&r.height===after.height}})()`);
      assert.deepEqual(marker, { slot: true, outline: 'none', fullSize: true, filled: true, hidden: true, steady: true }, 'a filled widget-sized slot replaces the target contents without a line, outline or reflow');
      assert.deepEqual(await order(), unchanged, 'preview does not reorder the board');
      await evaluate(`(()=>{const {source,target,transfer,point}=__drag;${commit ? "target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer,...point}));" : ''}source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:transfer}));})()`);
      assert.equal(await evaluate(`document.querySelectorAll('#debug-board [data-drop-slot]').length`), 0, 'drop and cancellation clear the marker');
    };
    await drag('core.frame', 'core.machine', 'top');
    await waitOrder(['core.session', 'core.machine', 'core.frame', 'core.renderer', 'core.system']);
    await drag('core.frame', 'core.session', 'right');
    await waitOrder(['core.frame', 'core.session', 'core.machine', 'core.renderer', 'core.system']);
    await send('Emulation.setDeviceMetricsOverride', { width: 650, height: 1000, deviceScaleFactor: 1, mobile: false });
    await drag('core.renderer', 'core.session', 'bottom');
    await waitOrder(['core.frame', 'core.renderer', 'core.session', 'core.machine', 'core.system']);
    const before = await fetch(server.url + 'api/debug/presets').then(r => r.json());
    await drag('core.frame', 'core.session', 'top', false);
    assert.equal((await fetch(server.url + 'api/debug/presets').then(r => r.json())).revision, before.revision, 'cancelled drags never save');
    await evaluate(`document.querySelector('[data-topic="core.machine"] .debug-drag-handle').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))`);
    await waitOrder(['core.frame', 'core.renderer', 'core.machine', 'core.session', 'core.system']);
    assert.equal(await evaluate(`document.activeElement.closest('.app-debug-card')?.dataset.topic`), 'core.machine', 'keyboard moves retain handle focus');
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .debug-drag-handle').length===5`);
    assert.deepEqual(await order(), ['core.frame', 'core.renderer', 'core.machine', 'core.session', 'core.system']);
  });
});

test('empty Debug surfaces share styling and palette rows align with shared section headings', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server = await fixture(t);
  const store = await fetch(server.url + 'api/debug/presets').then(r => r.json());
  store.document.presets.find((p: any) => p.id === store.document.defaultPreset).cards = [];
  const saved = await fetch(server.url + 'api/debug/presets', { method: 'PUT', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(store) });
  assert.equal(saved.status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(server.url + 'debug/', `!!document.querySelector('.debug-board-empty')`);
    const style = await evaluate(`(()=>{const e=document.querySelector('.debug-board-empty'),s=getComputedStyle(e);return {text:e.textContent,shared:e.classList.contains('empty-note'),border:s.borderStyle,align:s.textAlign,font:s.fontSize,padding:s.padding}})()`);
    assert.equal(style.text, 'Drag widgets here.');
    assert.equal(style.shared, true); assert.equal(style.border, 'dashed'); assert.equal(style.align, 'center');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.debug-widget-item')).every(e=>{const a=e.children[0].getBoundingClientRect(),b=e.children[1].getBoundingClientRect();return Math.abs((a.top+a.height/2)-(b.top+b.height/2))<1})`),'grips and labels share a vertical center');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.debug-library-group>h2')).every(e=>getComputedStyle(e).textTransform==='uppercase')`),'palette uses shared uppercase section headings');
    const paletteSpacing = await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('.debug-library-group')),first=groups[0].querySelector('h2');return {first:first.getBoundingClientRect().top-document.querySelector('.debug-panel-tabs').getBoundingClientRect().bottom,height:first.getBoundingClientRect().height,sidebarTop:parseFloat(getComputedStyle(document.querySelector('#debug-sidebar')).paddingTop)}})()`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    const hands = '#settings-sections [data-settings-section="hands"]';
    await navigate(server.url, `document.querySelector('#run-debug-empty')?.textContent==='No widgets added.' && !!document.querySelector('${hands} h2')`);
    // In the console the same note is plain centred text on the drawer surface (no dashed box), at the shared size.
    assert.deepEqual(await evaluate(`(()=>{const e=document.querySelector('#run-debug-empty'),s=getComputedStyle(e);return {border:s.borderStyle,align:s.textAlign,font:s.fontSize,padding:s.padding}})()`), { border:'none',align:style.align,font:style.font,padding:style.padding });
    const handsSpacing = await evaluate(`({height:document.querySelector('${hands} h2').getBoundingClientRect().height})`);
    // Widgets starts at the sidebar's shared top padding, the same as the Overlay tab, not at the section gap.
    assert.ok(Math.abs(paletteSpacing.first-paletteSpacing.sidebarTop)<1, JSON.stringify({paletteSpacing,handsSpacing}));
    assert.equal(paletteSpacing.height,handsSpacing.height);
  });
});

test('leaving Debug stops its preview session but never an ordinary app', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000},async t=>{
  const server=await fixture(t);let stopped=0;
  const run=(id:string)=>(server.panel.runner as any).s={...server.panel.runner.state(),projectId:id,phase:'running'};
  server.panel.runner.stop=async()=>{stopped++;(server.panel.runner as any).s={...server.panel.runner.state(),projectId:null,phase:'idle'};server.panel.runner.emit('state',server.panel.runner.state());};
  run('debug:background');
  await withBrowser(async({navigate})=>{
    await navigate(server.url+'debug/',`document.querySelector('#debug-live-state')?.textContent==='Running'&&!document.querySelector('#debug-root').hidden`);
    await navigate(server.url,`!!document.querySelector('#projects .proj')`);
    for(let i=0;i<100&&stopped===0;i++)await sleep(20);
    assert.equal(stopped,1,'navigation sends a keepalive stop for the diagnostic session');
    run('sample');await navigate(server.url+'debug/',`document.querySelector('#debug-live-state')?.textContent==='Busy'&&!document.querySelector('#debug-root').hidden`);
    await navigate(server.url,`!!document.querySelector('#projects .proj')`);await sleep(50);assert.equal(stopped,1,'ordinary Apps runs are not stopped when leaving Debug');
  });
});

test('Apps rename uses the shared name field without changing font size or row height', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000},async t=>{
  const server=await fixture(t);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(server.url,`!!document.querySelector('.proj[data-id="sample"] .name')`);
    const before=await evaluate(`(()=>{const p=document.querySelector('.proj[data-id="sample"]');return{font:getComputedStyle(p.querySelector('.name')).fontSize,left:p.querySelector('.name').getBoundingClientRect().left,height:p.getBoundingClientRect().height}})()`);
    const rename=async()=>evaluate(`document.querySelector('.proj[data-id="sample"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:150}));document.querySelector('#ctx-menu [data-act=rename]').click()`);
    await rename();
    assert.deepEqual(await evaluate(`(()=>{const p=document.querySelector('.proj[data-id="sample"]'),i=p.querySelector('.ds-name-editor input');return{font:getComputedStyle(i).fontSize,weight:getComputedStyle(i).fontWeight,height:p.getBoundingClientRect().height,actions:p.querySelectorAll('.ds-name-editor-actions button').length}})()`),{font:before.font,weight:'400',height:before.height,actions:2});
    // A focused field shows one ring (control-panel spec): the rename field takes the shared accent selection ring, with no outer outline.
    assert.deepEqual(await evaluate(`(()=>{const i=document.querySelector('.proj[data-id="sample"] .rename'),s=getComputedStyle(i),c=document.createElement('span');c.style.color='var(--accent)';document.body.append(c);const accent=getComputedStyle(c).color;c.remove();return{focused:document.activeElement===i,outline:s.outlineStyle,border:s.borderTopColor===accent,ring:s.boxShadow.includes(accent)&&s.boxShadow.includes('inset')}})()`),{focused:true,outline:'none',border:true,ring:true},'Apps rename shows the shared one-ring focus');
    assert.ok(await evaluate(`(()=>{const p=document.querySelector('.proj[data-id="sample"]'),i=p.querySelector('.rename'),s=getComputedStyle(p);return Math.abs(p.getBoundingClientRect().right-i.getBoundingClientRect().right-parseFloat(s.paddingRight)-parseFloat(s.borderRightWidth))<.5})()`),'rename fills the right edge without an unused badge-column gap');
    assert.ok(await evaluate(`(()=>{const i=document.querySelector('.proj[data-id="sample"] .rename'),s=getComputedStyle(i);return Math.abs(i.getBoundingClientRect().left+parseFloat(s.borderLeftWidth)+parseFloat(s.paddingLeft)-${before.left})<.5})()`),'rename text keeps the exact original horizontal anchor');
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="sample"] .rename').value='Discarded';document.querySelector('.proj[data-id="sample"] [data-name-cancel]').click();!!document.querySelector('.proj[data-id="sample"] .rename')`),false,'Cancel removes the editor in the same click, without waiting for a server refresh');
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="sample"] .name').textContent`),'sample');
    await rename();
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="sample"] .rename').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));!!document.querySelector('.proj[data-id="sample"] .rename')`),false,'Escape cancels synchronously too');
    await rename();await evaluate(`document.querySelector('.proj[data-id="sample"] .rename').value='Renamed sample';document.querySelector('.proj[data-id="sample"] [data-name-apply]').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.querySelector('.proj[data-id="sample"] .name')?.textContent==='Renamed sample'`))break;await sleep(20)}
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="sample"] .name').textContent`),'Renamed sample');
    await navigate(server.url,`document.querySelector('.proj[data-id="sample"] .name')?.textContent==='Renamed sample'`);
  });
});

test('overlay keeps sparse Camera widgets to one block and widened widgets to two blocks', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server=await fixture(t);
  const compile=(source:string)=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const model='data:text/javascript;base64,'+Buffer.from(compile(await fs.readFile(path.join(REPO,'packages/runtime/src/debug-overlay.ts'),'utf8'))).toString('base64');
  const renderer=compile(await fs.readFile(path.join(REPO,'packages/runtime/src/debug-overlay-dom.ts'),'utf8')).replace('./debug-overlay.ts',model);
  const module='data:text/javascript;base64,'+Buffer.from(renderer).toString('base64');
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
    await navigate(server.url+'debug/',`!!document.querySelector('#debug-root')&&!document.querySelector('#debug-root').hidden`);
    await evaluate(`{const s=document.createElement('style');s.textContent='canvas{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important}button{color:magenta!important}';document.head.append(s);}`);
    await evaluate(`import(${JSON.stringify(module)}).then(async m=>{globalThis.__overlay=await m.mountOverlay({shortcut:'Ctrl+KeyD',module:location.origin+'/debug/tools/cards.mjs',charts:location.origin+'/charts/index.js',preset:{id:'cameras',name:'Cameras',cards:[{id:'rgb',topic:'core.cameras',camera:{device:null,mode:'rgb'}},{id:'ir',topic:'core.cameras',camera:{device:null,mode:'ir'}},{id:'system',topic:'core.system',width:'fill'},'core.frame'],overlay:{position:'center',size:'medium',opacity:.7}}},'ws://127.0.0.1:1/',false,undefined,{list:async()=>{await new Promise(resolve=>setTimeout(resolve,120));return[{id:'cameras',name:'Cameras'},{id:'performance',name:'Performance'}]},select:async id=>{globalThis.__selectedPreset=id},dispose(){}});globalThis.__overlayRoot=document.querySelector('.app-debug-overlay-host').shadowRoot.querySelector('.app-debug-overlay')})`);
    await sleep(100);
    const geometry=await evaluate(`(()=>{const root=__overlayRoot,widgets=Array.from(root.querySelectorAll('.app-debug-card')),r=widgets.map(w=>w.getBoundingClientRect()),sheet=widgets[0].parentElement,s=getComputedStyle(sheet);return{columns:s.gridTemplateColumns.split(' ').length,widths:r.map(x=>x.width),gap:parseFloat(s.columnGap),maxHeight:Math.max(...r.map(x=>x.height)),viewport:innerWidth,labels:Array.from(root.querySelectorAll('.app-debug-image-label')).map(e=>e.textContent),cameraBottom:r[0].bottom-widgets[0].querySelector('.app-debug-image').getBoundingClientRect().bottom,padding:parseFloat(getComputedStyle(widgets[0]).paddingBottom)+parseFloat(getComputedStyle(widgets[0]).borderBottomWidth),stripes:Array.from(widgets[2].querySelectorAll('dt,dd')).slice(0,4).map(e=>getComputedStyle(e).backgroundColor)}})()`);
    assert.equal(geometry.columns,4);assert.deepEqual(geometry.labels,['RGB','IR']);
    assert.ok(Math.abs(geometry.cameraBottom-geometry.padding)<1,'Camera ends with normal card padding, not an empty caption row');
    assert.equal(geometry.stripes[0],geometry.stripes[1],'one subtle stripe connects each System label and value');
    assert.notEqual(geometry.stripes[0],geometry.stripes[2]);assert.equal(geometry.stripes[2],geometry.stripes[3]);assert.match(geometry.stripes[0],/0\.04/);
    assert.ok(geometry.widths[0]<geometry.viewport/3);assert.equal(geometry.widths[0],geometry.widths[1]);
    assert.ok(Math.abs(geometry.widths[2]-(geometry.widths[0]*2+geometry.gap))<1,'System occupies two blocks, not the whole viewport');
    assert.ok(geometry.maxHeight<600,'camera previews do not balloon to screen height');
    const previous=await evaluate(`globalThis.__overlayCamera=__overlayRoot.querySelector('canvas');const r=__overlayRoot.querySelector('input[type=range]');r.value='.32';r.dispatchEvent(new Event('input',{bubbles:true}));__overlayCamera===__overlayRoot.querySelector('canvas')`);
    assert.equal(previous,true,'runtime opacity controls retain widget instances');
    assert.equal(await evaluate(`__overlayRoot.style.getPropertyValue('--overlay-surface')`),'rgba(22,28,37,0.32)');
    assert.equal(await evaluate(`__overlayRoot.querySelectorAll('select').length`),0,'dropdowns render in DOM instead of a host OS popup');
    assert.ok(await evaluate(`Array.from(__overlayRoot.querySelectorAll('canvas')).every(c=>{const r=c.getBoundingClientRect(),p=c.closest('.app-debug-card').getBoundingClientRect();return getComputedStyle(c).position==='static'&&r.left>=p.left&&r.right<=p.right+1&&r.top>=p.top&&r.bottom<=p.bottom+1})`),'app canvas rules cannot escape into widget charts');
    const rangePoint=await evaluate(`(()=>{const r=__overlayRoot.querySelector('input[type=range]').getBoundingClientRect();globalThis.__dragValues=[];__overlayRoot.querySelector('input[type=range]').addEventListener('input',e=>__dragValues.push(e.target.value));return{x:r.left+r.height/2,y:r.top+r.height/2,width:r.width-r.height}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:rangePoint.x,y:rangePoint.y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:rangePoint.x,y:rangePoint.y,button:'left',clickCount:1});
    for(const fraction of [.2,.4,.6,.8])await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:rangePoint.x+rangePoint.width*fraction,y:rangePoint.y,buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:rangePoint.x+rangePoint.width*.8,y:rangePoint.y,button:'left',clickCount:1});
    assert.equal(await evaluate(`__overlayRoot.querySelector('input[type=range]').value`),'0.8');assert.ok(await evaluate(`__dragValues.length>=4`),'slider updates continuously through the drag');
    await evaluate(`__overlayRoot.querySelector('[data-number-step=up]').click()`);assert.equal(await evaluate(`__overlayRoot.querySelector('input[type=range]').value`),'0.81');
    assert.equal(await evaluate(`(()=>{const input=__overlayRoot.querySelector('input[type=range]'),r=input.getBoundingClientRect(),x=r.left+r.height/2,w=r.width-r.height,y=r.top+r.height/2;input.dispatchEvent(new PointerEvent('pointerdown',{pointerId:99,button:0,clientX:x+w*.2,clientY:y,bubbles:true,composed:true}));document.dispatchEvent(new PointerEvent('pointermove',{pointerId:99,clientX:x+w*.6,clientY:y,bubbles:true,composed:true}));document.dispatchEvent(new PointerEvent('pointerup',{pointerId:99,bubbles:true,composed:true}));return input.value})()`),'0.6','hand-emulated pointer events drag the slider without relying on native trusted input defaults');
    assert.equal(await evaluate(`getComputedStyle(__overlayRoot.querySelector('input[type=number]')).appearance`),'textfield','native spin arrows are replaced by the shared stepper');
    const clickOverlay=async(selector:string)=>{const p=await evaluate(`(()=>{const r=__overlayRoot.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});};
    const fieldWidths=await evaluate(`Array.from(__overlayRoot.querySelectorAll('.app-select-button')).map(button=>button.offsetWidth)`);
    const toolbarHeight=await evaluate(`__overlayRoot.querySelector('[role=toolbar]').getBoundingClientRect().height`);
    await clickOverlay('[aria-label="Overlay position"]');
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay position"]').getAttribute('aria-expanded')`),'true');
    await clickOverlay('[aria-label="Position"] [data-value="horizontal:left"]');
    assert.equal(await evaluate(`__overlayRoot.querySelector('.app-debug-grid').style.left`),'0px');
    await clickOverlay('[aria-label="Overlay size"]');await clickOverlay('[aria-label="Size"] [data-value=large]');
    assert.match(await evaluate(`__overlayRoot.querySelector('.app-debug-grid').style.transform`),/scale\(1\.25\)/);
    assert.ok(Math.abs(await evaluate(`__overlayRoot.querySelector('[role=toolbar]').getBoundingClientRect().height`)-toolbarHeight*1.25)<1,'Size scales the toolbar and controls too');
    await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay position"]').click();__overlayRoot.getRootNode().activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));__overlayRoot.getRootNode().activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay position"] span').textContent`),'Top · Left');
    await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay preset"]').click()`);await sleep(220);
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay preset"]').getAttribute('aria-expanded')`),'true','the menu remains open while asynchronously loaded presets replace its rows');
    await clickOverlay('[aria-label="Preset"] [data-value=performance]');
    assert.equal(await evaluate(`__selectedPreset`),'performance');
    assert.deepEqual(await evaluate(`Array.from(__overlayRoot.querySelectorAll('.app-select-button')).map(button=>button.offsetWidth)`),fieldWidths,'longest-option sizing survives Position/Size choices and async Preset refresh');
    assert.ok(await evaluate(`Array.from(__overlayRoot.querySelectorAll('.app-select-sizer')).every(sizer=>sizer.getAttribute('aria-hidden')==='true')`),'intrinsic size labels do not duplicate accessible names');
    await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay position"]').click();__overlayRoot.querySelector('[aria-label="Position"] [data-value="vertical:center"]').click()`);
    assert.ok(await evaluate(`Array.from(__overlayRoot.querySelectorAll('.app-debug-card')).every(c=>{const r=c.getBoundingClientRect();return r.left>=-.5&&r.right<=innerWidth+.5})`),'large centered cards stay within the display');
    await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay size"]').click();__overlayRoot.getRootNode().activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay size"]').getAttribute('aria-expanded')`),'false');
    await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay size"]').click();document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}))`);
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay size"]').getAttribute('aria-expanded')`),'false');
    await evaluate(`{const r=__overlayRoot.querySelector('input[type=range]');r.value='0';r.dispatchEvent(new Event('input',{bubbles:true}));}`);
    assert.equal(await evaluate(`getComputedStyle(__overlayRoot.querySelector('.app-debug-card')).borderTopColor`),'rgba(43, 52, 65, 0)','zero opacity hides the widget outline without changing border width');
    await evaluate(`__overlay.rebuild(true)`);assert.equal(await evaluate(`__overlayRoot.querySelectorAll('[aria-label="Overlay position"]').length`),2);
    await evaluate(`__overlay.dispose()`);assert.equal(await evaluate(`document.querySelector('.app-debug-overlay-host')`),null);
  });
});

// Intent, as requested: switching presets in the app fades the old cards out and the new ones in under the same toolbar, the
// shortcut fades the whole overlay in and out, and Opacity fades the toolbar like the cards, the Camera image area among
// them, while the toolbar's dropdowns and number field stay solid; with reduced motion each is a cut.
test('in-app preset switches and the shortcut fade the overlay, Opacity fades its toolbar but not its dropdowns and whitens its text, and reduced motion cuts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server=await fixture(t);
  const compile=(source:string)=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const model='data:text/javascript;base64,'+Buffer.from(compile(await fs.readFile(path.join(REPO,'packages/runtime/src/debug-overlay.ts'),'utf8'))).toString('base64');
  const renderer='data:text/javascript;base64,'+Buffer.from(compile(await fs.readFile(path.join(REPO,'packages/runtime/src/debug-overlay-dom.ts'),'utf8')).replace('./debug-overlay.ts',model)).toString('base64');
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
    // Chrome reads reduced motion from the system, and Windows Server runners turn animation effects off, so the moving steps
    // pin the preference rather than inherit the machine's.
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await navigate(server.url+'debug/',`!!document.querySelector('#debug-root')&&!document.querySelector('#debug-root').hidden`);
    await evaluate(`Promise.all([import(${JSON.stringify(model)}),import(${JSON.stringify(renderer)})]).then(([model,dom])=>{
      const config=(id,name,cards)=>({shortcut:'Ctrl+KeyD',module:location.origin+'/debug/tools/cards.mjs',charts:location.origin+'/charts/index.js',preset:{id,name,cards,overlay:{position:'top',size:'medium',opacity:.7}}});
      globalThis.__configs={performance:config('performance','Performance',['core.frame','core.renderer','core.session']),system:config('system','System',['core.system']),cameras:config('cameras','Cameras',[{id:'rgb',topic:'core.cameras',camera:{device:null,mode:'rgb'}},'core.frame'])};
      globalThis.__overlay=new model.DebugOverlay(__configs.performance,'ws://127.0.0.1:1/',false,(...args)=>dom.mountOverlay(...args));
      __overlay.setLiveControls({list:async()=>[{id:'performance',name:'Performance'},{id:'system',name:'System'}],select:id=>__overlay.setConfig(__configs[id]),dispose(){}});
      globalThis.__shadow=()=>document.querySelector('.app-debug-overlay-host')?.shadowRoot??null;
      // Each running animation by what it moves: the overlay root, or a card by its title, with the opacity it ends at.
      globalThis.__moves=()=>(__shadow()?.getAnimations()??[]).map(animation=>{const target=animation.effect.target,frames=animation.effect.getKeyframes();return{target:target.matches('.app-debug-overlay')?'overlay':target.querySelector('.app-debug-card-title')?.textContent,from:frames.length>1?frames[0].opacity:null,to:frames.at(-1).opacity}}).sort((a,b)=>String(a.target).localeCompare(String(b.target)));
      globalThis.__shortcut=()=>__overlay.handleShortcut(new KeyboardEvent('keydown',{code:'KeyD',ctrlKey:true,cancelable:true}));
    })`);
    // Each step reads the animations in the same task that starts them, so none can have finished.
    const shown=await evaluate(`__shortcut().then(()=>__moves())`);
    const byTarget=(a,b)=>a.target.localeCompare(b.target);assert.deepEqual(shown.slice().sort(byTarget),[{target:'overlay',from:'0',to:'1'},{target:'FPS',from:'0',to:'1'},{target:'Renderer',from:'0',to:'1'},{target:'Session',from:'0',to:'1'}].sort(byTarget),'the shortcut fades the overlay and its cards in');
    await evaluate(`Promise.all(__shadow().getAnimations().map(animation=>animation.finished))`);
    await evaluate(`{const r=__shadow().querySelector('input[type=range]');r.value='.32';r.dispatchEvent(new Event('input',{bubbles:true}));}`);
    const surfaces=await evaluate(`[getComputedStyle(__shadow().querySelector('[role=toolbar]')).backgroundColor,getComputedStyle(__shadow().querySelector('.app-debug-card')).backgroundColor]`);
    assert.deepEqual(surfaces,['rgba(22, 28, 37, 0.32)','rgba(22, 28, 37, 0.32)'],'Opacity sets the toolbar\'s background as it sets the cards\'');
    // The overlay's field surface token is #1d2531.
    const fields=await evaluate(`[...new Set(Array.from(__shadow().querySelectorAll('[role=toolbar] .app-select-button, [aria-label="Overlay opacity percent"]'),field=>getComputedStyle(field).backgroundColor))]`);
    assert.deepEqual(fields,['rgb(29, 37, 49)'],'the dropdowns and the number field keep their solid background');
    const toolbar=await evaluate(`globalThis.__toolbar=__shadow().querySelector('[role=toolbar]');__shadow().querySelector('[aria-label="Overlay preset"]').click();new Promise(resolve=>setTimeout(resolve,50)).then(()=>{__shadow().querySelector('[role=option][data-value="system"]').click();return __moves();})`);
    assert.deepEqual(toolbar,[{target:'FPS',from:null,to:'0'},{target:'Renderer',from:null,to:'0'},{target:'Session',from:null,to:'0'}],'choosing System fades the Performance cards out');
    const switched=await evaluate(`new Promise(resolve=>{const wait=()=>__shadow().querySelector('.app-debug-card-title')?.textContent==='System'?resolve(__moves()):requestAnimationFrame(wait);wait();})`);
    assert.deepEqual(switched,[{target:'System',from:'0',to:'1'}],'then fades the System card in');
    assert.deepEqual(await evaluate(`[__toolbar===__shadow().querySelector('[role=toolbar]'),__shadow().querySelector('[aria-label="Overlay preset"] span').textContent,getComputedStyle(__toolbar).backgroundColor]`),[true,'System','rgba(22, 28, 37, 0.32)'],'the toolbar and its Opacity stay through the switch');
    // Intent, as requested: at Opacity 0 every text the overlay draws is white, so it reads over the scene without a grey
    // label beside a lighter value. The stylesheet's label grey is #97a2b3 and its text #e3e8ef; at 25% they are halfway to white.
    const textColors=(opacity:string)=>evaluate(`(()=>{const r=__shadow().querySelector('input[type=range]');r.value='${opacity}';r.dispatchEvent(new Event('input',{bubbles:true}));
      const texts=Array.from(__shadow().querySelectorAll('.app-debug-card *, [role=toolbar] *')).filter(e=>e.checkVisibility()&&Array.from(e.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()));
      return{all:[...new Set(texts.map(e=>getComputedStyle(e).color))],title:getComputedStyle(__shadow().querySelector('.app-debug-card-title')).color,value:getComputedStyle(__shadow().querySelector('.app-debug-card')).color}})()`);
    assert.deepEqual((await textColors('0')).all,['rgb(255, 255, 255)'],'at Opacity 0 every overlay text is white');
    assert.deepEqual(await textColors('.25').then(({title,value})=>[title,value]),['rgb(203, 209, 217)','rgb(241, 244, 247)'],'at 25% labels and values are halfway to white');
    assert.deepEqual(await textColors('.7').then(({title,value})=>[title,value]),['rgb(151, 162, 179)','rgb(227, 232, 239)'],'from 50% up the labels keep their grey');
    const hidden=await evaluate(`Promise.all(__shadow().getAnimations().map(animation=>animation.finished)).then(()=>{__shortcut();return __moves();})`);
    assert.deepEqual(hidden,[{target:'overlay',from:null,to:'0'}],'the shortcut fades the overlay out');
    assert.equal(await evaluate(`Promise.all(__shadow().getAnimations().map(animation=>animation.finished)).then(()=>new Promise(resolve=>setTimeout(resolve,0))).then(()=>!!document.querySelector('.app-debug-overlay-host'))`),false,'and removes it once faded');

    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.deepEqual(await evaluate(`__shortcut().then(()=>[__moves(),__shadow().querySelectorAll('.app-debug-card').length])`),[[],1],'with reduced motion the overlay appears at once');
    assert.deepEqual(await evaluate(`__overlay.setConfig(__configs.performance).then(()=>[__moves(),Array.from(__shadow().querySelectorAll('.app-debug-card-title'),title=>title.textContent)])`),[[],['FPS','Renderer','Session']],'a switch swaps the cards at once');
    assert.equal(await evaluate(`(__shortcut(),Promise.resolve().then(()=>new Promise(resolve=>setTimeout(resolve,0)))).then(()=>!!document.querySelector('.app-debug-overlay-host'))`),false,'and the shortcut hides it at once');
    // Intent, as requested: the Camera widget's image area with no stream follows Opacity like the cards, and at Opacity 0 no
    // widget text stays grey or dimmed: not the Camera's labels, nor the Performance group labels, nor a widget with no readings yet.
    await evaluate(`__shortcut().then(()=>__overlay.setConfig(__configs.cameras))`);
    const widgets=(opacity:string)=>evaluate(`(()=>{const r=__shadow().querySelector('input[type=range]');r.value='${opacity}';r.dispatchEvent(new Event('input',{bubbles:true}));
      const texts=Array.from(__shadow().querySelectorAll('.app-debug-card *')).filter(e=>e.checkVisibility()&&Array.from(e.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()));
      const shown=e=>{let product=1;for(let at=e;!at.matches('.app-debug-grid');at=at.parentElement)product*=Number(getComputedStyle(at).opacity);return Math.round(product*100)/100};
      return{titles:Array.from(__shadow().querySelectorAll('.app-debug-card-title'),title=>title.textContent),image:getComputedStyle(__shadow().querySelector('.app-debug-image')).backgroundColor,colors:[...new Set(texts.map(e=>getComputedStyle(e).color))],shown:[...new Set(texts.map(shown))]}})()`);
    const idle=await widgets('.32');
    assert.deepEqual([idle.titles,idle.image],[['Camera','FPS'],'rgba(10, 10, 10, 0.32)'],'Opacity sets the Camera image area\'s background');
    assert.deepEqual(await widgets('0'),{titles:['Camera','FPS'],image:'rgba(10, 10, 10, 0)',colors:['rgb(255, 255, 255)'],shown:[1]},'at Opacity 0 every widget text is white and shown in full');
    await evaluate(`__overlay.dispose()`);
  });
});

test('widget resizing snaps between one and two blocks with cancellation and saved read-only sizing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const server = await fixture(t);
  await seedDefaultCards(server, FIVE_CARDS);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for(let i=0;i<150;i++){if(await evaluate(expression))return;await sleep(20);}assert.fail(expression); };
    const storedWidth = async (width: string) => { for(let i=0;i<100;i++){const s=await fetch(server.url+'api/debug/presets').then(r=>r.json());if(s.document.custom?.cards.find((c:any)=>c.id==='core.system')?.width===width)return s.revision;await sleep(20);}assert.fail('width not persisted: '+width); };
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1100,deviceScaleFactor:1,mobile:false});
    await navigate(server.url+'debug/',`!!document.querySelector('#debug-board [data-instance="core.system"] .debug-size-handle')`);
    const selector='#debug-board [data-instance="core.system"]';
    assert.ok(await evaluate(`document.querySelector('${selector}').getBoundingClientRect().width<document.querySelector('#debug-board').getBoundingClientRect().width/1.5`));
    const drag = async (delta: number, cancel=false) => {
      const p=await evaluate(`(()=>{const button=document.querySelector('${selector} .debug-size-handle'),r=button.getBoundingClientRect();globalThis.__resizeTrace=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','click'])button.addEventListener(type,e=>__resizeTrace.push({type,x:e.clientX,y:e.clientY,width:button.parentElement?.dataset.width,detail:e.detail}));return{x:r.left+r.width/2,y:r.top+r.height/2,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.className}})()`);
      assert.ok(p.hit?.includes('debug-size-handle'),JSON.stringify(p));
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+delta,y:p.y,button:'left',buttons:1});
      if(cancel)await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+delta,y:p.y,button:'left',buttons:0,clickCount:1});
    };
    await evaluate(`globalThis.__chartBeforeResize=document.querySelector('.app-debug-frame-chart canvas')`);
    await drag(80);
    assert.equal(await evaluate(`document.querySelector('${selector}').dataset.width`),'fill',JSON.stringify(await evaluate(`__resizeTrace`)));
    const revision=await storedWidth('fill');
    assert.equal(await evaluate(`__chartBeforeResize===document.querySelector('.app-debug-frame-chart canvas')`),true,'resizing does not remount live widgets or discard chart history');
    assert.ok(await evaluate(`(()=>{const board=document.querySelector('#debug-board'),s=getComputedStyle(board),tracks=s.gridTemplateColumns.split(' ').map(parseFloat),expected=tracks[0]*Math.min(2,tracks.length)+(tracks.length>1?parseFloat(s.columnGap):0);return Math.abs(document.querySelector('${selector}').getBoundingClientRect().width-expected)<1})()`));
    assert.equal(await evaluate(`document.querySelector('${selector}').style.width`),'','sizing never writes arbitrary pixel widths');
    await drag(-80,true);await sleep(80);
    assert.equal(await evaluate(`document.querySelector('${selector}').dataset.width`),'fill');
    assert.equal((await fetch(server.url+'api/debug/presets').then(r=>r.json())).revision,revision,'Escape cancels resizing without saving');
    await evaluate(`document.querySelector('${selector} .debug-size-handle').focus()`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await storedWidth('block');
    await evaluate(`document.querySelector('${selector} .debug-size-handle').click()`);await storedWidth('fill');
    await navigate(server.url+'debug/',`document.querySelector('${selector}')?.dataset.width==='fill'`);
    // The presets menu closes on a window resize, and Chrome sends this change's resize event at a later frame: on a
    // loaded runner that frame came after the click that opened the menu, and closed it again. `void` keeps evaluate,
    // which awaits a returned promise, from waiting here for a resize that only the next command causes.
    await evaluate(`void(globalThis.__resized=new Promise(resolve=>addEventListener('resize',()=>resolve(innerWidth),{once:true})))`);
    await send('Emulation.setDeviceMetricsOverride',{width:700,height:1100,deviceScaleFactor:1,mobile:false});
    assert.equal(await evaluate(`__resized`),700,'the page has its resize event before the presets menu opens');
    assert.ok(await evaluate(`Math.abs(document.querySelector('${selector}').getBoundingClientRect().width-document.querySelector('#debug-board').getBoundingClientRect().width)<1`));
    await saveBoardToDefault(server, evaluate);
    await evaluate(`localStorage.setItem('panel.selected','sample');`);
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url,`document.querySelector('#run-debug [data-instance="core.system"]')?.dataset.width==='fill'`);
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .debug-size-handle').length`),0);
    assert.ok(await evaluate(`Math.abs(document.querySelector('#run-debug [data-instance="core.system"]').getBoundingClientRect().width-document.querySelector('#run-debug').getBoundingClientRect().width)<1`));
  });
});

test('palette adds independent camera instances and saves gear options without app editing controls', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i=0;i<150;i++) { if(await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-library button[data-topic="core.cameras"]')`);
    assert.equal(await evaluate(`document.querySelectorAll('#debug-library input[type=checkbox]').length`), 0);
    assert.equal(await evaluate(`document.querySelector('#debug-library button[data-topic="core.cameras"]').draggable`), true);
    await evaluate(`const item=document.querySelector('#debug-library button[data-topic="core.cameras"]'),board=document.querySelector('#debug-board');for(let i=0;i<2;i++){const dataTransfer=new DataTransfer();item.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));board.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer}));board.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}));item.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));}`);
    await wait(`document.querySelectorAll('#debug-board [data-topic="core.cameras"]').length===2`);
    const ids = await evaluate(`Array.from(document.querySelectorAll('#debug-board [data-topic="core.cameras"]')).map(e=>e.dataset.instance)`);
    assert.notEqual(ids[0],ids[1]);
    assert.equal(await evaluate(`document.querySelectorAll('#debug-board .app-debug-camera-controls').length`),0);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#debug-board [data-topic="core.cameras"] .app-debug-card-tools')).every(e=>e.firstElementChild.matches('.app-debug-widget-settings-button')&&e.lastElementChild.matches('.debug-remove'))`));
    await evaluate(`document.querySelector('#debug-board [data-instance="${ids[1]}"] .app-debug-widget-settings-button').click();const mode=document.querySelector('.app-debug-widget-settings:not([hidden]) .app-debug-camera-mode');mode.value='ir';mode.dispatchEvent(new Event('change',{bubbles:true}))`);
    await wait(`document.querySelector('#debug-board [data-instance="${ids[1]}"] .app-debug-image-label').textContent==='IR'`);
    for(let i=0;i<100;i++){const doc=await fetch(server.url+'api/debug/presets').then(r=>r.json());if(doc.document.custom?.cards.find((c:any)=>c.id===ids[1])?.camera?.mode==='ir')break;if(i===99)assert.fail('camera choice was not saved');await sleep(20);}
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board [data-topic="core.cameras"]').length===2`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#debug-board [data-topic="core.cameras"] .app-debug-image-label')).map(e=>e.textContent)`),['RGB','IR']);
    await saveBoardToDefault(server, evaluate);
    await evaluate(`localStorage.setItem('panel.selected','sample');`);
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url, `document.querySelectorAll('#run-debug [data-topic="core.cameras"]').length===2`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#run-debug [data-topic="core.cameras"] .app-debug-image-label')).map(e=>e.textContent)`),['RGB','IR']);
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-widget-settings-button,#run-debug select').length`),0);
  });
});

test('sidebar cards fit active content across Apps, Plugins, Settings, Design, Hands and Debug', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t, 'enabled', true, true, {
    available: true, core: { available: true, branch: 'main', tip: '3718e62762c9d4c95dd43fdb3928dcfc8deb317c', checkedMs: Date.now() }, workspace: null,
  });
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1400,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample')`});
    for(const [route,selector] of [['','#projects'],['plugins/','#plugin-nav'],['settings/','#settings-nav'],['design','#design-nav'],['hands/','.hands-panel'],['debug/','#debug-sidebar']]){
      const panel = `document.querySelector('${selector}')`;
      const ready = route === '' ? `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('#new-project')`
        : route === 'hands/' ? `!!document.querySelector('[data-field="sizeFactor"]')?.value`
        : route.startsWith('design') ? `document.querySelector('.ds-status-bar [data-status-item="update"]')?.dataset.needed === 'true'` : 'true';
      await navigate(server.url + route, `!!${panel} && ${panel}.getBoundingClientRect().height > 0 && !!${panel}.textContent.trim() && (${ready})`);
      const box=await evaluate(`(()=>{const e=document.querySelector('${selector}'),r=e.getBoundingClientRect(),s=getComputedStyle(e);return {height:r.height,top:r.top,max:parseFloat(s.maxHeight),scroll:e.scrollHeight,client:e.clientHeight}})()`);
      // The library lists 73 components, so its sidebar fills the page and scrolls inside; only its bounds are checked below.
      if(route!=='design')assert.ok(box.height<1000,`${route||'Apps'} fits its short content: ${JSON.stringify(box)}`);
      assert.ok(box.top+box.height<=1400,`${route} stays within the viewport`);
      const barTop=await evaluate(`document.querySelector('.ds-status-bar')?.getBoundingClientRect().top ?? innerHeight`);
      assert.ok(box.top+box.height<=barTop,`${route||'Apps'} sidebar stays clear of the status bar: ${JSON.stringify({box,barTop})}`);
      if(route==='hands/'){
        const layersTab = `document.querySelector('[data-tab="post"]')`;
        // The shared tab handler starts the card height transition on the frame after the click.
        await evaluate(`(async () => { ${layersTab}.click(); await new Promise(requestAnimationFrame); })()`);
        const layersReady = `${layersTab}.getAttribute('aria-selected') === 'true' && !document.querySelector('#hands-post-panel').hidden
          && !${panel}.hasAttribute('data-ds-height-animating')`;
        for (let i = 0; i < 100 && !await evaluate(layersReady); i++) await sleep(30);
        assert.equal(await evaluate(layersReady), true, 'the Layers tab and its height transition have settled');
        const layersHeight = await evaluate(`${panel}.getBoundingClientRect().height`);
        assert.ok(layersHeight < box.height && layersHeight < 240,
          `empty Layers shrinks instead of keeping Setup height: ${JSON.stringify({setup:box.height,layers:layersHeight})}`);
      }
      if(route===''){
        // The Solid add actions scenario specifies the final colors, not the transition. An Apps refresh can
        // replace these buttons while a transition runs, so read the real hover style in the mouse event itself.
        await evaluate(`(() => {
          const style = document.createElement('style');
          style.textContent = '#projects :is(#new-project, .proj) { transition: none !important; }';
          document.head.append(style);
        })()`);
        const hover = async (selector: string) => {
          const point = await evaluate(`(() => {
            const selector = ${JSON.stringify(selector)};
            const {left, top, width, height} = document.querySelector(selector).getBoundingClientRect();
            const x = left + width / 2, y = top + height / 2;
            window.sidebarHover = null;
            const capture = event => {
              if (Math.abs(event.clientX - x) > 1 || Math.abs(event.clientY - y) > 1) return;
              document.removeEventListener('mousemove', capture, true);
              const button = event.target.closest(selector);
              if (!button?.matches(':hover')) return;
              const style = getComputedStyle(button);
              window.sidebarHover = [style.backgroundColor, style.borderTopColor, style.color, style.borderTopStyle];
            };
            document.addEventListener('mousemove', capture, true);
            return {x, y};
          })()`);
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
          const style = await evaluate('window.sidebarHover');
          assert.ok(style, `${selector} receives the pointer and enters :hover`);
          return style;
        };
        const rest = await evaluate(`(() => {
          const style = getComputedStyle(document.querySelector('#new-project'));
          return [style.backgroundColor, style.borderTopColor, style.color, style.borderTopStyle];
        })()`);
        assert.equal(rest[3], 'solid');
        const addHover = await hover('#new-project');
        assert.notDeepEqual(addHover, rest, 'New project visibly responds to hover');
        assert.equal(addHover[3], 'solid');
        assert.deepEqual(addHover, await hover('#projects [data-id="other"]:not([aria-current="true"])'),
          'New project hover matches regular sidebar items');
      }
      if(route.startsWith('design')){
        // This offer has no list read yet, so Update's tooltip is what its dialog's header says meanwhile.
        assert.equal(await evaluate(`document.querySelector('.ds-status-bar [data-status-item="update"]').dataset.tooltip`), 'Checking for updates', 'Design shows the Update dialog’s header in the status bar');
        assert.equal(await evaluate(`!!document.querySelector('.ds-app-bar [data-maintenance], .ds-app-bar [data-status-item]')`),false,'the Design header carries no maintenance label');
        assert.ok(await evaluate(`(()=>{const b=document.querySelector('.ds-status-bar').getBoundingClientRect(),p=document.querySelector('#design-nav').getBoundingClientRect();return Math.abs(b.bottom-innerHeight)<1&&b.left===0&&Math.abs(b.right-document.documentElement.clientWidth)<1&&p.bottom<=b.top})()`),'the status bar spans the bottom of the viewport, clear of the library sidebar');
      }
    }
    assert.equal(server.panel.jobs.list().length,0);
  });
});

test('missing Hands provider is a deduplicated toast instead of a blocking launch dialog', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  const runtime = 'packages/runtime/src';
  await fs.cp(path.join(REPO, runtime), path.join(server.panel.repo, runtime), { recursive: true });
  let attempts = 0;
  // Refuse at panel admission so Chrome uses real HTTP responses without starting a host or touching a device.
  t.mock.method(server.panel.runSettings, 'capture', async () => {
    if (++attempts <= 2) throw new HttpError(409, 'Hand requires a provider choice in Hands');
    throw new HttpError(500, 'Unexpected startup failure');
  });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'sample')` });
    const start = `document.querySelector('#run-dock button')`;
    const toast = '[data-toast-id="hands-provider-required"]';
    const error = 'dialog[data-ds-error-dialog]:modal';
    const until = async (condition: string, message: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(message);
    };
    await navigate(server.url, `document.body?.hasAttribute('data-panel-loaded') && ${start}?.disabled === false`);
    for (let i = 0; i < 2; i++) {
      await evaluate(`window.previousProviderToast = document.querySelector('${toast}'); ${start}.click()`);
      await until(`${start}.disabled === false && [...document.querySelectorAll('${toast}')].some(toast => toast !== window.previousProviderToast)`,
        `launch ${i + 1} shows a fresh provider notice and restores Start`);
      assert.equal(await evaluate(`document.querySelectorAll('${toast}').length`), 1, 'repeated refusal leaves one toast');
      assert.equal(await evaluate(`document.querySelector('${toast}').getAttribute('role')`), 'alert');
      assert.match(await evaluate(`document.querySelector('${toast}').textContent`), /Hand requires a provider choice in Hands/);
      assert.equal(await evaluate(`document.querySelector('${toast} button.ds-toast-action').textContent`), 'Open Hands');
      assert.equal(await evaluate(`!!document.querySelector('dialog:modal')`), false);
      assert.equal(await evaluate(`${start}.getAttribute('aria-label')`), 'Start');
    }
    await evaluate(`${start}.click()`);
    await until(`!!document.querySelector('${error}')`, 'unexpected failures retain the detailed modal');
    assert.match(await evaluate(`document.querySelector('${error} [data-error-details]').textContent`), /Unexpected startup failure/);
    assert.equal(server.panel.jobs.list().length, 0, 'no managed run is admitted');
    assert.equal(server.panel.runner.state().phase, 'idle');
  });
});

test('widget readouts stay aligned, Machine colors match and graphs share a bottom baseline', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden`);
    await evaluate(`import('/debug/tools/cards.mjs').then(async mod=>{const lib=await mod.loadCards(),root=document.createElement('div');root.id='widget-layout-fixture';root.className='app-debug-grid';root.style.width='1000px';document.body.append(root);const listeners=new Map(),client={connected:true,plugins:[],subscribe(topic,fn){listeners.set(topic,fn);fn({declaration:lib.CORE_TOPICS[topic],values:null});return()=>listeners.delete(topic)}};globalThis.__emitWidget=(topic,values,declared=true)=>listeners.get(topic)({declaration:declared?lib.CORE_TOPICS[topic]:null,values});lib.mountCards(root,['core.frame','core.machine','core.renderer'],{client});})`);
    await evaluate(`__emitWidget('core.machine',{cpu:93,gpu:25,memoryUsed:17179869184,memoryTotal:68719476736,videoMemoryUsed:1073741824,videoMemoryTotal:25769803776});for(let i=0;i<3;i++)__emitWidget('core.renderer',{calls:6+i,triangles:4644+i*12,geometries:2,textures:1,programs:2,eyeWidth:256,eyeHeight:256})`);
    let timingLeft: number | null = null;
    for (const fps of [60, 59.9, 120, 9.9]) {
      await evaluate(`__emitWidget('core.frame',{fps:${fps},frameMs:1000/${fps},avgFps:${fps},low1:${fps},low01:${fps},renderMs:.1,latencyMs:null});__emitWidget('core.session',{handState:'running',handsHz:${fps}/3})`);
      const headline = await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-headline-stat'));return groups.map(g=>{const label=g.children[0],value=g.children[1],r=value.getBoundingClientRect();return {label:label.textContent,value:value.textContent,left:r.left,top:r.top,font:getComputedStyle(value).fontSize,labelAbove:label.getBoundingClientRect().bottom<=r.top}})})()`);
      assert.deepEqual(headline.map((g: any) => g.label), ['Render, fps', 'Tracking, fps']);
      assert.deepEqual(headline.map((g: any) => g.value), [fps.toFixed(1), (fps/3).toFixed(1)]);
      assert.ok(headline.every((g: any) => g.labelAbove)); assert.equal(headline[0].font, headline[1].font); assert.equal(headline[0].top, headline[1].top);
      if (timingLeft !== null) assert.equal(headline[1].left, timingLeft, 'changing digits never shifts the tracking value');
      timingLeft = headline[1].left;
    }
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#widget-layout-fixture'),frame=r.querySelector('.app-debug-frame-chart').getBoundingClientRect(),machine=r.querySelector('.app-debug-machine-chart').getBoundingClientRect(),facts=r.querySelector('.app-debug-facts').getBoundingClientRect();const padding=parseFloat(getComputedStyle(r.querySelector('[data-topic="core.frame"]')).paddingBottom);return Math.abs(frame.bottom-machine.bottom)<1&&frame.height===machine.height&&Math.abs((frame.top-facts.bottom)-padding)<1})()`), 'Frame and Machine graphs align at the bottom with a clear gap above');
    // Intent, as requested: the FPS readings are a table like the Session widget's, one row per reading with its label left
    // and its value right, at the Session rows' text size.
    const readings = await evaluate(`import('/debug/tools/cards.mjs').then(async mod=>{const lib=await mod.loadCards(),root=document.createElement('div');root.className='app-debug-grid';root.style.width='1000px';document.body.append(root);
      lib.mountCards(root,['core.session'],{client:{connected:true,plugins:[],subscribe(topic,fn){fn({declaration:lib.CORE_TOPICS[topic],values:{uptime:550,clients:5}});return()=>{}}}});
      const size=e=>getComputedStyle(e).fontSize,session=root.querySelector('[data-topic="core.session"] dt');
      const rows=Array.from(document.querySelectorAll('#widget-layout-fixture [data-topic="core.frame"] dt')).filter(dt=>!dt.closest('.app-debug-headline-stat')).map(dt=>{const dd=dt.nextElementSibling,a=dt.getBoundingClientRect(),b=dd.getBoundingClientRect();return{label:dt.textContent,top:a.top,sameRow:Math.abs(a.top-b.top)<2&&a.right<=b.left,sizes:[size(dt),size(dd)]}});
      const sessionSizes=[size(session),size(session.nextElementSibling)];root.remove();return{rows,sessionSizes}})`);
    assert.deepEqual(readings.rows.map((row: any) => row.label), ['Average', '1% low', 'Frame time', 'Render time', 'Hand latency', 'Hand to display', 'Hand drops', 'Page rate limit']);
    assert.ok(readings.rows.every((row: any, i: number) => row.sameRow && (i === 0 || row.top > readings.rows[i - 1].top)), 'each reading is its own row, label left and value right');
    assert.ok(readings.rows.every((row: any) => row.sizes[0] === readings.sessionSizes[0] && row.sizes[1] === readings.sessionSizes[1]), `readings use the Session rows' text size: ${JSON.stringify(readings)}`);
    assert.ok(await evaluate(`(()=>{const rows=Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-metric-chart')).map(c=>c.getBoundingClientRect());return rows.length===7&&rows.every(r=>Math.abs(r.left-rows[0].left)<1&&Math.abs(r.width-rows[0].width)<1)})()`), 'all Renderer sparklines start together and have identical width');
    assert.equal(await evaluate(`new Set(Array.from(document.querySelectorAll('#widget-layout-fixture .app-chart-meter')).map(m=>m.children[1].children[0].style.background)).size`), 4);
    const beforeMissing=await evaluate(`Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-machine-meter')).map(e=>{const r=e.getBoundingClientRect();return [r.top,r.height]})`);
    await evaluate(`__emitWidget('core.machine',{memoryUsed:17179869184,memoryTotal:68719476736});__emitWidget('core.frame',null,false);__emitWidget('core.renderer',null,false)`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-machine-meter')).map(e=>{const r=e.getBoundingClientRect();return [r.top,r.height]})`),beforeMissing,'partial measurements add no warning rows or layout jumps');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-card-note,#widget-layout-fixture .app-debug-machine-na')).every(e=>e.hidden&&e.getBoundingClientRect().height===0)`),'no inline yellow notices appear during startup or source loss');
    await evaluate(`__emitWidget('core.machine',null,false)`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#widget-layout-fixture canvas')).every(c=>{const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return !pixels.some((v,i)=>i%4===3&&v>0)})`),'stopped graphs contain no previous-session pixels');
    assert.equal(server.panel.jobs.list().length, 0);
  });
});

test('camera preview has a neutral empty tile, gear settings and no stale frames', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden`);
    await evaluate(`import('/debug/tools/cards.mjs').then(async mod=>{const lib=await mod.loadCards(),root=document.createElement('div');root.id='camera-fixture';root.style.width='340px';document.body.append(root);let listener;globalThis.__cameraView=lib.mountCards(root,['core.cameras'],{configureCamera:()=>{},client:{connected:true,subscribe(topic,fn){listener=fn;fn({declaration:lib.CORE_TOPICS[topic],values:null});return()=>{listener=null}}}});globalThis.__cameraEmit=(stream,label,rgb,value)=>listener({declaration:lib.CORE_TOPICS['core.cameras'],image:{stream,label,rgb,width:2,height:2,fullWidth:2,fullHeight:2,boxes:[],pixels:new Uint8Array(rgb?12:4).fill(value)}});globalThis.__cameraStop=()=>listener({declaration:null,values:null})})`);
    assert.equal(await evaluate(`!!document.querySelector('#camera-fixture .app-debug-camera-controls')`), false, 'controls stay out of the widget body');
    await evaluate(`document.querySelector('#camera-fixture .app-debug-widget-settings-button').click()`);
    const initial = await evaluate(`(()=>{const r=document.querySelector('#camera-fixture'),p=r.querySelector('.app-debug-image'),e=r.querySelector('.app-debug-image-empty');return {background:getComputedStyle(p).backgroundColor,color:getComputedStyle(e).color,center:getComputedStyle(e).placeItems,label:r.querySelector('.app-debug-image-label').textContent,empty:!e.hidden,size:[p.getBoundingClientRect().width,p.getBoundingClientRect().height]}})()`);
    assert.equal(initial.background, 'rgb(10, 10, 10)'); assert.equal(initial.color, 'rgb(153, 153, 153)');
    assert.equal(initial.center, 'center'); assert.equal(initial.label, 'RGB'); assert.equal(initial.empty, true);
    await evaluate(`__cameraEmit(0,'Camera 1 IR',false,40);__cameraEmit(1,'Camera 1 RGB',true,80);__cameraEmit(2,'Camera 2 IR',false,120)`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelector('.app-debug-widget-settings .app-debug-camera-select').options).map(o=>o.textContent)`), ['Automatic', 'Camera 1', 'Camera 2']);
    await evaluate(`const c=document.querySelector('.app-debug-widget-settings .app-debug-camera-select');c.value='Camera 2';c.dispatchEvent(new Event('change',{bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('#camera-fixture .app-debug-image-empty').hidden`), false, 'missing Camera 2 RGB does not substitute another source');
    await evaluate(`const m=document.querySelector('.app-debug-widget-settings .app-debug-camera-mode');m.value='ir';m.dispatchEvent(new Event('change',{bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('#camera-fixture canvas').getContext('2d').getImageData(0,0,1,1).data[0]`), 120);
    await evaluate(`__cameraEmit(1,'Camera 1 RGB',true,200)`);
    assert.equal(await evaluate(`document.querySelector('#camera-fixture canvas').getContext('2d').getImageData(0,0,1,1).data[0]`), 120, 'another camera cannot replace the selected preview');
    await sleep(2600);
    assert.equal(await evaluate(`document.querySelector('#camera-fixture .app-debug-image-empty').hidden`), false, 'individual stream expiry hides frozen frames');
    await evaluate(`__cameraEmit(2,'Camera 2 IR',false,120);__cameraStop()`);
    assert.equal(await evaluate(`document.querySelector('#camera-fixture canvas').getContext('2d').getImageData(0,0,1,1).data[3]`), 0);
    assert.deepEqual(await evaluate(`(()=>{const r=document.querySelector('#camera-fixture .app-debug-image').getBoundingClientRect();return [r.width,r.height]})()`), initial.size, 'live, missing and stopped streams retain the same tile dimensions');
    await evaluate(`__cameraView.dispose()`);
    assert.equal(await evaluate(`document.querySelectorAll('#camera-fixture .app-debug-card').length`), 0);
    assert.equal(server.panel.jobs.list().length, 0);
  });
});

for (const mode of ['disabled', 'absent']) test(`app Debug card stays hidden when its module is ${mode}`,  { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const server = await fixture(t, mode);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}?project=sample`, `document.querySelectorAll('#projects .proj').length===3 && document.querySelector('#run-card').hidden && ${EVENTS_OPEN}`);
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-profile]')`), null);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), '');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 0);
    // Lifecycle warnings must remain visible without resurrecting an unavailable Debug heading.
    const run = { ...server.panel.runner.state(), warning: 'Host needs attention.' };
    server.hub.send('run', run);
    for (let i = 0; i < 100 && await evaluate(`document.querySelector('#run-warning').hidden`); i++) await sleep(20);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile').childElementCount`), 0, 'no profile controls without the module');
    assert.equal(await evaluate(`!!document.querySelector('#settings-debug-overlay')`), false, 'no overlay setting without the module');
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').hidden`), true);
    assert.match(await evaluate(`document.querySelector('#run-warning').textContent`), /Host needs attention/);
  });
  assert.equal(server.panel.jobs.list().length, 0);
});

// ---- Settings Debug layouts: the app's one editor for its layouts and its in-app overlay switch ----
const layoutsInput = `document.querySelector('#component-settings [name="debugLayouts"]')`, layoutsDrop = `${layoutsInput}?.closest('.dropdown')`;
const overlaySwitch = `document.querySelector('#settings-debug-overlay')`;
/** The Presets options as [name, checked], opening the list and closing it again. */
const listedLayouts = `(async()=>{${layoutsDrop}.querySelector('.dropdown-btn').click();await new Promise(r=>setTimeout(r,100));const items=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>[e.textContent.trim(),e.getAttribute('aria-selected')==='true']);document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await new Promise(r=>setTimeout(r,50));return items;})()`;
const chooseLayouts = (ids: string[]) => `(()=>{const i=${layoutsInput};i.value=${JSON.stringify(JSON.stringify(ids))};i.dispatchEvent(new Event('change',{bubbles:true}));})()`;
const switchState = `(()=>{const s=${overlaySwitch};return s?{checked:s.checked,disabled:s.disabled}:null})()`;
const debugLibrary = async (server: { url: string }) => (await fetch(server.url + 'api/debug/presets')).json();
async function debugCall(server: { url: string }, method: string, route: string, body?: object) {
  const reply = await fetch(server.url + 'api/debug/presets' + route, { method, headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(reply.status, 200, await reply.clone().text()); return reply.json();
}
/** Deletes layouts from the Debug library, as its own page does. */
const deleteLayouts = async (server: { url: string }, ids: string[]) => { const library = await debugLibrary(server); return debugCall(server, 'PUT', '', { revision: library.revision, document: { ...library.document, presets: library.document.presets.filter((p: any) => !ids.includes(p.id)) } }); };
const workingRevision = async (server: { url: string }) => (await runSettingsClient(server.url).view('sample')).workingRevision;

test('Settings Debug layouts: an ordered multi-select by keyboard and an Overlay switch of each app, with widgets only in the console', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1');
      if(!localStorage.getItem('panel.selected'))localStorage.setItem('panel.selected','sample');
      globalThis.__errors=[]; addEventListener('error',e=>__errors.push(e.message)); addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
      globalThis.__sockets=[]; const NativeSocket=WebSocket;
      globalThis.WebSocket=class extends NativeSocket {
        constructor(url,...args) {
          if(!String(url).includes('debug-fixture.test')) { super(url,...args); return; }
          const socket={readyState:1,sent:[],closed:false,send(data){this.sent.push(JSON.parse(new TextDecoder().decode(new Uint8Array(data,16))));},close(){this.closed=true;this.readyState=3;}};
          __sockets.push(socket);setTimeout(()=>socket.onopen?.(),0);return socket;
        }
      };` });
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(`${expression}: ${JSON.stringify(await evaluate(`({errors:__errors,switch:${switchState},value:${layoutsInput}?.value})`))}`); };
    const cards = `document.querySelectorAll('#run-debug .app-debug-card').length`, ready = `!!${layoutsInput} && !!${overlaySwitch}`;
    const library = (await debugLibrary(server)).document.presets.map((p: any) => ({ id: p.id, name: p.name }));
    const id = (name: string) => library.find((p: any) => p.name === name).id;
    await navigate(`${server.url}?project=sample`, ready);
    // The section is DEBUG: Presets, then Overlay; the console's Debug toolbar has no chooser and no switch.
    assert.equal(await evaluate(`${overlaySwitch}.closest('[data-settings-key]').dataset.settingsKey`), 'debug');
    assert.equal(await evaluate(`${layoutsInput}.closest('[data-settings-key]').dataset.settingsKey`), 'debug');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-key="debug"] .ds-field-label')].map(l=>l.firstChild.textContent.trim()).slice(0,2)`), ['Presets', 'Overlay'], 'the field reads Presets, the word the Debug page and the in-app toolbar use');
    assert.equal(await evaluate(`document.querySelectorAll('#ds-console [data-profile], #ds-console [role="radiogroup"], #ds-console [role="switch"], #ds-console .dropdown-btn:not(#activity-screenshots-center *)').length`), 0, 'no console editor');
    assert.deepEqual(await evaluate(listedLayouts), library.map((p: any) => [p.name, false]), 'every layout of the Debug library, in its order, none chosen');
    assert.deepEqual(await evaluate(switchState), { checked: false, disabled: true }, 'with no layout the overlay is Off and cannot be turned on');
    assert.equal(await evaluate(`${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()`), 'None');
    // Keyboard: open, move and toggle two layouts; the saved set keeps the library's order whatever the order chosen.
    const [first, second] = [library.at(-1), library[0]];
    await evaluate(`${layoutsDrop}.querySelector('.dropdown-btn').focus()`);
    const key = async (k: string, code = k, vk = 0) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
    await key('ArrowDown', 'ArrowDown', 40); await wait(`!!document.querySelector('.dropdown-list [role="option"]')`);
    await key('End', 'End', 35); await key(' ', 'Space', 32);
    await key('Home', 'Home', 36); await key(' ', 'Space', 32);
    await key('Tab', 'Tab', 9);
    await savedDebug(server, false, [first.id, second.id].sort(), 'both are saved, the overlay still Off');
    await wait(`${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()==='2 selected'`);
    assert.deepEqual(JSON.parse(await evaluate(`${layoutsInput}.value`)), [second.id, first.id], 'shown in the library order');
    assert.deepEqual(await evaluate(switchState), { checked: false, disabled: false }, 'choosing layouts never turns the overlay on');
    await evaluate(`${overlaySwitch}.click()`);
    await savedDebug(server, true, [first.id, second.id].sort(), 'turned on explicitly');
    // Another app keeps its own choice.
    await evaluate(`document.querySelector('#projects [data-id="other"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='other' && ${ready} && ${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()==='None'`);
    assert.deepEqual(await evaluate(switchState), { checked: false, disabled: true });
    assert.equal((await runSettingsClient(server.url).view('other')).values.debug, undefined, 'nothing saved for the other app');
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='sample' && ${layoutsDrop}?.querySelector('.dropdown-btn').textContent.trim()==='2 selected'`);
    // A run shows the layouts it started with; a change while it runs is that run's only and goes with Stop.
    fakeRun(server, 'sample', undefined, [id('Cameras')]);
    await wait(`${cards}===2 && __sockets.length===1 && __sockets[0].sent.length>0`);
    assert.deepEqual(await evaluate(`__sockets[0].sent.at(-1).topics.sort()`), ['core.cameras'], 'the widgets follow the run\'s layouts');
    // The drawer redraws before the server admits the change, then rolls back if the live write is refused.
    const overlayWrites = `performance.getEntriesByName(location.origin + '/api/debug/overlay')`;
    await evaluate(chooseLayouts([id('Performance')]));
    await wait(`${overlayWrites}.length===1`);
    assert.equal(await evaluate(`${overlayWrites}[0].responseStatus`), 200, 'the server accepts Performance for this run');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#run-debug .app-debug-card')].map(card => card.dataset.topic)`),
      ['core.frame', 'core.renderer', 'core.session', 'core.machine'], 'Performance shows all four cards after the live write');
    await evaluate(`${overlaySwitch}.click()`);
    await wait(`${overlayWrites}.length===2`);
    assert.equal(await evaluate(`${overlayWrites}[1].responseStatus`), 200, 'the server accepts turning off the overlay for this run');
    await savedDebug(server, true, [first.id, second.id].sort(), 'a change during a run is for that run only');
    assert.deepEqual(server.panel.runner.state().debugLayoutIds, [id('Cameras')], 'the frozen run is not rewritten');
    fakeRun(server, null);
    await wait(`__sockets.at(-1).closed && ${cards}===0 && ${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()==='2 selected'`);
    assert.deepEqual(await evaluate(switchState), { checked: true, disabled: false }, 'the saved choice comes back after Stop');
    // Deleting one of two layouts in Debug keeps the other and the overlay On.
    await deleteLayouts(server, [first.id]);
    await navigate(`${server.url}?project=sample`, `${ready} && ${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()===${JSON.stringify(second.name)}`);
    assert.deepEqual(await evaluate(switchState), { checked: true, disabled: false });
    // A Browser (WebXR) app has no in-app overlay setting.
    await evaluate(`document.querySelector('#projects [data-id="headset"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='headset' && !document.querySelector('#run-card').hidden`);
    assert.equal(await evaluate(`!!${overlaySwitch}`), false);
    assert.deepEqual(await evaluate(`__errors`), []);
  });
  assert.equal(server.panel.jobs.list().length, 0, 'choosing layouts starts no jobs');
});

test('Settings Debug layouts: final deselection saves Off, reselection waits for the switch, and a stale toggle never turns it back On', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(`${expression}: ${JSON.stringify(await evaluate(switchState))}`); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');const nativeFetch=fetch;window.__launches=[];window.fetch=(url,options={})=>{if(options.method==='POST'&&String(url).endsWith('/run')){__launches.push(JSON.parse(options.body));return Promise.resolve(new Response(JSON.stringify({error:'Hand requires a provider choice in Hands'}),{status:409,headers:{'content-type':'application/json'}}))}return nativeFetch(url,options)}` });
    const ready = `!!${layoutsInput} && !!${overlaySwitch}`;
    await navigate(server.url, ready);
    await evaluate(`document.querySelector('#run-dock button').click()`); await wait(`__launches.length===1&&!document.querySelector('#run-dock button').disabled`);
    assert.deepEqual(await evaluate(`Object.keys(__launches[0]).sort()`), ['mode', 'receipt'], 'a run carries no Debug choice of the page: the saved one starts');
    await savedDebug(server, false, undefined, 'an unconfigured app has no in-app overlay');
    await evaluate(chooseLayouts(['cameras'])); await wait(`!${overlaySwitch}.disabled`);
    await evaluate(`${overlaySwitch}.click()`); await savedDebug(server, true, ['cameras'], 'On with a layout');
    // The last layout unchosen: Off is saved, under a new revision, and shows after a reload.
    const on = await workingRevision(server);
    await evaluate(chooseLayouts([]));
    await savedDebug(server, false, [], 'emptying the set turns the overlay Off');
    assert.notEqual(await workingRevision(server), on);
    await navigate(server.url, `${ready} && ${overlaySwitch}.disabled`);
    assert.deepEqual(await evaluate(switchState), { checked: false, disabled: true });
    // Choosing another layout enables the switch but leaves it Off until it is switched on.
    await evaluate(chooseLayouts(['performance'])); await wait(`!${overlaySwitch}.disabled`);
    await savedDebug(server, false, ['performance'], 'reselection does not turn it on');
    assert.deepEqual(await evaluate(switchState), { checked: false, disabled: false });
    await evaluate(`${overlaySwitch}.click()`); await savedDebug(server, true, ['performance'], 'On only after the toggle');
    // Another client empties the set while this page still shows it: the page's toggle refreshes and cannot turn it On.
    await evaluate(`${overlaySwitch}.click()`); await savedDebug(server, false, ['performance'], 'switched off here');
    await runSettingsClient(server.url).choose('sample', { debug: { layoutIds: [] } });
    const stale = await fetch(server.url + 'api/projects/sample/portable-run/overlay', { method: 'PUT', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true, revision: await workingRevision(server) }) });
    assert.equal(stale.status, 409, 'On is refused while nothing is chosen');
    await wait(`${overlaySwitch}.disabled && !${overlaySwitch}.checked`);
    await savedDebug(server, false, [], 'nothing resurrected On');
    assert.equal(server.panel.jobs.list().length, 0);
  });
});

test('Settings Debug layouts: delete and recreate before refresh leaves the old choice missing, Off and never replaced', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(`${expression}: ${JSON.stringify(await evaluate(`({switch:${switchState},value:${layoutsInput}?.value})`))}`); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    const ready = `!!${layoutsInput} && !!${overlaySwitch}`, client = runSettingsClient(server.url);
    let library = await debugCall(server, 'POST', '/create', { revision: (await debugLibrary(server)).revision, action: 'add', name: 'Lab' });
    const lab = library.createdId as string;
    for (const old of [lab, 'cameras']) {
      const name = library.document.presets.find((p: any) => p.id === old).name;
      // Persisted in the working selection with the overlay On, and in a named Run preset.
      await client.choose('sample', { debug: { layoutIds: [old] } }); await client.overlay('sample', true);
      const named = await client.addPreset('sample', 'desktop', `With ${name}`, { debug: { layoutIds: [old] } });
      await navigate(server.url, `${ready} && ${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()===${JSON.stringify(name)} && ${overlaySwitch}.checked`);
      // With the app's Settings closed, Debug deletes the layout and a new one takes its name with other cards
      // (for a built-in, by Debug's Reset).
      await navigate(server.url + 'debug/', `!!document.querySelector('#debug-presets [data-presets-button]')`);
      library = await deleteLayouts(server, [old]);
      library = old === lab ? await debugCall(server, 'POST', '/create', { revision: library.revision, action: 'add', name }) : await debugCall(server, 'POST', '/reset', { revision: library.revision });
      const replacement = library.document.presets.find((p: any) => p.name === name).id;
      assert.notEqual(replacement, old, 'a recreated layout never reuses the old id');
      await navigate(server.url, `${ready} && ${overlaySwitch}.disabled`);
      assert.equal(await evaluate(`${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()`), 'None', 'the working picker is empty');
      assert.deepEqual(await evaluate(switchState), { checked: false, disabled: true }, 'and Off');
      assert.deepEqual((await evaluate(listedLayouts)).filter(([label]: [string]) => label === name), [[name, false]], 'the replacement is offered unchecked');
      // Applying the old named preset from the Settings header menu still never chooses the replacement.
      await evaluate(`document.querySelector('.component-settings-card .run-presets [data-presets-button]').click()`);
      await wait(`!!document.querySelector('.run-presets [data-preset-id="${named}"]')`);
      await evaluate(`document.querySelector('.run-presets [data-preset-id="${named}"]').click()`);
      await wait(`!!document.querySelector('.run-presets [data-preset-id="${named}"][aria-checked="true"]') || (async()=>(await fetch('/api/projects/sample/portable-run').then(r=>r.json())).choice?.id===${JSON.stringify(named)})()`);
      const view = await client.view('sample');
      assert.deepEqual(view.values.debug.layoutIds, [old], 'the old reference is copied as it is');
      assert.deepEqual(view.missingLayouts, [old], 'and stays missing');
      await navigate(server.url, `${ready} && ${overlaySwitch}.disabled`);
      assert.equal(await evaluate(`${layoutsDrop}.querySelector('.dropdown-btn').textContent.trim()`), 'None');
      // Choosing the replacement explicitly is a fresh choice: the overlay is saved Off until it is switched on.
      await evaluate(chooseLayouts([replacement])); await wait(`!${overlaySwitch}.disabled`);
      await savedDebug(server, false, [replacement], 'reselection after deletion saves Off');
      assert.deepEqual(await evaluate(switchState), { checked: false, disabled: false });
    }
  });
});

test('Settings Debug layouts: a Debug library that cannot be read prunes nothing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t), client = runSettingsClient(server.url);
  await client.choose('sample', { debug: { layoutIds: ['cameras'] } }); await client.overlay('sample', true);
  const before = await client.view('sample');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');const nativeFetch=fetch;window.fetch=(url,options={})=>String(url).endsWith('/api/debug/presets')?Promise.resolve(new Response('{"error":"unreadable"}',{status:500})):nativeFetch(url,options);` });
    await navigate(server.url, `!!document.querySelector('[data-settings-key="app"]')`);
    await sleep(300);
    assert.equal(await evaluate(`!!${layoutsInput}`), false, 'without its library Debug offers no choice');
  });
  const after = await client.view('sample');
  assert.deepEqual([after.values, after.debugOverlayEnabled, after.workingRevision, after.localRevision], [before.values, before.debugOverlayEnabled, before.workingRevision, before.localRevision], 'nothing saved');
});

test('Settings Debug layouts: the first choice stores the shown built-in layouts and names the stored one', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t, 'enabled', false, false);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    await navigate(server.url, `!!${layoutsInput} && !!${overlaySwitch}`);
    assert.equal((await debugLibrary(server)).stored, false, 'showing Debug stores nothing');
    await evaluate(chooseLayouts(['cameras']));
    let stored: any;
    for (let i = 0; i < 100 && !(stored = await debugLibrary(server)).stored; i++) await sleep(30);
    const cameras = stored.document.presets.find((p: any) => p.name === 'Cameras').id; assert.match(cameras, /^l-[0-9a-f]{32}-[0-9a-z]{12}$/);
    await savedDebug(server, false, [cameras], 'the app names the stored layout');
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .app-debug-card').length>0`);
    assert.equal((await debugLibrary(server)).revision, stored.revision, 'the Debug page shows the same library');
  });
});

// Intent, the owner's ask: the Widgets tab's section headers keep the space the left sidebar's section headers have,
// above and below. The sidebar list owns that space, so it is read from the Apps sidebar, not typed here.
test('Widgets section headers keep the space above and below that the Apps sidebar\'s section headers have', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await fixture(t, 'enabled', true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false });
    // The space from the last row of the section before to a header's own box (its padding left out), and from that box
    // to the header's first row.
    const spaces = (sections: string, header: string, rows: string) => `(() => {
      const shown = [...document.querySelectorAll(${JSON.stringify(sections)})].filter(section => section.getBoundingClientRect().height > 0 && section.querySelector(${JSON.stringify(rows)}));
      if (shown.length < 2) return 'sections: ' + shown.length;
      const head = shown[1].querySelector(${JSON.stringify(header)}), box = head.getBoundingClientRect(), style = getComputedStyle(head);
      const before = [...shown[0].querySelectorAll(${JSON.stringify(rows)})].at(-1).getBoundingClientRect(), after = shown[1].querySelector(${JSON.stringify(rows)}).getBoundingClientRect();
      return { above: Math.round(box.top + parseFloat(style.paddingTop) - before.bottom), below: Math.round(after.top - (box.bottom - parseFloat(style.paddingBottom))) };
    })()`;
    await navigate(server.url, `document.body?.hasAttribute('data-panel-loaded') && document.querySelectorAll('#projects .ds-sidebar-list-section').length > 1`);
    const sidebar = await evaluate(spaces('#projects .ds-sidebar-list-section', '.ds-sidebar-list-label', '.ds-sidebar-list-items > *'));
    assert.equal(typeof sidebar, 'object', `the Apps sidebar shows two sections: ${JSON.stringify(sidebar)}`);
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-library .debug-library-group').length > 1`);
    assert.deepEqual(await evaluate(spaces('#debug-library .debug-library-group', 'h2', '.debug-library-row')), sidebar);
  });
});
