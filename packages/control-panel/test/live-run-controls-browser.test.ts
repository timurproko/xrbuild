import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';

// Every frame, what each live control shows; a change must go old -> new once, never back to old in between.
const SAMPLER = `window.__samples = []; (function tick() {
  const flat = document.querySelector('input[data-run-param="flat"]'), scale = document.querySelector('[name="rendering.renderScale"]'), aa = document.querySelector('[name="rendering.antialias"]');
  window.__samples.push({ t: Math.round(performance.now()), flat: flat ? flat.checked : null, mode: flat?.nextElementSibling?.textContent, scale: scale ? scale.value : null, aa: aa ? aa.value : null });
  window.__sampling = requestAnimationFrame(tick); })();`;
const transitions = (values: unknown[]) => values.filter((v, i) => i === 0 || v !== values[i - 1]);
// Render display defaults apply to unset fields without storing overrides or selecting a quality preset.
const renderDefaults = { scale: '1', antialias: 'off', occlusion: 'off' };

test('items 27 and 31: live run controls change at once, never flick back, survive a reload and are temporary for the run', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'live-controls' });
  const project = path.join(workspace, 'projects/Apps/viewer');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Viewer', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Viewer</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const projectId = ((await fetch(new URL('/api/projects', server.url)).then(r => r.json())).projects as { id: string; manifest?: { name: string } }[]).find(p => p.manifest?.name === 'Viewer')!.id;
  // The app's saved Run settings: live controls never write them, so the preset they match stays the one checked.
  const portable = async () => { const view = await fetch(new URL(`/api/projects/${encodeURIComponent(projectId)}/portable-run`, server.url)).then(r => r.json()); return { values: view.values, workingRevision: view.workingRevision, choice: view.choice }; };
  const savedBefore = await portable();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    // The running host answers a view switch only after a while, as a real one does.
    (server.panel.runner as unknown as { setView: (flat: boolean) => Promise<void> }).setView = () => new Promise(r => setTimeout(r, 400));
    const viewerRoute = `/api/projects/${encodeURIComponent(projectId)}`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
      const realFetch = window.fetch.bind(window);
      // Startup answers that redraw the Runtime card: a redraw makes its controls again, so keyboard focus on one is lost.
      const redrawing = new Map([['/api/plugins', 'plugins'], [${JSON.stringify(`${viewerRoute}/portable-run`)}, 'savedRunSettings'], [${JSON.stringify(`${viewerRoute}/runtime-settings`)}, 'runOverrides']]);
      const reads = window.__redrawingReads = Object.fromEntries([...redrawing.values()].map(name => [name, { started: 0, applied: 0 }]));
      window.fetch = (input, init) => {
        const u = new URL(String(input instanceof Request ? input.url : input), location.href);
        // Delay live writes so project reloads can race them.
        if (/\/(app-rendering|app-cursor|runtime-settings)$/.test(u.pathname) && init?.method === 'PUT') return new Promise(r => setTimeout(r, window.__putDelay ?? 400)).then(() => realFetch(input, init));
        const read = (init?.method ?? 'GET') === 'GET' && reads[redrawing.get(u.pathname)];
        if (!read) return realFetch(input, init);
        read.started++;
        // The page redraws as soon as it has parsed the answer, so one task later that redraw is done.
        const applied = () => setTimeout(() => read.applied++);
        return realFetch(input, init).then(response => {
          const json = response.json.bind(response);
          response.json = () => json().finally(applied);
          return response;
        }, error => { applied(); throw error; });
      };
    })()` });
    const { identifier: holdBuildRead } = await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
      const fetchWithDelays = window.fetch;
      window.fetch = async (input, init) => {
        const response = await fetchWithDelays(input, init);
        if (input !== ${JSON.stringify(`${viewerRoute}/portable-run/build`)} || init?.method !== 'GET' || window.releaseBuildSettings) return response;
        await new Promise(resolve => { window.releaseBuildSettings = resolve; });
        const json = response.json.bind(response);
        response.json = async () => {
          const data = await json();
          const shown = event => {
            if (event.detail.id !== ${JSON.stringify(projectId)}) return;
            document.removeEventListener('run-settings-shown', shown);
            window.buildSettingsShown = true;
          };
          document.addEventListener('run-settings-shown', shown);
          return data;
        };
        return response;
      };
    })()` });
    const row = `document.querySelector('nav .proj[data-id="' + CSS.escape(${JSON.stringify(projectId)}) + '"]')`;
    const currentSettings = `document.querySelector('#component-settings')?.dataset.dropdownScope?.startsWith(${JSON.stringify(`${projectId}:`)})`;
    const pick = async () => {
      await navigate(server.url, `!!(${row})`);
      await evaluate(`(${row}).click()`);
      await until(currentSettings, 'Viewer settings are selected');
    };
    await pick();
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: holdBuildRead });
    const run = { ...server.panel.runner.state(), projectId, phase: 'running', flat: false, startedMs: Date.now(), channelUrl: 'ws://127.0.0.1:9/' };
    (server.panel.runner as any).s = run; server.hub.send('run', run);
    await until(`${currentSettings} && !!document.querySelector('#act-flat:enabled') && !!document.querySelector('[name="rendering.renderScale"]')`, 'the live projection switch accepts input and render scale is present');
    // The page knows the app runs (its next-start settings lock) before the test changes anything.
    await until(`!!document.querySelector('[data-run-locked]')`, 'the page shows the running app');
    // An answer still on its way would redraw the card between the focus and the Tab below.
    await until(`Object.values(window.__redrawingReads).every(read => read.started > 0 && read.applied === read.started)`, 'Viewer\'s saved Run settings, the plugin inventory and the run\'s overrides are applied');
    await until(`typeof window.releaseBuildSettings === 'function'`, 'the Build settings response is ready to release');
    // Live run controls never flick back: two Space presses before any host reply must both reach the focused switch.
    const delayedView = server.panel.runner.setView, requests: boolean[] = [];
    const pending = Promise.withResolvers<void>();
    server.panel.runner.setView = flat => { requests.push(flat); return pending.promise; };
    const key = (type: 'keyDown' | 'keyUp', code: 'Tab' | 'Space') => send('Input.dispatchKeyEvent', {
      type, code, ...(code === 'Tab' ? { key: 'Tab', windowsVirtualKeyCode: 9 } : { key: ' ', windowsVirtualKeyCode: 32 }),
    });
    try {
      await evaluate(`document.querySelector('.settings-owner-heading [data-collapse]').focus()`);
      await key('keyDown', 'Tab');
      await key('keyUp', 'Tab');
      assert.equal(await evaluate('document.activeElement.id'), 'act-flat', 'Tab reaches the live projection switch');
      const projection = () => evaluate(`(()=>{const s=document.querySelector('#act-flat');return [document.activeElement===s,s.checked,s.nextElementSibling.textContent,s.getAttribute('aria-description')];})()`);
      await key('keyDown', 'Space');
      // A late Build settings response asks for a Settings redraw between the two native key events.
      await evaluate('window.releaseBuildSettings()');
      await until('window.buildSettingsShown === true', 'the panel applied the Build settings response while Space was held');
      await key('keyUp', 'Space');
      assert.deepEqual(await projection(), [true, false, 'Orthographic', 'Orthographic'], 'the first Space toggles Camera even when Build settings arrive mid-press');
      await key('keyDown', 'Space');
      await key('keyUp', 'Space');
      assert.deepEqual(await projection(), [true, true, 'Perspective', 'Perspective'], 'the second Space returns Camera to Perspective with focus intact');
      for (let i = 0; i < 80 && requests.length < 2; i++) await sleep(50);
      assert.deepEqual(requests, [true, false]);
    } finally { pending.resolve(); server.panel.runner.setView = delayedView; }
    // A steady stream of status from the running app, as a real run sends.
    const ticker = setInterval(() => server.hub.send('status', { pageFps: 60, hostFps: 60 }), 50);
    try {
      await evaluate(SAMPLER);
      await evaluate(`document.querySelector('input[data-run-param="flat"]').click()`);
      // Meanwhile the run reports itself again and again, still with the old view (the host has not switched yet).
      for (let i = 0; i < 6; i++) { await sleep(100); server.hub.send('run', { ...run }); }
      await sleep(50);
      run.flat = true;
      server.hub.send('run', run);
      await sleep(400);
      // Render scale and anti-aliasing change through their dropdowns' value fields.
      // While each write is under way, other project news reloads the list (still the saved, older values).
      const reloads = async () => { for (let i = 0; i < 4; i++) { await sleep(80); server.hub.send('project', {}); server.hub.send('run', { ...run, flat: true }); } };
      await evaluate(`(() => { const i = document.querySelector('[name="rendering.renderScale"]'); i.value = '1.5'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await reloads();
      await sleep(400);
      await evaluate(`(() => { const i = document.querySelector('[name="rendering.antialias"]'); i.value = 'fxaa'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await reloads();
      await sleep(900);
      const samples = await evaluate(`(cancelAnimationFrame(window.__sampling), window.__samples)`) as { flat: boolean; mode: string; scale: string; aa: string }[];
      assert.ok(samples.every(s => s.mode === (s.flat ? 'Perspective' : 'Orthographic')), 'mode follows the switch on every frame, including pending live changes');
      assert.deepEqual(transitions(samples.map(s => s.flat)), [true, false], `Perspective goes off once and stays off (${JSON.stringify(transitions(samples.map(s => s.flat)))})`);
      assert.deepEqual(transitions(samples.map(s => s.scale)), [renderDefaults.scale, '1.5'], 'Render scale changes once from the displayed 100%');
      assert.deepEqual(transitions(samples.map(s => s.aa)), [renderDefaults.antialias, 'fxaa'], 'Anti-aliasing changes once from the displayed Off');
    } finally { clearInterval(ticker); }
    // Review 15, 2: reloaded during the run, the page shows the run's temporary choices, and a later change keeps them.
    // Those are the choices the run holds. A reload cancels a write still on its way, and on a loaded runner the panel
    // was still finding the project when the reload came, so it never read the anti-aliasing write.
    const heldRender = () => { const r = server.panel.runtimeSettings(projectId)?.rendering; return { renderScale: r?.renderScale, antialias: r?.antialias }; };
    for (let i = 0; i < 200 && heldRender().antialias !== 'fxaa'; i++) await sleep(50);
    assert.deepEqual(heldRender(), { renderScale: 1.5, antialias: 'fxaa' }, 'the run holds both Render changes before the page reloads');
    await pick();
    await until(`document.querySelector('#act-flat + .ds-switch-side')?.textContent === 'Orthographic'`, 'reload reflects the live projection');
    // A refused live edit must roll back both the native checkbox and the label drawn next to it.
    server.panel.runner.setView = async () => { throw new Error('View unavailable'); };
    assert.equal(await evaluate(`(document.querySelector('#act-flat').click(),document.querySelector('#act-flat + .ds-switch-side').textContent)`), 'Perspective');
    await until(`!document.querySelector('#act-flat').checked && document.querySelector('#act-flat + .ds-switch-side')?.textContent === 'Orthographic'`, 'a refused view restores the switch and mode');
    await until(`document.querySelector('[name="rendering.renderScale"]')?.value === '1.5' && document.querySelector('[name="rendering.antialias"]')?.value === 'fxaa'`, 'a reloaded page shows the run\'s temporary Render settings');
    await evaluate(`(() => { for (const [k,v] of [['quality','high'],['renderScale','2'],['ambientOcclusion','off']]) { const i = document.querySelector('[name="rendering.'+k+'"]'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    const viewer = async () => (await discoverProjectCatalog(repo, workspace, (server.panel as any).projects)).projects.find(({ project }: any) => project.id === projectId)!.project;
    for (let i = 0; i < 40 && (server.panel.appRendering(await viewer()).renderScale !== 2 || server.panel.appRendering(await viewer()).ambientOcclusion !== 'off' || server.panel.appRendering(await viewer()).quality !== 'high'); i++) await sleep(50);
    assert.deepEqual(server.panel.appRendering(await viewer()), { antialias: 'msaa-2', renderScale: 2, quality: 'high', ambientOcclusion: 'off', eyeWidth: 'full' }, 'Quality replaces all fields, and later changes merge in gesture order');
    // Review 15, 1: Stop while a change is still on the way. It reaches the panel after the run ended and is never saved.
    await evaluate(`window.__putDelay = 700; (() => { const i = document.querySelector('[name="rendering.antialias"]'); i.value = 'smaa'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(100);
    // Item 31: what changed during the run was temporary. The run ends: every control is back at its pre-run value, and
    // nothing was saved (a reload shows the same, and the app's settings file is untouched).
    const idle = { ...run, phase: 'idle', projectId: null, startedMs: null, channelUrl: null };
    (server.panel.runner as any).s = idle; server.hub.send('run', idle);
    const preRun = `(() => { const flat = document.querySelector('input[data-run-param="flat"]'), scale = document.querySelector('[name="rendering.renderScale"]'), aa = document.querySelector('[name="rendering.antialias"]');
      return !!flat && flat.checked === true && flat.nextElementSibling?.textContent === 'Perspective'
        && scale?.value === ${JSON.stringify(renderDefaults.scale)} && aa?.value === ${JSON.stringify(renderDefaults.antialias)}
        && document.querySelector('[name="rendering.quality"]')?.value === ''
        && document.querySelector('[name="rendering.ambientOcclusion"]')?.value === ${JSON.stringify(renderDefaults.occlusion)}; })()`;
    await until(preRun, 'the controls return to their pre-run values when the run ends');
    await sleep(900);
    await pick();
    await until(preRun, 'nothing from the run was saved');
    assert.equal(JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8')).rendering, undefined, 'the Render settings were not saved');
    assert.deepEqual(await portable(), savedBefore, 'no live action wrote the saved Run settings or changed which preset they match');
  });
});
