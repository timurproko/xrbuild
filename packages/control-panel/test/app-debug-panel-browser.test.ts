import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import ts from 'typescript';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { runSettingsClient, storeDebugLayouts } from './run-settings.client.ts';

/** The app's saved Debug choice: whether new runs carry the in-app overlay, and its layouts. */
async function savedDebug(server: { url: string }, overlay: boolean, layouts: string[] | undefined, message: string) {
  const read = async () => { const view = await runSettingsClient(server.url).view('sample'); return { overlay: !!view.debugOverlayEnabled, layouts: view.values.debug?.layoutIds }; };
  for (let i = 0; i < 60 && JSON.stringify(await read()) !== JSON.stringify({ overlay, layouts }); i++) await sleep(50);
  assert.deepEqual(await read(), { overlay, layouts }, message);
}

async function fixture(t: TestContext, mode = 'enabled', realRepo = false, layouts = true) {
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
 * Board edits land in the Custom values and leave saved presets unchanged; Save preset… writes them into the default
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
  const run = projectId ? { ...server.panel.runner.state(), projectId, phase: 'running', debugLayoutIds, channelUrl } : { ...server.panel.runner.state(), phase: 'idle' };
  (server.panel.runner as any).s = run; server.hub.send('run', run);
  return run;
}

test('app Debug header persists across tabs, profiles, reloads and run states; the switch drives only the in-app overlay', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Debug lives in the console drawer: open it on Debug so its widgets and controls are laid out.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1')` });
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
    const ready = `!!document.querySelector('#run-debug-profile [data-profile]') && !!document.querySelector('#settings-debug-overlay')`;
    const cards = `document.querySelectorAll('#run-debug .app-debug-card').length`;
    await navigate(`${server.url}?project=sample`, ready);
    assert.equal(await evaluate(`import('/debug/tools/cards.mjs').then(x=>x.loadCards('/charts/index.js')).then(()=>true).catch(e=>String(e))`), true);
    await wait(`${ready} || __errors.length>0`);
    assert.deepEqual(await evaluate(`__errors`), [], await evaluate(`document.querySelector('#run-debug-empty').textContent`));
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.project-workflow-tabs [role="tab"]')).map(t=>t.textContent.trim())`), ['Run','Publish','Build']);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);
    await wait(`document.querySelector('#run-state').textContent==='Ready'`);
    assert.equal(await evaluate(`document.querySelectorAll('#detail [data-profile]').length`), 0);
    // Nothing runs: the selected app's profile and switch, and one short note instead of widgets.
    assert.equal(await evaluate(cards), 0, 'no widgets while nothing runs');
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), 'No debug yet.');
    assert.equal(await evaluate(`document.querySelector('#run-debug-open')`), null);
    // The profiles are a single-choice chip group, centred in the console toolbar like the Jobs and Logs filters.
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [role="radiogroup"]').getAttribute('aria-label')`), 'Debug profile');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug-profile [role="radio"][aria-checked="true"]').length`), 1, 'exactly one profile is chosen');
    assert.equal(await evaluate(`!!document.querySelector('#xrb-console select, #xrb-console .dropdown-btn')`), false, 'no dropdown');
    // The in-app overlay is an app setting: a DEBUG section of the Settings card with one Overlay switch, not a console control.
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').closest('.component-settings-group').querySelector('h2').textContent`), 'Debug');
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay-label').textContent`), 'Overlay');
    assert.ok(await evaluate(`(()=>{const field=document.querySelector('#settings-debug-overlay-label').closest('.xrb-field-label'),l=document.querySelector('#settings-debug-overlay-label').getBoundingClientRect(),s=document.querySelector('#settings-debug-overlay').getBoundingClientRect(),f=field.getBoundingClientRect();return !!field.closest('.settings-grid')&&s.top>=l.bottom-1&&Math.abs(s.left-f.left)<2})()`), 'Overlay is a Settings field: its switch sits under the title at the start of the field column');
    assert.equal(await evaluate(`!!document.querySelector('#xrb-console [role="switch"], #xrb-console input[type="checkbox"]')`), false, 'the console Debug toolbar has no switch');
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-tooltip], #run-debug-profile [title]')`), null, 'the profile control has no tooltip');

    for (const surface of ['display', 'publish', 'build']) {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await wait(`!!document.querySelector('#detail [data-surface="${surface}"][aria-selected="true"]')`);
      assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false, surface);
      assert.equal(await evaluate(`document.querySelectorAll('#run-debug-profile [role="radiogroup"]').length`), 1, surface);
      assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`), false, surface);
    }
    for (const width of [1280, 720, 420]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`{const h=document.querySelector('#xrb-console .xrb-tab-toolbar').getBoundingClientRect(),s=document.querySelector('#activity-debug-filters').getBoundingClientRect();s.right<=h.right+1&&s.left>=h.left&&s.bottom<=h.bottom+1;}`), `profiles stay inside the toolbar at ${width}px`);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    // The chips sit centred in the toolbar; arrow keys move between them and Enter chooses, like a click.
    assert.ok(await evaluate(`(()=>{const g=document.querySelector('#run-debug-profile [role="radiogroup"]').getBoundingClientRect(),h=document.querySelector('#xrb-console .xrb-tab-toolbar').getBoundingClientRect();return Math.abs((g.left+g.right)/2-(h.left+h.right)/2)<2})()`), 'profile chips are centred in the toolbar');
    assert.deepEqual(await evaluate(`(()=>{const c=getComputedStyle(document.querySelector('#run-debug-profile [aria-checked="true"]')),f=getComputedStyle(document.querySelector('#activity-jobs-filters .xrb-filter-chip'));return [c.height===f.height,c.borderRadius===f.borderRadius,c.fontSize===f.fontSize]})()`), [true, true, true], 'profile chips match the filter chips');
    await evaluate(`document.querySelector('#run-debug-profile [aria-checked="true"]').focus()`);
    const before = await evaluate(`document.xrbConsole.debug.shownProfile()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    const focusedProfile = await evaluate(`document.activeElement.dataset.profile`);
    assert.notEqual(focusedProfile, before, 'arrows move between the chips');
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), before, 'moving focus does not choose');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait(`document.xrbConsole.debug.shownProfile()===${JSON.stringify(focusedProfile)}`);
    assert.equal(await evaluate(`document.activeElement.dataset.profile`), focusedProfile, 'focus stays on the chosen chip');
    const toggle = (on: boolean) => evaluate(`{const t=document.querySelector('#settings-debug-overlay');if(t.checked!==${on})t.click();}`);
    const pick = (value: string) => evaluate(`document.querySelector('#run-debug-profile [data-profile=${JSON.stringify(value)}]').click()`);
    await toggle(true); await pick('cameras');
    await savedDebug(server, true, ['cameras'], 'the choice is saved for the next runs');
    await navigate(`${server.url}?project=sample`, `${ready} && document.xrbConsole.debug.shownProfile()==='cameras'`);

    fakeRun(server, 'sample', undefined, ['cameras']);
    await wait(`${cards}===2 && __sockets.length===1 && __sockets[0].sent.length>0`);
    assert.deepEqual(await evaluate(`__sockets[0].sent.at(-1).topics.sort()`), ['core.cameras'], 'the Cameras profile subscribes only to its camera widgets');
    await evaluate(`globalThis.__profileNode=document.querySelector('#run-debug-profile [aria-checked="true"]');__profileNode.focus()`);
    server.hub.send('status', { pageFps: 60 }); await sleep(100);
    assert.ok(await evaluate(`document.querySelector('#run-debug-profile [aria-checked="true"]')===__profileNode && document.activeElement===__profileNode`), 'live renders preserve the focused chip');
    // The switch turns off only the overlay inside the app: the widgets here stay, and the profile stays choosable.
    await toggle(false);
    await savedDebug(server, true, ['cameras'], 'a change during a run is for that run only');
    assert.equal(await evaluate(`${cards}===2 && !__sockets[0].closed && document.querySelector('#run-debug-empty').hidden`), true, 'widgets keep showing with the overlay off');
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]') || !document.querySelector('#run-debug-profile [data-profile]')`), false, 'the profile stays usable');
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'cameras', 'off retains the selected profile');
    assert.doesNotMatch(await evaluate(`document.querySelector('#run-card').textContent`), /Debug is off/);
    assert.deepEqual(server.panel.runner.state().debugLayoutIds, ['cameras'], 'page selection does not mutate the frozen overlay');
    await pick('performance');
    await wait(`${cards}===4`);
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`), false, 'a profile picked with the overlay off does not turn it on');
    await toggle(true);
    await savedDebug(server, true, ['cameras'], 'the saved choice waits for the next run');
    // The running app stays the target whatever app is selected.
    await evaluate(`document.querySelector('#projects [data-id="other"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='other'`);
    assert.equal(await evaluate(`${cards}===4 && document.querySelector('.run-debug-controls').dataset.project==='sample'`), true, 'selecting another app keeps the running app Debug');
    assert.equal(await evaluate(`__sockets.at(-1).closed`), false);
    fakeRun(server, null);
    await wait(`__sockets.at(-1).closed && ${cards}===0`);
    assert.equal(await evaluate(`document.querySelector('.run-debug-controls').dataset.project`), 'other', 'with nothing running the selected app profile shows');
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`), 'No debug yet.');
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false);

    await evaluate(`localStorage.setItem('panel.selected','sample')`);
    await runSettingsClient(server.url).choose('sample', { debug: { layoutIds: ['deleted-profile'] } });
    await navigate(`${server.url}?project=sample`, ready);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'performance');
    assert.match(await evaluate(`document.querySelector('#run-debug-profile [aria-checked="true"]').getAttribute('aria-description')`), /previous profile deleted/);
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-tooltip], #run-debug-profile [title]')`), null, 'deleted-profile fallback is explained without a tooltip');
    await toggle(false);
    await savedDebug(server, false, ['deleted-profile'], 'a deleted layout stays chosen');
    await navigate(`${server.url}?project=sample`, `${ready} && !!document.querySelector('#run-debug-profile [data-profile]') && !document.querySelector('#settings-debug-overlay').checked`);
    assert.equal(await evaluate(`document.querySelector('#run-card').hidden`), false, 'an off overlay stays accessible after reload');

    const store = await fetch(`${server.url}api/debug/presets`).then(r => r.json());
    const made = await fetch(`${server.url}api/debug/presets/create`, { method: 'POST', headers: { Origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ revision: store.revision, action: 'add', name: 'Empty' }) });
    assert.equal(made.status, 200); const empty = (await made.json()).createdId;
    await navigate(`${server.url}?project=sample`, `${ready} && !!document.querySelector('#run-debug-profile [data-profile="${empty}"]')`);
    await toggle(true); await pick(empty);
    await savedDebug(server, true, [empty], 'choosing another one replaces it');
    fakeRun(server, 'sample', undefined, [empty]);
    await wait(`document.querySelector('#run-debug-empty').textContent==='No widgets added.'`);
    fakeRun(server, null);
    await evaluate(`document.querySelector('#projects [data-id="headset"]').click()`);
    // A Browser (WebXR) app keeps its Debug profile and switch like any app; with no host debug channel it mounts no
    // widgets and says why instead.
    await wait(`!document.querySelector('#run-card').hidden && document.querySelector('.run-debug-controls')?.dataset.project==='headset'`);
    assert.equal(await evaluate(cards), 0);
    assert.equal(await evaluate(`!!document.querySelector('#settings-debug-overlay')`), false, 'a WebXR app has no in-app overlay setting');
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').hidden`), false);
    assert.match(await evaluate(`document.querySelector('#run-debug-empty').textContent`), /^(No debug yet\.|Debug widgets show while the app runs on Desktop\.)$/);
    await evaluate(`document.querySelector('#projects [data-id="sample"]').click()`);
    await wait(`document.querySelector('.run-debug-controls')?.dataset.project==='sample' && !document.querySelector('#run-card').hidden`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), empty, 'supported apps restore their saved profile');
    assert.deepEqual(await evaluate(`__errors`), []);
  });
  assert.equal(server.panel.jobs.list().length, 0, 'viewing and profile changes start no jobs');
});

test('app and Debug pages use the same responsive card grid and quiet idle widgets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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

test('Debug uses one right sidebar with shared Library/Overlay tabs and an icon-triggered preset menu', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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
      assert.ok(await evaluate(`(()=>{const el=document.querySelector('#debug-sidebar'),s=el.getBoundingClientRect(),p=el.querySelector('[role="tabpanel"]:not([hidden])'),r=p.getBoundingClientRect(),padding=parseFloat(getComputedStyle(el).paddingBottom),gap=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xrb-workspace-block-end'));return s.bottom<=innerHeight-gap+2&&Math.abs(s.bottom-r.bottom-padding-1)<2})()`), 'every tab fits its content or viewport cap without a stretched empty region');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#debug-${id}-tab')).borderRadius`), '0px');
      if (id === 'library') {
        assert.ok(await evaluate(`(()=>{const sample=document.createElement('h2');document.body.append(sample);const reference=getComputedStyle(sample),panel=document.querySelector('#debug-library'),headings=Array.from(panel.querySelectorAll('h2'));return headings.length>0&&headings.every(h=>{const s=getComputedStyle(h);return ['fontSize','fontWeight','color','lineHeight','letterSpacing','textTransform'].every(key=>s[key]===reference[key])})&&Math.abs(headings[0].getBoundingClientRect().top-panel.getBoundingClientRect().top-parseFloat(getComputedStyle(panel).paddingTop))<1})()`), 'Widgets groups use shared section-heading typography without fixed-height heading space');
      }
      await wait(`(()=>{const i=document.querySelector('.debug-panel-tabs .xrb-tab-indicator').getBoundingClientRect(),t=document.querySelector('#debug-${id}-tab').getBoundingClientRect();return Math.abs(i.left-t.left)<1&&Math.abs(i.width-t.width)<1})()`);
    };
    await selected('library');
    await wait(`document.querySelectorAll('#debug-board .debug-remove svg').length===4`);
    assert.equal(await evaluate(`document.querySelectorAll('#debug-board .debug-remove[data-no-tooltip]:not([data-tooltip]):not([title])').length`), 4);
    await evaluate(`import('/design-system.js').then(({iconSvg})=>{const b=document.createElement('button');b.id='reference-icon';b.className='xrb-icon-button';b.dataset.noTooltip='';b.style.cssText='position:fixed;right:8px;top:8px;z-index:100';b.innerHTML=iconSvg('folder');document.body.append(b)})`);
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
    await evaluate(`document.querySelector('#debug-overlay-position button').click();document.querySelector('.xrb-select-options [data-value="vertical:bottom"]').click()`);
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
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').textContent`), 'Ready');
    assert.equal(await evaluate(`document.querySelector('#debug-live-state').dataset.tone`), 'idle');
    assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector('#debug-live-state'),c=s.parentElement;return {control:c.classList.contains('xrb-run-control'),status:s.classList.contains('xrb-run-status'),children:Array.from(c.children).map(e=>e.id||(e.matches('[data-run-pause]')?'pause':e.className))}})()`),
      { control: true, status: true, children: ['debug-start-stop', 'pause', 'debug-live-state'] }, 'status sits inside the run control after Start/Stop and Pause');
    assert.ok(await evaluate(`document.querySelector('.xrb-run-control [data-run-pause]').classList.contains('xrb-run-pause') && document.querySelector('.xrb-run-control [data-run-pause]').disabled`), 'Pause is part of the run control and idle without a running session');
    await evaluate(`for(const e of document.querySelectorAll('.xrb-app-bar [data-maintenance]'))e.hidden=false`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('.xrb-run-control').getBoundingClientRect();return Array.from(document.querySelectorAll('.xrb-app-bar [data-maintenance]')).every(e=>e.getBoundingClientRect().right<r.left)})()`), 'the run control follows restart, rebuild and update when all are shown');
    assert.deepEqual(await evaluate(`__requests`), []);
    // Start/Stop sits in the run control pill, which owns the visible surface and outline; the button itself fills it.
    const chrome = () => evaluate(`(()=>{const b=document.querySelector('#debug-start-stop'),c=b.closest('.xrb-run-control'),r=b.getBoundingClientRect(),s=getComputedStyle(b),p=getComputedStyle(c);return {background:s.backgroundColor,surface:p.backgroundColor,border:p.borderTopWidth,borderStyle:p.borderTopStyle,width:r.width,height:r.height}})()`);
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
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#debug-start-stop').closest('.xrb-run-control').getBoundingClientRect();return Math.abs((r.left+r.right)/2-innerWidth/2)<1})()`), 'the run control is centred in the header');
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

test('app Debug switch preserves legacy off choices and uses the editor profile list', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Debug lives in the console drawer: open it on Debug so its widgets and controls are laid out.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1')` });
    const wait = async expression => { for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30)}assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(!localStorage.getItem('fixture-seeded')){localStorage.setItem('fixture-seeded','1');localStorage.setItem('panel.selected','sample');}` });
    const ready = `!!document.querySelector('#settings-debug-overlay') && !!document.querySelector('#run-debug-profile [data-profile]')`;
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url, `${ready} && document.querySelectorAll('#run-debug .app-debug-card').length===4`);
    // A legacy "off" choice turns off only the overlay inside the app: the running app's widgets still show here.
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`), false);
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').hidden`), true);
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`), false);
    assert.equal(await evaluate(`document.querySelector('#run-debug-profile [data-profile="none"], #run-debug-profile [data-profile=""]')`), null);
    // Only the pill answers the pointer: the field's title and the empty row beside the pill neither toggle nor highlight it.
    const outside = await evaluate(`(()=>{document.querySelector('#settings-debug-overlay').closest('.component-settings-group').scrollIntoView({block:'start'});const s=document.querySelector('#settings-debug-overlay').getBoundingClientRect(),l=document.querySelector('#settings-debug-overlay-label').getBoundingClientRect(),f=document.querySelector('#settings-debug-overlay').closest('.xrb-field-label').getBoundingClientRect();return [{x:s.right+40,y:s.top+s.height/2},{x:Math.min(f.right-4,s.right+200),y:s.top+s.height/2},{x:l.left+l.width/2,y:l.top+l.height/2}]})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    const restingBorder = await evaluate(`getComputedStyle(document.querySelector('#settings-debug-overlay')).borderColor`);
    for (const point of outside) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#settings-debug-overlay')).borderColor`), restingBorder, `hovering ${JSON.stringify(point)} leaves the switch unhighlighted`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`), false, `a click at ${JSON.stringify(point)} outside the pill leaves it off`);
    }
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').getAttribute('aria-labelledby')`), 'settings-debug-overlay-label', 'the switch keeps its accessible name');
    const switchPoint = await evaluate(`(()=>{document.querySelector('#settings-debug-overlay').closest('.component-settings-group').scrollIntoView({block:'start'});const r=document.querySelector('#settings-debug-overlay').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...switchPoint, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...switchPoint, button: 'left', clickCount: 1 });
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`), true);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#settings-debug-overlay')).outlineStyle`), 'none', 'pointer toggles show no focus ring');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await evaluate(`document.querySelector('#settings-debug-overlay').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.equal(await evaluate(`document.activeElement.id`), 'settings-debug-overlay', 'keyboard focus survives toggling');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#settings-debug-overlay')).outlineStyle`), 'solid', 'keyboard toggles keep their focus indicator');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 4);
    // Everything up to here changed this run only. Idle again, the choices are the app's.
    fakeRun(server, null);
    await wait(`document.querySelectorAll('#run-debug .app-debug-card').length===0 && !document.querySelector('#settings-debug-overlay').checked`);
    await savedDebug(server, false, undefined, 'the run changed nothing saved');
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    await evaluate(`Array.from(document.querySelectorAll('#run-debug-profile [data-profile]')).find(b=>b.textContent==='Cameras').click()`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'cameras');
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    await savedDebug(server, false, ['cameras'], 'the switch leaves the layout chosen');
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'cameras');
    await navigate(server.url, ready);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'cameras');
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`), false, 'the profile stays choosable with the overlay off');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 2, 'and its widgets show');
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`), 'cameras');
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .app-debug-card').length`), 2);
    const appOptions = await evaluate(`Array.from(document.querySelectorAll('#run-debug-profile [data-profile]')).map(c=>[c.dataset.profile,c.textContent])`);
    assert.equal(await evaluate(`!!document.querySelector('#xrb-console [role="switch"]')`), false, 'the overlay switch lives in the Settings card, not beside the profile');
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-presets [data-presets-button]') && !document.querySelector('#debug-root').hidden`);
    await evaluate(`document.querySelector('#debug-presets [data-presets-button]').click()`);
    await wait(`!document.querySelector('.debug-presets-menu').hidden && document.querySelectorAll('.debug-presets-menu [data-preset-id]').length>0`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.debug-presets-menu [data-preset-id]')).map(o=>[o.dataset.presetId,o.querySelector('.xrb-preset-label').textContent])`), appOptions);
    assert.equal(await evaluate(`!!document.querySelector('.debug-presets-menu.xrb-preset-menu')`), true, 'Debug manages the same profiles through the shared icon menu');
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

test('app Debug profile width and switch position remain stable and compact across selections', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Debug lives in the console drawer: open it on Debug so its widgets and controls are laid out.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1')` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url, `!!document.querySelector('#run-debug-profile [data-profile]') && document.querySelectorAll('#run-debug .app-debug-card').length>0`);
    const rect = () => evaluate(`(()=>{const g=document.querySelector('#run-debug-profile [role="radiogroup"]').getBoundingClientRect(),h=document.querySelector('#xrb-console .xrb-tab-toolbar').getBoundingClientRect();return {width:Math.round(g.width),center:Math.round((g.left+g.right)/2),toolbar:Math.round((h.left+h.right)/2),middle:Math.abs((g.top+g.bottom)/2-(h.top+h.bottom)/2)}})()`);
    const first = await rect();
    for (const profile of ['cameras', 'everything', 'performance']) {
      await evaluate(`document.querySelector('#run-debug-profile [data-profile="${profile}"]').click()`);
      const current = await rect();
      assert.deepEqual([current.width, current.center], [first.width, first.center], 'choosing a profile does not move or resize the chips');
      assert.ok(Math.abs(current.center - current.toolbar) < 2 && current.middle < 2, 'the chips stay centred in the toolbar');
    }
    // The toolbar's divider-to-widgets spacing matches the other tabs.
    assert.ok(await evaluate(`(()=>{const h=document.querySelector('#xrb-console .xrb-tab-toolbar').getBoundingClientRect(),g=document.querySelector('#run-debug').getBoundingClientRect();return Math.abs((g.top-h.bottom)-16)<1})()`), 'widgets start one card gap under the console tabs, like the Logs');
    for (const width of [900, 700]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await sleep(160);
      assert.ok(await evaluate(`(()=>{const h=document.querySelector('#xrb-console .xrb-tab-toolbar').getBoundingClientRect(),c=document.querySelector('#activity-debug-filters').getBoundingClientRect(),t=document.querySelector('#xrb-console [role="tablist"]').getBoundingClientRect(),e=document.querySelector('#xrb-console .xrb-tab-toolbar-end').getBoundingClientRect();return c.left>=t.right-1&&c.right<=e.left+1&&c.left>=h.left&&c.right<=h.right+1})()`), `profiles never overlap the tabs or actions at ${width}px`);
    }
  });
});

test('Debug drag grips highlight full destination slots and persist their positions across grid layouts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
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

test('the overlay is an app setting and fresh apps launch with the in-app overlay off', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server=await fixture(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30)}assert.fail(expression)};
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample');const nativeFetch=fetch;window.__launches=[];window.fetch=(url,options={})=>{if(options.method==='POST'&&String(url).endsWith('/run')){__launches.push(JSON.parse(options.body));return Promise.resolve(new Response(JSON.stringify({error:'Hand requires a provider choice in Hands'}),{status:409,headers:{'content-type':'application/json'}}))}return nativeFetch(url,options)}`});
    await navigate(server.url,`!!document.querySelector('#settings-debug-overlay')`);
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`),false);
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`),false,'the profile stays choosable with the overlay off');
    assert.equal(await evaluate(`document.querySelector('#run-debug-empty').textContent`),'No debug yet.');
    await evaluate(`document.querySelector('#run-dock button').click()`);await wait(`__launches.length===1&&!document.querySelector('#run-dock button').disabled`);
    assert.deepEqual(await evaluate(`Object.keys(__launches[0]).sort()`),['mode','receipt'],'a run carries no Debug choice of the page: the saved one starts');
    await savedDebug(server, false, undefined, 'an unconfigured app has no in-app overlay');
    // The Settings card carries only the overlay switch (DEBUG, Overlay); the profile stays in the console's Debug tab.
    assert.equal(await evaluate(`!!document.querySelector('#settings-debug-preset,#settings .run-debug-controls,#component-settings .run-debug-controls')`),false);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#component-settings h2')).filter(h=>h.textContent==='Debug').map(h=>h.closest('.component-settings-group').querySelectorAll('[role="switch"]').length)`),[1]);
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`),true);
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`),false);
    await evaluate(`document.querySelector('#run-debug-profile [data-profile="cameras"]').click()`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`),'cameras');
    await evaluate(`document.querySelector('#run-dock button').click()`);await wait(`__launches.length===2&&!document.querySelector('#run-dock button').disabled`);
    await savedDebug(server, true, ['cameras'], 'the header selection is what the next launch uses');
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`),false);
    assert.equal(await evaluate(`!document.querySelector('#run-debug-profile [data-profile]')`),false);
    await navigate(server.url,`!!document.querySelector('#settings-debug-overlay')`);
    assert.equal(await evaluate(`document.querySelector('#settings-debug-overlay').checked`),false);
    await evaluate(`document.querySelector('#settings-debug-overlay').click()`);
    assert.equal(await evaluate(`document.xrbConsole.debug.shownProfile()`),'cameras','re-enabling restores the saved profile');
    assert.equal(server.panel.jobs.list().length,0);
  });
});

test('empty Debug surfaces share styling and palette rows align with shared section headings', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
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
    const paletteSpacing = await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('.debug-library-group')),first=groups[0].querySelector('h2'),next=groups[1].querySelector('h2');return {first:first.getBoundingClientRect().top-document.querySelector('.debug-panel-tabs').getBoundingClientRect().bottom,next:next.getBoundingClientRect().top-groups[0].getBoundingClientRect().bottom,height:first.getBoundingClientRect().height}})()`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');` });
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url, `document.querySelector('#run-debug-empty')?.textContent==='No widgets added.'`);
    // In the console the same note is plain centred text on the drawer surface (no dashed box), at the shared size.
    assert.deepEqual(await evaluate(`(()=>{const e=document.querySelector('#run-debug-empty'),s=getComputedStyle(e);return {border:s.borderStyle,align:s.textAlign,font:s.fontSize,padding:s.padding}})()`), { border:'none',align:style.align,font:style.font,padding:style.padding });
    for (let i = 0; i < 100 && !(await evaluate(`!!document.querySelector('#component-settings h2')`)); i++) await sleep(30);
    // Hands is the first section of the Settings card, under its divider header (as a palette group under its tabs).
    const handsSpacing = await evaluate(`(()=>{const h=document.querySelector('#component-settings h2'),head=document.querySelector('.component-settings-card .settings-owner-heading');return {gap:h.getBoundingClientRect().top-head.getBoundingClientRect().bottom,height:h.getBoundingClientRect().height}})()`);
    assert.ok(Math.abs(paletteSpacing.first-handsSpacing.gap)<1, JSON.stringify({paletteSpacing,handsSpacing}));
    assert.ok(Math.abs(paletteSpacing.next-handsSpacing.gap)<1, 'Capture has the same section spacing as Hands');
    assert.equal(paletteSpacing.height,handsSpacing.height);
  });
});

test('leaving Debug stops its preview session but never an ordinary app', {skip:!process.env.XRB_TEST_BROWSER,timeout:30000},async t=>{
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

test('Apps rename uses the shared name field without changing font size or row height', {skip:!process.env.XRB_TEST_BROWSER,timeout:30000},async t=>{
  const server=await fixture(t);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(server.url,`!!document.querySelector('.proj[data-id="sample"] .name')`);
    const before=await evaluate(`(()=>{const p=document.querySelector('.proj[data-id="sample"]');return{font:getComputedStyle(p.querySelector('.name')).fontSize,left:p.querySelector('.name').getBoundingClientRect().left,height:p.getBoundingClientRect().height}})()`);
    const rename=async()=>evaluate(`document.querySelector('.proj[data-id="sample"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:150}));document.querySelector('#ctx-menu [data-act=rename]').click()`);
    await rename();
    assert.deepEqual(await evaluate(`(()=>{const p=document.querySelector('.proj[data-id="sample"]'),i=p.querySelector('.xrb-name-editor input');return{font:getComputedStyle(i).fontSize,weight:getComputedStyle(i).fontWeight,height:p.getBoundingClientRect().height,actions:p.querySelectorAll('.xrb-name-editor-actions button').length}})()`),{font:before.font,weight:'400',height:before.height,actions:2});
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

test('overlay keeps sparse Camera widgets to one block and widened widgets to two blocks', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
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
    assert.equal(await evaluate(`__overlayRoot.querySelector('[aria-label="Overlay position"] span').textContent`),'Top Â· Left');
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

test('widget resizing snaps between one and two blocks with cancellation and saved read-only sizing', { skip: !process.env.XRB_TEST_BROWSER, timeout: 45000 }, async t => {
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
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+delta,y:p.y,buttons:1});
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
    await send('Emulation.setDeviceMetricsOverride',{width:700,height:1100,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate(`Math.abs(document.querySelector('${selector}').getBoundingClientRect().width-document.querySelector('#debug-board').getBoundingClientRect().width)<1`));
    await saveBoardToDefault(server, evaluate);
    await evaluate(`localStorage.setItem('panel.selected','sample');`);
    fakeRun(server, 'sample', `ws://127.0.0.1:${await freePort()}/`);
    await navigate(server.url,`document.querySelector('#run-debug [data-instance="core.system"]')?.dataset.width==='fill'`);
    assert.equal(await evaluate(`document.querySelectorAll('#run-debug .debug-size-handle').length`),0);
    assert.ok(await evaluate(`Math.abs(document.querySelector('#run-debug [data-instance="core.system"]').getBoundingClientRect().width-document.querySelector('#run-debug').getBoundingClientRect().width)<1`));
  });
});

test('palette adds independent camera instances and saves gear options without app editing controls', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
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

test('sidebar cards fit active content across Apps, Plugins, Settings, Design, Hands and Debug', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server=await fixture(t,'enabled',true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1400,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('panel.selected','sample')`});
    for(const [route,selector] of [['','#projects'],['plugins/','#plugin-nav'],['settings/','#settings-nav'],['design?case=main&state=all','#states'],['hands/','.hands-panel'],['debug/','#debug-sidebar']]){
      await navigate(server.url+route,`!!document.querySelector('${selector}') && document.querySelector('${selector}').getBoundingClientRect().height>0 && document.querySelector('${selector}').textContent.trim().length>0 && !document.body.classList.contains('workspace-pending')${route===''?' && !document.querySelector(\'#dashboard\').hasAttribute(\'data-loading\')':''}${route==='hands/'?' && !!document.querySelector(\'[data-field="sizeFactor"]\')?.value':''}`);
      await sleep(250);
      const box=await evaluate(`(()=>{const e=document.querySelector('${selector}'),r=e.getBoundingClientRect(),s=getComputedStyle(e);return {height:r.height,top:r.top,max:parseFloat(s.maxHeight),scroll:e.scrollHeight,client:e.clientHeight}})()`);
      assert.ok(box.height<1000,`${route||'Apps'} fits its short content: ${JSON.stringify(box)}`);
      assert.ok(box.top+box.height<=1400,`${route} stays within the viewport`);
      const barTop=await evaluate(`document.querySelector('.xrb-status-bar')?.getBoundingClientRect().top ?? innerHeight`);
      assert.ok(box.top+box.height<=barTop,`${route||'Apps'} sidebar stays clear of the status bar: ${JSON.stringify({box,barTop})}`);
      if(route==='hands/'){
        await evaluate(`document.querySelector('[data-tab="post"]').click()`);await sleep(250);
        const meshHeight=await evaluate(`document.querySelector('.hands-panel').getBoundingClientRect().height`);
        assert.ok(meshHeight<box.height&&meshHeight<240,`empty Mesh shrinks instead of keeping Setup height: ${JSON.stringify({setup:box.height,mesh:meshHeight})}`);
      }
      if(route===''){
        const addSelector=await evaluate(`'#'+Array.from(document.querySelectorAll('#projects .xrb-add-action')).find(e=>e.getBoundingClientRect().height>0).id`);
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('${addSelector}')).borderTopStyle`),'solid');
        const point=await evaluate(`(()=>{const r=document.querySelector('${addSelector}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
        await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
        assert.equal(await evaluate(`document.querySelector('${addSelector}').matches(':hover')`),true,await evaluate(`(()=>{const b=document.querySelector('${addSelector}'),r=b.getBoundingClientRect(),e=document.elementFromPoint(${point.x},${point.y});return JSON.stringify({selector:'${addSelector}',rect:[r.left,r.top,r.width,r.height],hit:e?.outerHTML,body:document.body.className})})()`));
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('${addSelector}')).borderTopStyle`),'solid');
        await sleep(180);
        const addHover=await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${addSelector}'));return [s.backgroundColor,s.borderTopColor,s.color]})()`);
        const referencePoint=await evaluate(`(()=>{const reference=document.createElement('button');reference.id='sidebar-hover-reference';reference.className='proj';reference.textContent='Reference item';reference.style.cssText='position:absolute;top:48px;left:8px;width:140px;height:40px;z-index:10';document.querySelector('#projects').append(reference);const r=reference.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
        await send('Input.dispatchMouseEvent',{type:'mouseMoved',...referencePoint});
        await sleep(180);
        assert.deepEqual(addHover,await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('#sidebar-hover-reference'));return [s.backgroundColor,s.borderTopColor,s.color]})()`),'New project hover matches regular sidebar items');
        await evaluate(`document.querySelector('#sidebar-hover-reference').remove()`);
      }
      if(route.startsWith('design')){
        await evaluate(`import('/navigation.js').then(({renderRemoteUpdate})=>renderRemoteUpdate(document.querySelector('#panel-menu'),{available:true,core:{available:true,before:'abc',after:'def'}},()=>{}))`);
        assert.equal(await evaluate(`document.querySelector('.xrb-status-bar [data-status-item="update"]').dataset.needed`),'true','Design shows Update as needed in the status bar');
        assert.equal(await evaluate(`!!document.querySelector('.xrb-app-bar [data-maintenance], .xrb-app-bar [data-status-item]')`),false,'the Design header carries no maintenance label');
        assert.ok(await evaluate(`(()=>{const b=document.querySelector('.xrb-status-bar').getBoundingClientRect(),p=document.querySelector('.design-case-picker').getBoundingClientRect();return Math.abs(b.bottom-innerHeight)<1&&b.left===0&&Math.abs(b.right-document.documentElement.clientWidth)<1&&p.bottom<=b.top})()`),'the status bar spans the bottom of the viewport, clear of the header picker');
      }
    }
    assert.equal(server.panel.jobs.list().length,0);
  });
});

test('missing Hands provider is a deduplicated toast instead of a blocking launch dialog', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');const realFetch=fetch;window.__runRequests=0;window.fetch=(url,options={})=>{if(options.method==='POST'&&String(url).endsWith('/run')){__runRequests++;return Promise.resolve(new Response(JSON.stringify({error:'Hand requires a provider choice in Hands'}),{status:409,headers:{'content-type':'application/json'}}))}return realFetch(url,options)}` });
    await navigate(server.url + '?project=sample', `!!document.querySelector('#run-dock button') && !document.querySelector('#run-dock').hidden && !document.querySelector('#run-dock button').disabled`);
    for (let i=0;i<2;i++) {
      await evaluate(`document.querySelector('#run-dock button').click()`);
      for (let attempt=0;attempt<100;attempt++) { if(await evaluate(`__runRequests===${i+1} && !!document.querySelector('[data-toast-id="hands-provider-required"]') && !document.querySelector('#run-dock button').disabled`)) break; await sleep(30); }
      assert.equal(await evaluate(`document.querySelectorAll('[data-toast-id="hands-provider-required"]').length`), 1);
      assert.match(await evaluate(`document.querySelector('[data-toast-id="hands-provider-required"]').textContent`), /Hand requires a provider choice in Hands/);
      assert.equal(await evaluate(`document.querySelector('#ask').open`), false);
      assert.equal(await evaluate(`document.querySelector('#run-dock button').getAttribute('aria-label')`), 'Start');
    }
    await evaluate(`{const previous=fetch;window.fetch=(url,options={})=>options.method==='POST'&&String(url).endsWith('/run')?Promise.resolve(new Response(JSON.stringify({error:'Unexpected startup failure'}),{status:500,headers:{'content-type':'application/json'}})):previous(url,options);document.querySelector('#run-dock button').click()}`);
    for(let attempt=0;attempt<100;attempt++){if(await evaluate(`document.querySelector('#ask').open`))break;await sleep(30)}
    assert.equal(await evaluate(`document.querySelector('#ask').open`), true, 'unexpected failures retain the detailed modal');
    assert.match(await evaluate(`document.querySelector('#ask').textContent`), /Unexpected startup failure/);
    assert.equal(server.panel.jobs.list().length, 0, 'no managed run is admitted');
    assert.equal(server.panel.runner.state().phase, 'idle');
  });
});

test('widget readouts stay aligned, Machine colors match and graphs share a bottom baseline', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden`);
    await evaluate(`import('/debug/tools/cards.mjs').then(async mod=>{const lib=await mod.loadCards(),root=document.createElement('div');root.id='widget-layout-fixture';root.className='app-debug-grid';root.style.width='1000px';document.body.append(root);const listeners=new Map(),client={connected:true,plugins:[],subscribe(topic,fn){listeners.set(topic,fn);fn({declaration:lib.CORE_TOPICS[topic],values:null});return()=>listeners.delete(topic)}};globalThis.__emitWidget=(topic,values,declared=true)=>listeners.get(topic)({declaration:declared?lib.CORE_TOPICS[topic]:null,values});lib.mountCards(root,['core.frame','core.machine','core.renderer'],{client});})`);
    await evaluate(`__emitWidget('core.machine',{cpu:93,gpu:25,memoryUsed:17179869184,memoryTotal:68719476736,videoMemoryUsed:1073741824,videoMemoryTotal:25769803776});for(let i=0;i<3;i++)__emitWidget('core.renderer',{calls:6+i,triangles:4644+i*12,geometries:2,textures:1,programs:2,eyeWidth:256,eyeHeight:256})`);
    let timingLeft: number | null = null;
    for (const fps of [60, 59.9, 120, 9.9]) {
      await evaluate(`__emitWidget('core.frame',{fps:${fps},frameMs:1000/${fps},avgFps:${fps},low1:${fps},low01:${fps},renderMs:.1,latencyMs:null})`);
      const headline = await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('#widget-layout-fixture .app-debug-headline-stat'));return groups.map(g=>{const label=g.children[0],value=g.children[1],r=value.getBoundingClientRect();return {label:label.textContent,value:value.textContent,left:r.left,top:r.top,font:getComputedStyle(value).fontSize,labelAbove:label.getBoundingClientRect().bottom<=r.top}})})()`);
      assert.deepEqual(headline.map((g: any) => g.label), ['fps', 'ms per frame']);
      assert.deepEqual(headline.map((g: any) => g.value), [fps.toFixed(1), (1000/fps).toFixed(1)]);
      assert.ok(headline.every((g: any) => g.labelAbove)); assert.equal(headline[0].font, headline[1].font); assert.equal(headline[0].top, headline[1].top);
      if (timingLeft !== null) assert.equal(headline[1].left, timingLeft, 'changing digits never shifts frame time');
      timingLeft = headline[1].left;
    }
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#widget-layout-fixture'),frame=r.querySelector('.app-debug-frame-chart').getBoundingClientRect(),machine=r.querySelector('.app-debug-machine-chart').getBoundingClientRect(),facts=r.querySelector('.app-debug-facts').getBoundingClientRect();const padding=parseFloat(getComputedStyle(r.querySelector('[data-topic="core.frame"]')).paddingBottom);return Math.abs(frame.bottom-machine.bottom)<1&&frame.height===machine.height&&Math.abs((frame.top-facts.bottom)-padding)<1})()`), 'Frame and Machine graphs align at the bottom with a clear gap above');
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

test('camera preview has a neutral empty tile, gear settings and no stale frames', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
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

for (const mode of ['disabled', 'absent']) test(`app Debug card stays hidden when its module is ${mode}`,  { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async t => {
  const server = await fixture(t, mode);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}?project=sample`, `document.querySelectorAll('#projects .proj').length===3 && document.querySelector('#run-card').hidden`);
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

test('the first Debug choice stores the shown built-in profiles and names the stored one', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const server = await fixture(t, 'enabled', false, false), library = async () => (await fetch(server.url + 'api/debug/presets')).json();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(20); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityTab','debug');localStorage.setItem('panel.activityOpen','1');localStorage.setItem('panel.selected','sample');` });
    await navigate(server.url, `!!document.querySelector('#run-debug-profile [data-profile="cameras"]') && !!document.querySelector('#settings-debug-overlay')`);
    assert.equal((await library()).stored, false, 'showing Debug stores nothing');
    await evaluate(`document.querySelector('#run-debug-profile [data-profile="cameras"]').click()`);
    await wait(`/^l-/.test(document.querySelector('#run-debug-profile [aria-checked="true"]')?.dataset.profile)`);
    const stored = await library(), cameras = stored.document.presets.find((p: any) => p.name === 'Cameras').id; assert.equal(stored.stored, true); assert.match(cameras, /^l-[0-9a-f]{32}-[0-9a-z]{12}$/);
    await savedDebug(server, false, [cameras], 'the app names the stored layout');
    await navigate(server.url + 'debug/', `document.querySelectorAll('#debug-board .app-debug-card').length>0`);
    assert.equal((await library()).revision, stored.revision, 'the Debug page shows the same library');
  });
});
