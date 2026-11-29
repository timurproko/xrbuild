import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

async function fixture(t: TestContext, mode = 'enabled') {
  const artifacts = path.join(REPO, '.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const root = await fs.mkdtemp(path.join(artifacts, 'app-debug-'));
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo);
  if (mode !== 'absent') {
    await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
    await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  }
  for (const id of ['sample', 'other', 'headset']) {
    const dir = path.join(workspace, 'projects/unsorted', id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: id, kind: 'app', entry: 'dist', target: id === 'headset' ? 'webxr' : 'host',
      ...(id === 'sample' ? { publication: { enabled: true, publisher: 'fixture', slug: id, id: '55555555-5555-4555-8555-555555555555' } } : {}) }));
  }
  if (mode === 'disabled') await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  const server = createServer({ repo, workspace, port: await freePort() });
  server.panel.awaitPublicationStatus = true;
  server.panel.publishers = { found: [{ dir: workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: 'https://example.test/apps/sample/' }),
    publish: async () => { throw Error('No publication permitted'); }, unpublish: async () => { throw Error('No publication permitted'); } } }], problems: [] };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  t.after(async () => {
    (server.panel.runner as any).s = { ...server.panel.runner.state(), phase: 'idle' };
    await server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  return server;
}

test('app Debug header persists across tabs, profiles, reloads and selected-app run states', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(40); }
      assert.fail(expression + ': ' + await evaluate(`JSON.stringify({message:document.querySelector('#run-debug-empty').textContent,selection:document.querySelector('#projects .proj.selected')?.dataset.id,errors:__errors})`));
    };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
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
    const ready = `!!document.querySelector('#run-debug-profile #act-debug') && !!document.querySelector('#act-debug-enabled')`;
    await navigate(`${server.url}?project=sample`, ready);
    assert.equal(await evaluate(`import('/debug/tools/cards.mjs').then(x=>x.loadCards('/charts/index.js')).then(()=>true).catch(e=>String(e))`), true);
    await wait(`${ready} || __errors.length>0`);
    assert.deepEqual(await evaluate(`__errors`), [], await evaluate(`document.querySelector('#run-debug-empty').textContent`));
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);
    await wait(`document.querySelector('#run-state').textContent==='not started'`);
    assert.equal(await evaluate(`document.querySelectorAll('#detail #act-debug').length`), 0);
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 5);
    assert.doesNotMatch(await evaluate(`document.querySelector('#run-debug').textContent`), /No app is running/);
    assert.equal(await evaluate(`document.querySelector('#run-debug-open')`), null);
    assert.equal(await evaluate(`document.querySelector('.run-debug-choice').textContent.includes('Profile')`), false);
    assert.equal(await evaluate(`document.querySelector('#act-debug').getAttribute('aria-label')`), 'Debug profile');
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-tooltip], #run-debug-profile [title]')`), null, 'the profile control has no tooltip');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card-head .app-debug-card-group').length`), 0);

    for (const surface of ['display', 'publish', 'build', 'components']) {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await wait(`!!document.querySelector('#detail [data-surface="${surface}"][aria-selected="true"]')`);
      assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false, surface);
      assert.equal(await evaluate(`document.querySelectorAll('#act-debug').length`), 1, surface);
      assert.equal(await evaluate(`document.querySelector('#act-debug').disabled`), false, surface);
    }
    for (const width of [1280, 720, 420]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`{const h=document.querySelector('.run-debug-heading').getBoundingClientRect(),s=document.querySelector('#run-debug-profile .dropdown-btn').getBoundingClientRect();s.right<=h.right+1&&s.left>=h.left&&s.bottom<=h.bottom+1;}`), `profile stays inside header at ${width}px`);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const choose = async (value: string) => evaluate(`{const toggle=document.querySelector('#act-debug-enabled');if(${JSON.stringify(value)}==='none'){if(toggle.checked)toggle.click();}else{if(!toggle.checked)toggle.click();const s=document.querySelector('#act-debug');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));}}`);
    await choose('cameras');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 2);
    assert.equal(await evaluate(`localStorage.getItem('panel.debugPreset.sample')`), 'cameras');
    await navigate(`${server.url}?project=sample`, `${ready} && document.querySelector('#act-debug').value==='cameras'`);

    const run = { ...server.panel.runner.state(), projectId: 'sample', phase: 'running', debugPreset: 'performance', channelUrl: 'ws://debug-fixture.test/channel' };
    (server.panel.runner as any).s = run; server.hub.send('run', run);
    await wait(`__sockets.length===1 && __sockets[0].sent.length>0`);
    assert.deepEqual(await evaluate(`__sockets[0].sent.at(-1).topics.sort()`), ['core.cameras', 'core.frame']);
    await evaluate(`globalThis.__profileNode=document.querySelector('#run-debug-profile .dropdown-btn');__profileNode.focus()`);
    server.hub.send('status', { pageFps: 60 }); await sleep(100);
    assert.ok(await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn')===__profileNode && document.activeElement===__profileNode`), 'live renders preserve the focused dropdown');
    await choose('none');
    assert.ok(await evaluate(`!document.querySelector('#run-card').hidden && document.querySelector('#act-debug').disabled && document.querySelector('#run-debug-profile .dropdown-btn').disabled`));
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), 'Debug is off.');
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'cameras', 'off retains the selected profile');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 0);
    assert.equal(await evaluate(`__sockets[0].closed`), true);
    assert.equal(server.panel.runner.state().debugPreset, 'performance', 'page selection does not mutate the frozen overlay');
    await choose('performance'); await wait(`__sockets.length===2`);
    await evaluate(`document.querySelector('#projects [data-id="other"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='other'`);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'performance');
    assert.equal(await evaluate(`__sockets[1].closed`), true, 'selecting another app disconnects the running app');
    assert.doesNotMatch(await evaluate(`document.querySelector('#run-debug').textContent`), /No app is running/);
    await choose('none');
    assert.equal(await evaluate(`localStorage.getItem('panel.debugPreset.sample')`), null, 'choosing the default keeps following the global default');
    assert.equal(await evaluate(`localStorage.getItem('panel.debugPreset.other')`), 'none');
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    await wait(`document.querySelector('#act-debug').value==='performance' && __sockets.length===3`);
    (server.panel.runner as any).s = { ...run, phase: 'idle' }; server.hub.send('run', server.panel.runner.state());
    await wait(`__sockets[2].closed`);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);

    await evaluate(`localStorage.setItem('panel.debugPreset.sample','deleted-profile')`);
    await navigate(`${server.url}?project=sample`, ready);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'performance');
    assert.match(await evaluate(`document.querySelector('#act-debug').selectedOptions[0].textContent`), /previous profile deleted/);
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-tooltip], #run-debug-profile [title]')`), null, 'deleted-profile fallback is explained without a tooltip');
    await choose('none');
    await navigate(`${server.url}?project=sample`, `${ready} && document.querySelector('#act-debug').disabled && !document.querySelector('#act-debug-enabled').checked`);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false, 'None stays accessible after reload');

    const store = await fetch(`${server.url}api/debug/presets`).then(r => r.json());
    store.document.presets.push({ id: 'empty', name: 'Empty', cards: [] });
    const saved = await fetch(`${server.url}api/debug/presets`, { method: 'PUT', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(store) });
    assert.equal(saved.status, 200);
    await navigate(`${server.url}?project=sample`, `${ready} && !!document.querySelector('#act-debug option[value="empty"]')`);
    await choose('empty');
    assert.match(await evaluate(`document.querySelector('#run-debug-empty').textContent`), /no cards/);
    await evaluate(`document.querySelector('#projects [data-id="headset"]').click()`);
    await wait(`document.querySelector('#run-card').hidden`);
    assert.equal(await evaluate(`document.querySelector('#act-debug')`), null);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').hidden`), true);
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    await wait(`!!document.querySelector('#act-debug') && !document.querySelector('#run-card').hidden`);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'empty', 'supported apps restore their saved profile');
    assert.deepEqual(await evaluate(`__errors`), []);
  });
  assert.equal(server.panel.jobs.list().length, 0, 'viewing and profile changes start no jobs');
});

test('app and Debug pages use the same responsive card grid and quiet idle widgets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    const layouts: unknown[][] = [];
    for (const [route, selector] of [['', '#run-debug'], ['debug/', '#debug-board']]) {
      await navigate(server.url + route, `!document.querySelector('${selector}')?.hidden && document.querySelectorAll('${selector} > .app-debug-card').length===5`);
      assert.doesNotMatch(await evaluate(`document.querySelector('${selector}').textContent`), /No app is running/);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${selector} > .app-debug-card')).map(c=>c.dataset.topic)`), ['core.frame', 'core.session', 'core.machine', 'core.renderer', 'core.system']);
      const routeLayouts: unknown[] = [];
      for (const [width, columns] of [[1000, 3], [650, 2], [280, 1]]) {
        const layout = await evaluate(`(()=>{
          const grid=document.querySelector('${selector}');grid.style.width='${width}px';
          const style=getComputedStyle(grid),bounds=grid.getBoundingClientRect();
          const cards=Array.from(grid.children).map(c=>c.getBoundingClientRect());
          return {columns:style.gridTemplateColumns.split(' ').length,gap:style.gap,align:style.alignItems,
            fits:cards.every(c=>c.left>=bounds.left-1&&c.right<=bounds.right+1),
            even:cards.every(c=>cards.every(other=>Math.abs(other.top-c.top)>1||Math.abs(other.height-c.height)<1)),
            rows:cards.map(c=>cards.findIndex(other=>Math.abs(other.top-c.top)<1)),widths:cards.map(c=>Math.round(c.width))};
        })()`);
        assert.equal(layout.columns, columns, `${route || 'app'} at ${width}px`);
        assert.equal(layout.fits, true, 'narrow grids do not overflow');
        assert.equal(layout.align, 'stretch');
        assert.equal(layout.even, true, 'cards in the same row have equal heights');
        routeLayouts.push(layout);
      }
      layouts.push(routeLayouts);
    }
    assert.deepEqual(layouts[0], layouts[1], 'same available width produces identical columns, gaps, card widths and row grouping');
    assert.ok(await evaluate(`document.querySelectorAll('#debug-board .debug-remove').length===5`), 'board editing controls remain exclusive to the Debug page');
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null, 'the board has no repeated lifecycle text');
    server.hub.send('run', { ...server.panel.runner.state(), phase: 'running', projectId: 'sample', projectName: 'sample', channelUrl: `ws://127.0.0.1:${await freePort()}/` });
    await sleep(50);
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null, 'running state stays in the header, not above the widgets');
    server.hub.send('run', { ...server.panel.runner.state(), phase: 'idle' });
    assert.equal(await evaluate(`document.querySelector('#debug-run')`), null);
  });
});

test('Debug uses one right sidebar with shared Presets, Library and Overlay tabs', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden && !!document.querySelector('.debug-panel-tabs .xrb-tab-indicator')`);
    for (const width of [1600, 1100, 1001]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`(()=>{const b=document.querySelector('#debug-board').getBoundingClientRect(),s=document.querySelector('#debug-sidebar').getBoundingClientRect();return s.left>b.right&&s.right<=innerWidth&&s.width>=290&&s.bottom<=innerHeight})()`), `right sidebar fits at ${width}px`);
    }
    const selected = async (id: string) => {
      await wait(`document.querySelector('#debug-${id}-tab').getAttribute('aria-selected')==='true'`);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#debug-sidebar > [role="tabpanel"]')).filter(p=>!p.hidden).map(p=>p.id)`), [`debug-${id}`]);
      assert.equal(await evaluate(`document.querySelector('#debug-${id}-tab').tabIndex`), 0);
      assert.ok(await evaluate(`(()=>{const s=document.querySelector('#debug-sidebar').getBoundingClientRect(),gap=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xrb-workspace-block-end'));return Math.abs(s.bottom-(innerHeight-gap))<2})()`), 'every tab retains a full-height sidebar');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#debug-${id}-tab')).borderRadius`), '0px');
      await wait(`(()=>{const i=document.querySelector('.debug-panel-tabs .xrb-tab-indicator').getBoundingClientRect(),t=document.querySelector('#debug-${id}-tab').getBoundingClientRect();return Math.abs(i.left-t.left)<1&&Math.abs(i.width-t.width)<1})()`);
    };
    await selected('presets');
    await wait(`document.querySelectorAll('#debug-board .debug-remove svg').length===5`);
    assert.equal(await evaluate(`document.querySelectorAll('#debug-board .debug-remove[data-no-tooltip]:not([data-tooltip]):not([title])').length`), 5);
    await evaluate(`import('/design-system.js').then(({iconSvg})=>{const b=document.createElement('button');b.id='reference-icon';b.className='xrb-icon-button';b.dataset.noTooltip='';b.style.cssText='position:fixed;right:8px;top:8px;z-index:100';b.innerHTML=iconSvg('folder');document.body.append(b)})`);
    const reference = await evaluate(`(()=>{const b=document.querySelector('#reference-icon'),r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return {width:r.width,height:r.height,iconWidth:s.width,iconHeight:s.height}})()`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#debug-board .debug-remove')).map(b=>{const r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return {width:r.width,height:r.height,iconWidth:s.width,iconHeight:s.height}})`), Array(5).fill(reference), 'close icons use the same glyph and target dimensions as the shared Folder icon');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#debug-board .debug-remove')).every(b=>{const r=b.getBoundingClientRect(),c=b.closest('.app-debug-card').getBoundingClientRect();return c.right-r.right<=8&&r.top-c.top<=8})`), 'standard-size icons retain corner alignment');
    const hover = async (selector: string) => {
      const point = await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(180);
      return evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${selector}'));return {background:s.backgroundColor,color:s.color,borderRadius:s.borderRadius,width:s.width,height:s.height}})()`);
    };
    assert.deepEqual(await hover('#debug-board .debug-remove'), await hover('#reference-icon'), 'hover sizing, shape and colors match the shared icon button');
    await evaluate(`document.querySelector('#reference-icon').remove()`);
    for (const id of ['library', 'overlay', 'presets']) { await evaluate(`document.querySelector('#debug-${id}-tab').click()`); await selected(id); }
    await evaluate(`document.querySelector('#debug-presets-tab').focus()`);
    for (const [key, id] of [['ArrowRight', 'library'], ['ArrowRight', 'overlay'], ['ArrowRight', 'presets'], ['ArrowLeft', 'overlay'], ['Home', 'presets'], ['End', 'overlay']]) {
      await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
      await selected(id);
      assert.equal(await evaluate(`document.activeElement.id`), `debug-${id}-tab`);
    }
    await evaluate(`{const s=document.querySelector('#debug-overlay-position');s.value='bottom';s.dispatchEvent(new Event('change',{bubbles:true}));}`);
    for (let i = 0; i < 100; i++) {
      const state = await fetch(server.url + 'api/debug/presets').then(r => r.json());
      if (state.document.presets[0].overlay.position === 'bottom') break;
      await sleep(30);
    }
    assert.equal((await fetch(server.url + 'api/debug/presets').then(r => r.json())).document.presets[0].overlay.position, 'bottom');
    await selected('overlay');
    await evaluate(`document.querySelector('#debug-library-tab').click()`);
    await selected('library');
    await evaluate(`document.querySelector('#debug-library input[data-topic="core.cameras"]').click()`);
    await wait(`document.querySelectorAll('#debug-board .app-debug-card').length===6`);
    await selected('library');
    await evaluate(`document.querySelector('#debug-board .debug-remove').click()`);
    await wait(`document.querySelectorAll('#debug-board .app-debug-card').length===5 && !document.querySelector('#debug-library input[data-topic="core.frame"]').checked`);
    for (const width of [900, 420]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`(()=>{const b=document.querySelector('#debug-board').getBoundingClientRect(),s=document.querySelector('#debug-sidebar').getBoundingClientRect();return s.top>=b.bottom&&s.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})()`), `sidebar stacks without overflow at ${width}px`);
    }
  });
});

test('Debug sidebar resizes like Hands with independent saved width, keyboard and reset', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('xrb.hands.panelWidth','777');` });
    const ready = `!!document.querySelector('#debug-sidebar') && !document.querySelector('#debug-root').hidden && !!document.querySelector('#debug-splitter[aria-valuenow]')`;
    await navigate(server.url + 'debug/', ready);
    assert.equal(await evaluate(`document.querySelector('#debug-board').closest('.xrb-card').classList.contains('debug-board-panel')`), true);
    assert.equal(await evaluate(`document.querySelector('.debug-board-panel > .xrb-card-heading, .debug-board-panel > h2')`), null, 'the board does not repeat the Debug page heading');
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

test('Debug Start/Stop owns only its background session and uses exact tooltips', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'not started');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').previousElementSibling.id`), 'update-chip', 'status stays after the fixed maintenance slots');
    await evaluate(`for(const e of document.querySelectorAll('.xrb-app-bar [data-maintenance]'))e.hidden=false`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#debug-live-state').getBoundingClientRect();return Array.from(document.querySelectorAll('.xrb-app-bar [data-maintenance]')).every(e=>e.getBoundingClientRect().right<r.left)})()`), 'status follows restart, rebuild and update when all are shown');
    assert.deepEqual(await evaluate(`__requests`), []);
    await evaluate(`localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.flat.sample','1');localStorage.setItem('panel.fullscreen.sample','1');dispatchEvent(new StorageEvent('storage',{key:'panel.selected'}));`);
    await wait(`!document.querySelector('#debug-start-stop').disabled`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#debug-start-stop').getBoundingClientRect();return Math.abs((r.left+r.right)/2-innerWidth/2)<1})()`));
    await evaluate(`document.querySelector('#debug-start-stop').click()`);
    await wait(`__requests.length===1`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').disabled`), true);
    assert.deepEqual(await evaluate(`__requests[0]`), { url: '/api/debug/session/start', body: {} }, 'no app selection, provider or launch options are sent');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'starting');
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
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'running');
    await evaluate(`localStorage.removeItem('panel.selected');dispatchEvent(new StorageEvent('storage',{key:'panel.selected'}));document.querySelector('#debug-start-stop').click()`);
    await wait(`__requests.length===2`);
    assert.equal(await evaluate(`__requests[1].url`), '/api/debug/session/stop');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'stopping');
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
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'stopped');
    const occupied = { owned: false, blocked: true, state: { ...run, phase: 'running', projectId: 'ordinary-app' } };
    await evaluate(`__diagnostic=${JSON.stringify(occupied)}`); server.hub.send('debug-session', occupied);
    await wait(`document.querySelector('#debug-start-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('#debug-start-stop').dataset.tooltip`), 'Start');
    await evaluate(`document.querySelector('#debug-start-stop').click()`);
    assert.equal(await evaluate(`__requests.length`), 3, 'Debug never stops an ordinary app');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'busy');
  });
  assert.equal(server.panel.jobs.list().length, 0, 'browser fixture intercepted explicit actions; opening Debug performed no work');
});

test('app Debug switch preserves legacy off choices and uses the editor profile list', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(!localStorage.getItem('fixture-seeded')){localStorage.setItem('fixture-seeded','1');localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.debugPreset.sample','none');}` });
    const ready = `!!document.querySelector('#act-debug-enabled') && !!document.querySelector('#run-debug-profile .dropdown-btn')`;
    await navigate(server.url, ready);
    assert.equal(await evaluate(`document.querySelector('#act-debug-enabled').checked`), false);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), 'Debug is off.');
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').disabled`), true);
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 0);
    assert.equal(await evaluate(`document.querySelector('#act-debug option[value="none"], #act-debug option[value=""]')`), null);
    const switchPoint = await evaluate(`(()=>{const r=document.querySelector('#act-debug-enabled').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...switchPoint, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...switchPoint, button: 'left', clickCount: 1 });
    assert.equal(await evaluate(`document.querySelector('#act-debug-enabled').checked`), true);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#act-debug-enabled')).outlineStyle`), 'none', 'pointer toggles show no focus ring');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await evaluate(`document.querySelector('#act-debug-enabled').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.equal(await evaluate(`document.activeElement.id`), 'act-debug-enabled', 'keyboard focus survives toggling');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#act-debug-enabled')).outlineStyle`), 'solid', 'keyboard toggles keep their focus indicator');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 5);
    await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').click()`);
    await evaluate(`Array.from(document.querySelectorAll('[role="listbox"] [role="option"]')).find(b=>b.textContent==='Cameras').click()`);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'cameras');
    await evaluate(`document.querySelector('#act-debug-enabled').click()`);
    assert.equal(await evaluate(`localStorage.getItem('panel.debugPreset.sample')`), 'none');
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'cameras');
    await navigate(server.url, ready);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'cameras');
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').disabled`), true);
    await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').click()`);
    assert.equal(await evaluate(`document.querySelector('[role="listbox"]')`), null);
    await evaluate(`document.querySelector('#act-debug-enabled').click()`);
    assert.equal(await evaluate(`document.querySelector('#act-debug').value`), 'cameras');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 2);
    const appOptions = await evaluate(`Array.from(document.querySelector('#act-debug').options).map(o=>[o.value,o.textContent])`);
    const bounds = await evaluate(`(()=>{const t=document.querySelector('#act-debug-enabled').getBoundingClientRect(),d=document.querySelector('#run-debug-profile .dropdown-btn').getBoundingClientRect();return t.right<=d.left})()`);
    assert.equal(bounds, true, 'the enable switch sits to the left of the dropdown');
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-preset') && !document.querySelector('#debug-root').hidden`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelector('#debug-preset').options).map(o=>[o.value,o.textContent])`), appOptions);
    assert.equal(await evaluate(`!!document.querySelector('#debug-preset').closest('.xrb-select')`), true, 'both pages use shared dropdowns');
  });
});

test('Debug Library refreshes disabled plugin visibility without rewriting saved cards', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
    assert.equal(await evaluate(`document.querySelector('${entry}').checked`), true);
    await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['topic-fixture'], settings: {} }));
    server.hub.send('plugins-changed', {});
    await wait(`!document.querySelector('${entry}')`);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('#debug-library h3')).some(h=>h.textContent==='Fixture meters')`), false);
    assert.ok(await evaluate(`!!document.querySelector('#debug-library [data-topic="core.frame"]')`), 'stopped supported sources remain in Library');
    assert.ok(await evaluate(`!!document.querySelector('#debug-board [data-topic="plugin.topic-fixture.counter"]')`), 'the saved board card stays intact');
    await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: [], settings: {} }));
    await evaluate(`dispatchEvent(new Event('focus'))`);
    await wait(`!!document.querySelector('${entry}')`);
    assert.equal(await evaluate(`document.querySelector('${entry}').checked`), true);
    const after = await fetch(server.url + 'api/debug/presets').then(r => r.json());
    assert.deepEqual(after.document, stored.document); assert.equal(after.revision, stored.revision);
  });
});

test('app Debug profile width and switch position remain stable and compact across selections', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample')` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#run-debug-profile .xrb-select-fit-options')`);
    const rect = () => evaluate(`(()=>{const b=document.querySelector('#run-debug-profile .dropdown-btn').getBoundingClientRect(),s=document.querySelector('#act-debug-enabled').getBoundingClientRect(),l=document.querySelector('#run-debug-profile .dropdown-btn > .xrb-option-label').getBoundingClientRect();return {width:b.width,left:b.left,switchLeft:s.left,textCenter:(l.top+l.bottom)/2,buttonCenter:(b.top+b.bottom)/2}})()`);
    const before = await rect();
    for (const profile of ['cameras', 'everything', 'performance']) {
      await evaluate(`(()=>{const s=document.querySelector('#act-debug');s.value='${profile}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      const current = await rect();
      assert.equal(current.width, before.width); assert.equal(current.left, before.left); assert.equal(current.switchLeft, before.switchLeft);
      assert.ok(Math.abs(current.textCenter-current.buttonCenter)<1, 'compact profile text is vertically centered');
    }
    assert.ok(await evaluate(`(()=>{const p=document.querySelector('#run-card').getBoundingClientRect(),h=document.querySelector('.run-debug-heading h2').getBoundingClientRect(),g=document.querySelector('#run-debug').getBoundingClientRect();return Math.abs((g.top-h.bottom)-(p.bottom-g.bottom))<3})()`), 'title-to-widgets spacing matches bottom padding');
    await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').click()`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.dropdown-list .xrb-option-label')).every(s=>s.getBoundingClientRect().height<25)`), 'normal profile labels do not wrap into multiple lines');
    for (const width of [420, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      // Apps intentionally retains a desktop-width shell; constrain this component independently.
      await sleep(160);
      await evaluate(`document.querySelector('#run-card').style.width='${width-64}px'`);
      await sleep(160);
      await evaluate(`import('/design-system.js').then(m=>{m.closeDropdown();document.querySelector('#run-debug-profile .dropdown-btn').click()})`);
      assert.ok(await evaluate(`(()=>{const h=document.querySelector('.run-debug-heading').getBoundingClientRect(),b=document.querySelector('#run-debug-profile .dropdown-btn').getBoundingClientRect();return b.left>=h.left&&b.right<=h.right+1})()`), `profile stays inside its narrow card at ${width}px`);
      assert.ok(await evaluate(`(()=>{const r=document.querySelector('.dropdown-list').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()`), `menu stays inside ${width}px viewport`);
    }
    await evaluate(`import('/design-system.js').then(m=>{m.closeDropdown();document.querySelector('#run-card').style.removeProperty('width');document.querySelector('#act-debug').append(new Option('W'.repeat(60),'fixture-long'))})`);
    await sleep(160);
    assert.ok(await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').getBoundingClientRect().width>innerWidth-16`), 'the desktop shell can contain a field wider than the viewport');
    await evaluate(`document.querySelector('#run-debug-profile .dropdown-btn').click()`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('.dropdown-list').getBoundingClientRect();return r.left>=8&&r.right<=innerWidth-7})()`), 'even an oversized field opens a viewport-bounded menu');
  });
});

test('Debug drag grips show insertion lines and persist the indicated order across grid layouts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .debug-drag-handle svg').length===5`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.debug-drag-handle')).every(b=>{const r=b.getBoundingClientRect(),p=b.closest('.app-debug-card').getBoundingClientRect();return Math.abs((r.left+r.right-p.left-p.right)/2)<1&&r.top-p.top<=2&&b.querySelectorAll('circle').length===6})`), 'six-dot grips sit at the top center');
    const order = () => evaluate(`Array.from(document.querySelectorAll('#debug-board > .app-debug-card')).map(c=>c.dataset.topic)`);
    const waitOrder = async (expected: string[]) => { for (let i = 0; i < 100; i++) { if (JSON.stringify(await order()) === JSON.stringify(expected)) return; await sleep(30); } assert.deepEqual(await order(), expected); };
    const drag = async (topic: string, target: string, edge: string, commit = true) => {
      const marker = await evaluate(`(()=>{const source=document.querySelector('#debug-board [data-topic="${topic}"]'),target=document.querySelector('#debug-board [data-topic="${target}"]'),r=target.getBoundingClientRect(),transfer=new DataTransfer();source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));const point={clientX:'${edge}'==='left'?r.left+2:'${edge}'==='right'?r.right-2:r.left+r.width/2,clientY:'${edge}'==='top'?r.top+2:'${edge}'==='bottom'?r.bottom-2:r.top+r.height/2};target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer,...point}));globalThis.__drag={source,target,transfer,point};const s=getComputedStyle(target,'::after');return {edge:target.dataset.dropEdge,outline:getComputedStyle(target).outlineStyle,thickness:['top','bottom'].includes(target.dataset.dropEdge)?s.height:s.width}})()`);
      assert.deepEqual(marker, { edge, outline: 'none', thickness: '3px' }, 'the line marks the exact insertion edge, never an outline');
      await evaluate(`(()=>{const {source,target,transfer,point}=__drag;${commit ? "target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer,...point}));" : ''}source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:transfer}));})()`);
      assert.equal(await evaluate(`document.querySelectorAll('#debug-board [data-drop-edge]').length`), 0, 'drop and cancellation clear the marker');
    };
    await drag('core.frame', 'core.machine', 'top');
    await waitOrder(['core.session', 'core.frame', 'core.machine', 'core.renderer', 'core.system']);
    await drag('core.frame', 'core.machine', 'right');
    await waitOrder(['core.session', 'core.machine', 'core.frame', 'core.renderer', 'core.system']);
    await send('Emulation.setDeviceMetricsOverride', { width: 650, height: 1000, deviceScaleFactor: 1, mobile: false });
    await drag('core.renderer', 'core.session', 'bottom');
    await waitOrder(['core.session', 'core.renderer', 'core.machine', 'core.frame', 'core.system']);
    const before = await fetch(server.url + 'api/debug/presets').then(r => r.json());
    await drag('core.frame', 'core.session', 'top', false);
    assert.equal((await fetch(server.url + 'api/debug/presets').then(r => r.json())).revision, before.revision, 'cancelled drags never save');
    await evaluate(`document.querySelector('[data-topic="core.frame"] .debug-drag-handle').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))`);
    await waitOrder(['core.session', 'core.renderer', 'core.frame', 'core.machine', 'core.system']);
    assert.equal(await evaluate(`document.activeElement.closest('.app-debug-card')?.dataset.topic`), 'core.frame', 'keyboard moves retain handle focus');
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .debug-drag-handle').length===5`);
    assert.deepEqual(await order(), ['core.session', 'core.renderer', 'core.frame', 'core.machine', 'core.system']);
  });
});

for (const mode of ['disabled', 'absent']) test(`app Debug card stays hidden when its module is ${mode}`,  { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
  const server = await fixture(t, mode);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}?project=sample`, `document.querySelectorAll('#projects .proj').length===3 && document.querySelector('#run-card').hidden`);
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#act-debug')`), null);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), '');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 0);
    // Lifecycle warnings must remain visible without resurrecting an unavailable Debug heading.
    const run = { ...server.panel.runner.state(), warning: 'Host needs attention.' };
    server.hub.send('run', run);
    for (let i = 0; i < 100 && await evaluate(`document.querySelector('#run-warning').hidden`); i++) await sleep(20);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);
    assert.equal(await evaluate(`document.querySelector('.run-debug-heading').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').hidden`), true);
    assert.match(await evaluate(`document.querySelector('#run-warning').textContent`), /Host needs attention/);
  });
  assert.equal(server.panel.jobs.list().length, 0);
});
