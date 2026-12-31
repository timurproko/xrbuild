import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { validateToolLinks } from '../src/navigation.ts';
import { navigationItems } from '../ui/features/shell/navigation.js';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { handsMarkup, renderHands } from './helpers/hands-markup.ts';
import { IMPORT_MAP, serveUiFile } from './helpers/ui-files.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { designSystemSource } from './design-system-source.ts';
import { handMeshDisplayName } from '../ui/shared/models/hand-mesh-name.ts';

const ui = path.resolve(import.meta.dirname, '../ui');
test('Hands has minimal persistent panels, stable live mounts and scene-only controls', async () => {
  const html = await handsMarkup();
  for (const id of ['hands-provider', 'hands-form', 'hands-session-actions', 'hands-adjustments-root', 'hands-canvas', 'hands-view-reset', 'hands-fullscreen']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.indexOf('id="hands-session-actions"') < html.indexOf('id="hands-provider"'));
  assert.doesNotMatch(html, /hands-save|hands-reload|hands-availability|hands-session-status|hands-previous-session|hands-record/);
  assert.match(html, /<div id="hands-adjustments-root"[^>]*hidden=""/);
  // The header's maintenance chips (Restart, Rebuild, Update) are shared navigation, not Hands controls.
  assert.doesNotMatch(html, /data-maintenance=/, 'Restart, Rebuild and Update live in the shared status bar');
  const handsOwn = html.replace(/<span [^>]*data-maintenance="[a-z]+"[^>]*>[^<]*<\/span>/g, '');
  assert.doesNotMatch(handsOwn, /hands-diagnostics|Acquisition diagnostics|Local fixture|Motion \+ pinch|Restart|Capture|Calibration/);
  assert.equal((html.match(/Pause/g) ?? []).length, 1, 'the only Pause is the run control\'s');
  assert.match(html, /<button type="button" class="ds-run-button ds-run-pause" id="hands-pause" data-run-pause="true" aria-label="Pause" disabled=""><\/button>/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 4, 'only the Setup, Transform, Display and Layers tabs (Hands lines are in the console\'s Logs)');
  assert.deepEqual([...html.matchAll(/role="tab"[^>]*data-tab-label="([^"]+)"/g)].map(match => match[1]), ['Setup', 'Transform', 'Display', 'Layers'], 'Layers follows Display');
  assert.match(html, /<div class="ds-stack ds-sidebar-content hands-layers" id="hands-post-panel" data-tab-panel="post" role="tabpanel" aria-labelledby="hands-adjustments-page-tab-post" hidden="">[\s\S]*?id="hands-layer-picker"/, 'the page draws the Layers frame itself, hidden until its tab is chosen');
  // The page's strip and panels carry the ids and roles that tie them together; the editor writes none of them.
  assert.match(html, /id="hands-adjustments-page-tab-geometry"[^>]*data-tab="geometry" role="tab" aria-controls="hands-adjustments-page-panel-geometry"/);
  assert.match(html, /id="hands-adjustments-page-tab-setup"[^>]*role="tab" aria-controls="hands-setup"/);
  const live = await fs.readFile(path.join(ui, 'features/hands/hands-live-controls.js'), 'utf8');
  const state = await fs.readFile(path.join(ui, 'state/hands-page-store.ts'), 'utf8');
  assert.match(state, /next Start or app launch/);
  assert.match(state, /active session is not switched/);
  assert.doesNotMatch(live, /button\.title = state\.title/, 'Start and its status label have no hover hint');
  const markup = html;
  for (const id of ['hands-view-reset', 'hands-fullscreen']) assert.match(markup, new RegExp(`id="${id}"[^>]*data-no-tooltip`));
  assert.match(markup, /aria-label="View options" data-no-tooltip/);
  assert.match(markup, /<section class="ds-card hands-viewport" id="hands-viewport"[\s\S]*<section class="ds-card hands-panel" id="hands-panel" aria-label="Hand setup and adjustments">[\s\S]*?role="tablist"[\s\S]*?<\/div>\s*<div id="hands-setup" class="ds-sidebar-content ds-stack hands-source" role="tabpanel" aria-labelledby="hands-adjustments-page-tab-setup">/, 'setup moved into the single right card after the viewer');
  assert.equal((markup.match(/class="ds-card hands-panel"/g) ?? []).length, 1);
  assert.match(markup, /<div class="hands-header-run ds-run-control" data-react-island=""><div id="hands-session-actions" class="hands-session-actions" data-panel-run-control="true"><button type="button" id="hands-start-stop" class="ds-run-button"[^>]*disabled=""><svg[\s\S]*?<span class="ds-visually-hidden">Start<\/span><\/button><button type="button" class="ds-run-button ds-run-pause" id="hands-pause" data-run-pause="true" aria-label="Pause" disabled=""><\/button><span id="hands-live-state" class="ds-run-status" role="status" data-tone="idle"><span class="ds-run-status-text">Ready<\/span><\/span><\/div><\/div>/, 'Start is the header play icon from the first paint, disabled until live controls load');
  assert.match(live, /document\.getElementById\('hands-start-stop'\) \?\? document\.createElement\('button'\)/);
  assert.match(markup, /<div id="hands-adjustments-root" class="ds-sidebar-content ds-stack" hidden=""><\/div>/, 'adjustments stay hidden until their editor mounts');
  assert.doesNotMatch(markup, /unavailable in this version/);
  assert.match(markup, /class="ds-tabs hands-adjustment-tabs" role="tablist"/, 'tabs exist before the editor loads');
  assert.doesNotMatch(markup, /hands-view-empty/, 'the viewer carries no centre text');
  assert.doesNotMatch(markup, /data-tab="log"|hands-log/, 'diagnostics live in the console\'s Logs (source Hands), not in a Hands tab');
  const activity = await fs.readFile(path.join(ui, 'features/hands/hands-activity.js'), 'utf8');
  assert.match(activity, /fetch\('\/api\/activity', \{ method: 'POST'/, 'page-only Hands lines go to the activity history');
  assert.match(activity, /if \(last\.get\(subject\) === line\) return;/, 'the same line twice in a row is sent once');
  for (const file of ['pages/hands.ts', 'features/hands/hands-live-controls.js', 'features/hands/hands-postprocessing.js']) assert.doesNotMatch(await fs.readFile(path.join(ui, file), 'utf8'), /hands-log\.js/);
  assert.match(await fs.readFile(path.join(ui, 'features/hands/hands-tab-memory.js'), 'utf8'), /if \(saved === 'log'\) \{ localStorage\.removeItem\(HANDS_TAB_KEY\); return ''; \}/, 'a remembered Log tab opens the first tab');
  assert.match(markup, /<input type="hidden" id="hands-view-options" name="view" value="\[\]"\/>/, 'grid, axes and the object all start hidden');
  const viewSource = await fs.readFile(path.join(ui, 'features/hands/hands-view.js'), 'utf8'), gizmo = await fs.readFile(path.join(ui, 'features/hands/hands-axis-gizmo.js'), 'utf8');
  assert.match(viewSource, /renderer\.render\(scene, camera\); axes\.render\(renderer, camera\);/, 'axes render as a corner widget after the scene');
  assert.doesNotMatch(viewSource, /AxesHelper/);
  assert.match(viewSource, /const refit = \(\) => \{ fit\(\); if \(sized[^}]*renderer\.render\(scene, camera\)/, 'the canvas is redrawn in the same frame on resize');
  assert.match(viewSource, /new hostWindow\.ResizeObserver\(refit\); resize\.observe\(host\)[\s\S]*fit\(\); observe\(\);/, 'the canvas is sized before the first frame and follows its host, also in a view window');
  assert.match(viewSource, /setHost\(element = viewport, win = window\)/, 'the view can move into a separate window and back');
  assert.match(viewSource, /if \(sized\) \{ renderer\.render\(scene, camera\)/, 'no frame draws at the default canvas size');
  assert.match(gizmo, /camera\.quaternion\.copy\(viewCamera\.quaternion\)/, 'the widget turns with the view camera');
  assert.match(gizmo, /renderer\.getViewport\(full\)[\s\S]*renderer\.setViewport\(full\);/, 'the main viewport is restored in the same CSS units');
  assert.doesNotMatch(gizmo, /getPixelRatio/, 'no pixel-ratio rescaling that would shrink the main view on scaled displays');
  assert.doesNotMatch(markup, /hands-resolution|hands-custom-resolution|Monitor resolution/, 'Setup has no monitor resolution controls');
  assert.match(markup, /data-options="cube\|sphere\|suzanne"[^>]*>[^]*?<input type="hidden" id="hands-object" name="object" value="cube"\/>/, 'Setup chooses one centre object');
  assert.match(markup, /id="hands-grid-color"[^>]*class="ds-swatch"/, 'Setup chooses the grid color');
  const targetsSource = await fs.readFile(path.join(ui, 'features/hands/hands-targets.js'), 'utf8');
  assert.match(targetsSource, /new PinchTarget\(object[\s\S]*new GrabTarget\(object/, 'one object carries both hand checks');
  const mesh = JSON.parse(await fs.readFile(path.join(ui, 'features/hands/hands-suzanne.json'), 'utf8'));
  assert.equal(mesh.format, 'xrbuild-mesh'); assert.equal(mesh.positions.length % 3, 0); assert.equal(mesh.indices.length % 3, 0);
  assert.ok(Math.max(...mesh.indices) < mesh.positions.length / 3, 'mesh indices stay in range');
  assert.match(markup, /data-options="grid\|axes\|object"/, 'View offers only Grid, Axes and Object');
  assert.doesNotMatch(viewSource, /setMonitor|monitorSize|monitorShown|new THREE\.LineLoop\(/, 'the unused monitor overlay is removed');
  assert.match(live, /for \(const label of \['Start', 'Stop'\]\)/, 'Start keeps one width for every label');
  assert.match(live, /button\.id = 'hands-start-stop'; button\.className = 'ds-run-button';/);
  assert.doesNotMatch(live, /Press Start to track the saved provider/);
  assert.match(await fs.readFile(path.join(ui, 'pages/hands.ts'), 'utf8'), /setup: true,/, 'the page tells the editor its tab strip, Setup panel and selected tab are the page\'s own');
  const shell = await fs.readFile(path.join(ui, 'features/hands/hands-shell.js'), 'utf8');
  assert.match(shell, /requestFullscreen\(\)/); assert.match(shell, /ArrowLeft/);
  assert.doesNotMatch(shell, /fetch\(|innerHTML\s*=.*tabpanel|replaceChildren/);
  const page = await fs.readFile(path.join(ui, 'pages/hands.ts'), 'utf8');
  assert.match(page, /resetView: \(\) => view\?\.resetView\(\)/, 'the page model\'s Reset callback resets the view');
  assert.match(page, /let gridOpacity = Number\.isFinite\(savedOpacity\) \? Math\.min\(1, Math\.max\(0, savedOpacity\)\) : \.1;/, 'only an absent or invalid saved opacity uses the 0.1 default');
  assert.match(page, /view\?\.setGrid\(\{ color: gridColor, opacity: gridOpacity \}\)/, 'the viewer and both controls use the same opacity');
  // The Layers tab is one shared module, mounted once; it owns both section editors.
  assert.match(page, /import \{ mountHandLayers \} from '\.\.\/features\/hands\/hands-layers\.js'/);
  assert.equal((page.match(/mountHandLayers\(\$\('hands-post-panel'\)/g) ?? []).length, 1);
  const layersModule = await fs.readFile(path.resolve(import.meta.dirname, '../ui/features/hands/hands-layers.js'), 'utf8');
  assert.match(layersModule, /import \{ mountHandsPostprocessing \} from '\.\/hands-postprocessing\.js'/);
  assert.equal((layersModule.match(/mountHandsPostprocessing\(meshRoot, \{ \.\.\.meshOptions, /g) ?? []).length, 1);
  assert.match(page, /postprocessing\.dispose\(\)/);
  assert.doesNotMatch(page, /mountRecordingTools|mountHandsTools|import\(status\.module\)/);
  assert.match(page, /export const handsPage = \{ get view\(\)/);
  assert.match(page, /view\.active \|\| view\.replaying/);
});

test('Hands grid opacity defaults to 0.1 and preserves stored values', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-grid' });
  const panel = createServer({ repo: path.resolve(ui, '../../..'), workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const ready = `document.body?.dataset.handsView==='ready' && !!document.querySelector('[data-field="sizeFactor"]')`;
      const values = `[document.querySelector('#hands-grid-opacity').value, document.querySelector('#hands-grid-opacity-range').value]`;
      await navigate(`${panel.url}hands/`, ready);
      assert.deepEqual(await evaluate(values), ['0.1', '0.1']);
      assert.equal(await evaluate(`localStorage.getItem('xrb.hands.gridOpacity')`), null, 'opening Hands does not persist the fallback');
      for (const saved of ['0.65', '0']) {
        await evaluate(`localStorage.setItem('xrb.hands.gridOpacity', '${saved}')`);
        await navigate(`${panel.url}hands/`, ready);
        assert.deepEqual(await evaluate(values), [saved, saved], 'stored opacity survives reload, including zero');
      }
    });
  } finally {
    await panel.close();
  }
});

// Intent: a bug fix. The up arrow beside Object position, Grid opacity and Mesh brightness steps its number: the page's
// own delegated stepper handler must cover them, since the shared number field draws the arrows and does not step itself.
test('the up arrows on Object position, Grid opacity and Mesh brightness step their numbers', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-steppers' });
  const panel = createServer({ repo: path.resolve(ui, '../../..'), workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-mesh-brightness')`);
      const press = (id: string) => evaluate(`(()=>{const input=document.querySelector('#${id}');input.closest('.ds-number-control').querySelector('[data-number-step="up"]').click();return input.value;})()`);
      assert.equal(await press('hands-object-x'), '1');
      assert.equal(await press('hands-grid-opacity'), '0.11');
      assert.equal(await press('hands-mesh-brightness'), '1.01');
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('xrb.hands.objectPosition')).x`), 1, 'the stepped position is the saved one');
    });
  } finally {
    await panel.close();
  }
});

// Intent: the Hands page's controllers receive a choice through the page's callbacks, remember it in this browser and the page
// shows it again after a reload (the Object dropdown, Object position and Grid opacity).
test('Object, Object position and Grid opacity picks are remembered and shown again after a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-remember' });
  const panel = createServer({ repo: path.resolve(ui, '../../..'), workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const ready = `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-object')`;
      const read = `({object: document.querySelector('#hands-object').value, label: document.querySelector('#hands-object').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim(), x: document.querySelector('#hands-object-x').value, opacity: document.querySelector('#hands-grid-opacity').value, range: document.querySelector('#hands-grid-opacity-range').value})`;
      await navigate(`${panel.url}hands/`, ready);
      await evaluate(`(()=>{const v=document.querySelector('#hands-view-options');v.value='["grid"]';v.dispatchEvent(new Event('change',{bubbles:true}));const o=document.querySelector('#hands-object');o.value='sphere';o.dispatchEvent(new Event('change',{bubbles:true}));
        const put=(e,v)=>Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);const x=document.querySelector('#hands-object-x');put(x,'42');x.dispatchEvent(new Event('input',{bubbles:true}));
        const g=document.querySelector('#hands-grid-opacity');put(g,'0.4');g.dispatchEvent(new Event('input',{bubbles:true}));
        })()`);
      assert.deepEqual(await evaluate(read), { object: 'sphere', label: 'Sphere', x: '42', opacity: '0.4', range: '0.4' }, 'the page shows the choices at once');
      assert.equal(await evaluate(`document.querySelector('#hands-view-options').value`), '["grid"]', 'a View pick stays after the later picks redraw the page');
      await navigate(`${panel.url}hands/`, ready);
      assert.deepEqual(await evaluate(read), { object: 'sphere', label: 'Sphere', x: '42', opacity: '0.4', range: '0.4' }, 'and again after a reload');
    });
  } finally {
    await panel.close();
  }
});

// Intent: a bug fix. A redraw of the Display box (here folding and unfolding it) must keep the person's choices; putting
// back the defaults showed an unchecked Skeleton as checked while the skeleton stayed hidden.
test('a Display choice stays as set when the Display box redraws', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-display' });
  const panel = createServer({ repo: path.resolve(ui, '../../..'), workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-display-choices input')`);
      const skeleton = `document.querySelector('#hands-display-choices input')`;
      const refold = `document.querySelector('#hands-display-toggle').click(); document.querySelector('#hands-display-toggle').click();`;
      assert.equal(await evaluate(`${skeleton}.checked`), true);
      await evaluate(`${skeleton}.click(); ${refold}`);
      assert.equal(await evaluate(`${skeleton}.checked`), false, 'Skeleton stays unchecked after the box redraws');
      await evaluate(`${skeleton}.click(); ${refold}`);
      assert.equal(await evaluate(`${skeleton}.checked`), true, 'pressing it again shows it');
      assert.deepEqual(JSON.parse(await evaluate(`localStorage.getItem('xrb.hands.display')`)), ['mesh', 'skeleton']);
    });
  } finally {
    await panel.close();
  }
});

test('collapsed Hands Display gives a yellow layer badge a named dot immediately after its name', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async () => {
  const panel = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url!, 'http://localhost').pathname;
      if (pathname !== '/') { await serveUiFile(res, ui, pathname); return; }
      res.setHeader('content-type', 'text/html');
      res.end(`<!doctype html><meta charset="utf-8">${IMPORT_MAP}
        <link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/pages/style.css">
        <link rel="stylesheet" href="/features/hands/hands.css"><div id="viewport" class="hands-viewport" style="width:450px;height:300px;position:relative"></div>`);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => panel.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(`http://127.0.0.1:${(panel.address() as import('node:net').AddressInfo).port}/`, `!!document.querySelector('#viewport')`);
      await evaluate(`(async()=>{
        const { DisplayWidget, publishDisplay } = await import('/features/hands/display.tsx');
        const { createElement } = await import('react');
        const { createRoot } = await import('react-dom/client');
        const { flushSync } = await import('react-dom');
        const { installTooltips } = await import('/design-system/design-system.js');
        const root = createRoot(document.querySelector('#viewport'));
        flushSync(() => root.render(createElement(DisplayWidget)));
        installTooltips(document);
        window.meshDisplay = (text, tone, collapsed = false) => publishDisplay({ collapsed, value: ['skeleton'], toggle() {},
          setCollapsed: state => meshDisplay(text, tone, state), groups: [
          { heading: 'Skeleton', choices: [{ key: 'skeleton', label: 'Skeleton', fullName: 'Skeleton', ready: true, badge: null }] },
          { heading: 'Hand mesh', choices: [{ key: 'mesh', label: 'MANO', fullName: 'MANO', ready: text !== 'Prerequisite', badge: text ? { text, tone } : null }] },
        ] });
        meshDisplay('Prerequisite', 'busy');
      })()`);
      const proof = async (state: string) => {
        if (!process.env.XRB_HANDS_DISPLAY_PROOF || !process.env.XRB_TEST_ROOT) return;
        const clip = await evaluate(`(()=>{const b=document.querySelector('#hands-display').getBoundingClientRect();return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16,scale:1}})()`);
        const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_HANDS_DISPLAY_PROOF}-${state}.png`), Buffer.from(data, 'base64'));
      };
      const dots = `document.querySelectorAll('#hands-display .run-dot')`;
      assert.deepEqual(await evaluate(`[${dots}.length, ...[...document.querySelectorAll('#hands-display .hands-display-state')].map(e=>[e.textContent,getComputedStyle(e).visibility])]`), [0, ['', 'hidden'], ['Prerequisite', 'visible']]);
      await proof('expanded');
      await evaluate(`document.querySelector('#hands-display-toggle').click()`);
      await proof('collapsed');
      const view = await evaluate(`(()=>{
        const rows=[...document.querySelectorAll('#hands-display .hands-display-check')];
        const names=rows.map(row=>row.querySelector('.hands-display-name').getBoundingClientRect());
        const dot=${dots}[0]; if (!dot) return null;
        const r=dot.getBoundingClientRect(), css=getComputedStyle(dot), row=getComputedStyle(rows[1]);
        return {size:[r.width,r.height],gap:r.left-names[1].right,aligned:names[0].left===names[1].left,
          warning:dot.matches('.run-dot.plugin-issue.warn'), text:dot.getAttribute('aria-label'), tooltip:dot.dataset.tooltip,
          style:[css.backgroundColor,css.boxShadow,css.animationName], rowGap:row.columnGap, count:${dots}.length,
          x:r.x+r.width/2,y:r.y+r.height/2};
      })()`);
      assert.ok(view, 'collapsed warning has a dot');
      assert.deepEqual({ ...view, style: undefined, x: undefined, y: undefined }, {
        size: [9, 9], gap: 6, aligned: true, warning: true, text: 'Prerequisite', tooltip: 'Prerequisite', rowGap: '6px', count: 1, style: undefined, x: undefined, y: undefined,
      });
      assert.notEqual(view.style[0], 'rgba(0, 0, 0, 0)');
      assert.notEqual(view.style[1], 'none');
      assert.equal(view.style[2], 'none');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: view.x, y: view.y });
      for (let i = 0; i < 30 && await evaluate(`document.querySelector('.ds-tooltip')?.textContent`) !== 'Prerequisite'; i++) await sleep(20);
      assert.equal(await evaluate(`document.querySelector('.ds-tooltip')?.textContent`), 'Prerequisite');
      const { nodes } = await send('Accessibility.getFullAXTree');
      assert.ok(nodes.some((node: { role?: { value: string }; name?: { value: string } }) => node.role?.value === 'image' && node.name?.value === 'Prerequisite'));
      await evaluate(`meshDisplay('Preparing 20%', 'busy', true)`);
      assert.equal(await evaluate(`${dots}[0]?.getAttribute('aria-label')`), 'Preparing 20%');
      for (const [text, tone] of [['Ready', 'neutral'], ['Running', 'ok'], ['Failed', 'err'], ['', '']]) {
        await evaluate(`meshDisplay(${JSON.stringify(text)}, ${JSON.stringify(tone)}, true)`);
        assert.equal(await evaluate(`${dots}.length`), 0, text);
      }
    });
  } finally {
    await new Promise<void>(resolve => panel.close(() => resolve()));
  }
});

test('adjustment groups are direct standard sections, retain controls without hint text', async () => {
  const form = await renderHands('adjustments.tsx', 'AdjustmentsForm', { prefix: 'hands', setup: true });
  assert.equal((form.match(/<section role="tabpanel"[^>]*class="ds-stack ds-sidebar-section"/g) ?? []).length, 2);
  assert.doesNotMatch(form, /class="card|Drawing only|X right/);
  assert.doesNotMatch(form, /Changes where the hand touches/);
  assert.match(form, /role="tabpanel" id="hands-panel-appearance" aria-labelledby="hands-tab-appearance" hidden=""/);
  const tabs = await renderHands('adjustments.tsx', 'AdjustmentTabs', { prefix: 'hands', setup: true });
  assert.deepEqual([...tabs.matchAll(/data-tab="([a-z]+)"/g)].map(match => match[1]), ['setup', 'geometry', 'appearance'], 'Transform and Display share the presets menu instead of per-tab gears');
  const component = await fs.readFile(path.join(ui, 'features/hands/hands-adjustments.js'), 'utf8');
  assert.match(component, /tabsHost\?\.remove\(\)/);
  assert.doesNotMatch(component, /class="small" data-reset=/);
});

test('stale diagnostic tool declarations cannot register or return to navigation', () => {
  for (const route of ['/hands-diagnostics/', '/hand-tracking/', '/hands-diagnostics/nested/']) {
    const tool = { id: 'old-tool', label: 'Retired', route, module: 'old.mjs' };
    assert.deepEqual(validateToolLinks({ tools: [tool] }), []);
    assert.equal(navigationItems('http://127.0.0.1:5180', [tool]).some(item => item.id === 'old-tool'), false);
    assert.deepEqual(validateToolLinks({ tools: [{ id: 'old-tool', label: 'Retired', url: `http://127.0.0.1:5220${route}` }] }), []);
  }
});

test('adjustment save failures show as a toast with Retry instead of an inline block', async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const [js, view] = await Promise.all(['features/hands/hands-adjustments.js', 'features/hands/adjustments.tsx'].map(file => fs.readFile(path.join(ui, file), 'utf8')));
  assert.match(js, /toast\(\{ id: TOAST_ID, title: 'Hand adjustments', message: text, tone: 'err', timeoutMs: 0,/);
  assert.match(js, /label: 'Retry', onClick: \(\) => retryNow\(\) \}/);
  assert.match(js, /function retryNow\(\) \{\s*if \(busy\) return;/, 'Retry does nothing while a save is in flight');
  assert.match(js, /if \(!text\) \{ closeToast\(TOAST_ID\); return; \}/);
  assert.match(view, /<Recovery[^>]*discardOnly hidden=\{!recovery\.discard\}/, 'only a conflict offers inline Use saved; ordinary save failures use the toast');
});

test('a post-processing layer at work shows after its name in Display, and Display hides a running mesh', async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const [html, js, post, visual] = await Promise.all([fs.readFile(path.join(ui, 'pages/hands.html'), 'utf8'), fs.readFile(path.join(ui, 'pages/hands.ts'), 'utf8'), fs.readFile(path.join(ui, 'features/hands/hands-postprocessing.js'), 'utf8'), fs.readFile(path.resolve(import.meta.dirname, '../../runtime/src/hand-visual.ts'), 'utf8')]);
  assert.doesNotMatch(await handsMarkup(), /hands-view-activity/, 'no separate viewport label');
  // Every Display row keeps a badge slot: the mesh row shows the layer's state, the skeleton row the tracking state.
  assert.match(js, /const tracking = snapshot\?\.runtime \? \(snapshot\.handState === 'running' \? \{ text: 'Running', tone: 'ok' \} : null\) : displayTracking;/, 'managed Hands uses native provider status; standalone Hands keeps its acquisition status');
  assert.match(js, /choice\('raw', skeletonName\(\), true, tracking\), \.\.\.\(displayFirst \? \[choice\('layer', displayFirst\.label, true, null\)\] : \[\]\), choice\('skeleton', displayCorrection\.label, true, null\)\] : \[choice\('skeleton', skeletonName\(\), true, tracking\)\]/, 'tracking stays on the provider row, each skeleton layer row is drawing-only, the mesh keeps its own state');
  assert.match(js, /choice\('mesh', handMeshDisplayName\(displayLayer\.label\), displayLayer\.ready, displayActivity, handMeshDisplayName\(displayLayer\.label\)\)/);
  assert.match(await fs.readFile(path.join(ui, 'features/hands/display.tsx'), 'utf8'), /<span className="hands-display-slot">\s*<span className="hands-display-state" data-tone=\{choice\.badge\?\.tone \?\? ''\} data-empty=\{choice\.badge \? undefined : ''\}>/, 'every row holds its badge slot');
  assert.match(post, /const shown = !cardHidden && p && label;\s*onActivity\(shown \? \{ text: label, tone \} : null\);/, 'any layer state, not only work or failure, reaches Display');
  assert.match(post, /: \['Ready', 'neutral'\];/, 'a ready layer is grey, not green');
  assert.match(js, /onActivity: \(activity: any\) =>/);
  const css = await fs.readFile(path.join(ui, 'features/hands/hands.css'), 'utf8');
  assert.match(css, /\.hands-display-choices > \.hands-display-check \{[^}]*background: color-mix\(in srgb, var\(--ds-text-primary\) 5%, transparent\); \}/, 'Display rows are banded across the card');
  assert.match(css, /\.hands-display-state\[data-tone="neutral"\] \{ background: var\(--ds-surface-subtle\); color: var\(--ds-text-secondary\); \}/);
  assert.match(js, /onTracking: \(tracking: any\) =>[^\n]*displayTracking = tracking; renderDisplayChoices\(\);/, 'tracking state from the live controls reaches Display');
  assert.match(visual, /this\.meshVisual\.update\(surfaces, panel, this\.style\);[\s\S]{0,120}?if \(!this\.displayMesh\) this\.meshVisual\.visible = false;/);
});

test('the Display box groups the skeleton provider and the short mesh layer name', async () => {
  const js = await fs.readFile(path.resolve(import.meta.dirname, '../ui/pages/hands.ts'), 'utf8'), layersJs = await fs.readFile(path.resolve(import.meta.dirname, '../ui/features/hands/hands-layers.js'), 'utf8');
  assert.match(js, /const skeletons = displayCorrection \? \[choice\('raw', skeletonName\(\), true, tracking\), \.\.\.\(displayFirst \? \[choice\('layer', displayFirst\.label, true, null\)\] : \[\]\), choice\('skeleton', displayCorrection\.label, true, null\)/, 'with skeleton layers on, the provider row is the uncorrected skeleton and each enabled layer adds its own row under its name, the last one last');
  assert.match(js, /const groups = \[\{ heading: 'Skeleton', choices: skeletons \},\s*\.\.\.\(displayLayer \? \[\{ heading: 'Hand mesh',/, 'provider and mesh groups are preserved');
  assert.match(layersJs, /name: handMeshDisplayName/, 'the layer picker shares the same presentation');
  assert.deepEqual(['SOMA hand mesh', 'MANO HAND Mesh', 'SOMA', 'Surface', 'Hand mesh', 'Hand mesh demo'].map(handMeshDisplayName), ['SOMA', 'MANO', 'SOMA', 'Surface', 'Hand mesh', 'Hand mesh demo']);
});

test('one Add layer picker lists Skeleton, then a line and Hand mesh, and hands each pick to its section', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../ui/pages/hands.html', import.meta.url), 'utf8'), js = await readFile(new URL('../ui/pages/hands.ts', import.meta.url), 'utf8');
  const css = await readFile(new URL('../ui/features/hands/hands.css', import.meta.url), 'utf8'), system = designSystemSource();
  // The tab's wiring is the shared module that the Apps dialog mounts too.
  const layers = await readFile(new URL('../ui/features/hands/hands-layers.js', import.meta.url), 'utf8');
  assert.match(js, /mountHandLayers\(\$\('hands-post-panel'\), \{ onNeedsSetup: \(needs: any\) => updateHandsPage\(\{ dots: \{ \.\.\.currentHandsPage\(\)\.dots, post: needs \? \{ dot: 'warning', label: 'Needs setup' \} : undefined \} \}\), correction: \{/, 'the page mounts the shared Layers tab, its tab dot following the Prerequisite chip');
  const frame = await renderHands('layers.tsx', 'LayersFrame');
  assert.match(frame, /<div class="dropdown" id="hands-layer-picker"[^>]*data-placeholder="Add layer"[^>]*data-groups="\{\}" data-checked=""[^>]*>/, 'the button always reads Add layer');
  assert.match(frame, /<div class="empty-note hands-layers-empty" id="hands-layers-empty" hidden="">No layers yet\.<\/div>/, 'an empty state shows until a layer is added');
  assert.match(layers, /empty: !!options\.length && !shownCards/, 'the empty state hides once a layer is added');
  const viewSource = await readFile(new URL('../ui/features/hands/hands-view.js', import.meta.url), 'utf8'), cardSource = await readFile(new URL('../ui/features/hands/hands-postprocessing.js', import.meta.url), 'utf8');
  assert.doesNotMatch(viewSource, /opacity: \.08/, 'the provider skeleton is no longer faded under a corrective layer');
  assert.match(viewSource, /rawVisual\.applyAppearance\(\{ \.\.\.appearance, showPinchGrabIndicator: false \}\)/, 'the provider skeleton keeps every preset setting');
  assert.match(viewSource, /\{ \.\.\.appearance, jointColorLinear: color, boneColorLinear: color \}/, 'the corrected skeleton changes only its colour');
  // Intent (owner's ask): each skeleton layer has its own default colour, none of them the earlier shared yellow.
  const { LAYER_COLORS } = await import('../ui/features/hands/hands-layer-slots.js');
  const defaults = Object.values(LAYER_COLORS);
  assert.deepEqual(Object.keys(LAYER_COLORS).sort(), ['constraints', 'smoothing'], 'both skeleton layer places have a default colour');
  assert.equal(new Set(defaults).size, defaults.length, 'no two layers share a default colour');
  assert.ok(!defaults.includes('#facc15'), 'no layer defaults to yellow');
  // Intent (owner's ask): the colour swatch sits in the card header just before the on/off switch, with no Color title.
  const card = await renderHands('postprocessing.tsx', 'PostprocessingForm', { correction: true });
  assert.match(card, /<button type="button" aria-haspopup="dialog" id="hands-correction-color" data-corrective-swatch="" class="ds-swatch"[^>]*><\/button><label class="ds-switch hands-mesh-layer-switch">/, 'the swatch comes right before the layer switch');
  assert.doesNotMatch(card, />Color</, 'the card has no Color title');
  assert.match(js, /view\?\.setLayerColors\?\.\(\{ last: layerColors\[layerOrder\.last\], first: layerColors\[layerOrder\.first\] \}\)/, 'each layer\'s chosen colour reaches the view');
  assert.match(await handsMarkup(), /data-tab="post"[^>]*data-tab-label="Layers"/, 'the tab is named Layers');
  assert.match(layers, /section\(smoothingRoot, smoothing, \{ id: 'smoothing', group: 'Skeleton'[\s\S]*section\(constraintsRoot, constraints, \{ id: 'constraints', group: 'Skeleton'[\s\S]*section\(meshRoot, mesh, \{ id: 'mesh', group: 'Hand mesh'/, 'skeleton layers come first, then hand meshes');
  assert.match(layers, /section\.editor\.listing\(\)\.keys\.includes\(key\)\)\?\.editor\.choose\(key\)/, 'a pick goes to its section');
  assert.doesNotMatch(css, /data-mesh-layers|data-correction-layers/, 'the sections have no pickers of their own to hide');
  assert.match(system, /\|\|owner\.dataset\.placeholder\|\|/, 'dropdowns show a placeholder while nothing is chosen');
});
