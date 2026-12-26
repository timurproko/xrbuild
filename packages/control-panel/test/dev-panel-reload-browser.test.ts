import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer, type PanelServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { PANEL_DIR, REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const browser = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };

/** A development panel that serves and watches a copy of the panel's ui folder, so a test can save its files. */
async function developmentPanel(t: { after(fn: () => Promise<void>): void }, name: string, developerMode = true, realCore = false): Promise<{ panel: PanelServer; ui: string }> {
  const root = await temporaryDirectory(t, { prefix: name }), ui = path.join(root, 'ui');
  await fs.cp(path.join(PANEL_DIR, 'ui'), ui, { recursive: true });
  const port = await freePort(), panel = createServer({ repo: realCore ? REPO : path.join(root, 'core'), workspace: path.join(root, 'workspace'), port, developerMode, uiDir: ui });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  return { panel, ui };
}

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
const until = async (evaluate: Browser['evaluate'], expression: string, tries = 150) => {
  for (let i = 0; i < tries; i++) { if (await evaluate(expression)) return; await sleep(30); }
  assert.fail(expression);
};
/** A partly filled field the person typed into. */
async function typeInto({ evaluate, send }: Browser, text: string) {
  await evaluate(`(()=>{const field=document.createElement('input');field.id='fixture-field';field.value='';document.body.prepend(field);field.focus();})()`);
  await send('Input.insertText', { text });
}

test('a saved stylesheet applies in the development panel without a page reload and the form keeps its input', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css');
  await withBrowser(async b => {
    const { evaluate, navigate } = b;
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    await typeInto(b, 'half typed');
    const css = await fs.readFile(path.join(ui, 'design-system/design-system.css'), 'utf8');
    await fs.writeFile(path.join(ui, 'design-system/design-system.css'), `${css}\nbody{outline:7px solid rgb(1, 2, 3)}\n`);
    await until(evaluate, `getComputedStyle(document.body).outlineColor==='rgb(1, 2, 3)'`);
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
    assert.equal(await evaluate('!!document.xrbPanelAssetsChanged'), false, 'a successful stylesheet swap needs no Restart');
    assert.equal(await evaluate(`document.querySelector('#fixture-field').value`), 'half typed', 'the form keeps its input');
    assert.equal(await evaluate(`document.activeElement?.id`), 'fixture-field', 'focus stays in the field');
    await until(evaluate, `document.querySelectorAll('link[rel="stylesheet"]').length===[...document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>!link.dataset.dsReplacing).length`);
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>new URL(link.href).pathname==='/design-system/design-system.css').length`), 1, 'the old stylesheet was removed');
  });
});

test('a replacement stylesheet that cannot load leaves the page with the stylesheet it had', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css-error');
  await fs.writeFile(path.join(ui, 'fixture-reload.css'), 'body{outline:5px solid rgb(4, 5, 6)}');
  await withBrowser(async b => {
    const { evaluate, navigate } = b;
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload`);
    await evaluate(`(()=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/fixture-reload.css';document.head.append(link);window.__original=link;window.__samePage=true;})()`);
    await until(evaluate, `getComputedStyle(document.body).outlineColor==='rgb(4, 5, 6)'`);
    // Deleting the file is a change the watcher reports; the replacement then fails to load.
    await evaluate(`window.__swaps=0;new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.dataset?.dsReplacing)__swaps++;}).observe(document.head,{childList:true})`);
    await fs.rm(path.join(ui, 'fixture-reload.css'));
    await until(evaluate, `__swaps>0 && ![...document.querySelectorAll('link')].some(link=>link.dataset.dsReplacing)`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="restart"]').hidden`), false, 'a failed swap offers the existing Restart');
    assert.equal(await evaluate(`window.__original.isConnected`), true, 'the old stylesheet stays');
    assert.equal(await evaluate(`getComputedStyle(document.body).outlineColor`), 'rgb(4, 5, 6)', 'its styles still apply');
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
  });
});

test('a stylesheet saved through an editor temporary file swaps in place and does not refresh the page', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css-temp');
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    // JetBrains safe write, with a vim backup in the same burst: a temporary copy renamed over the stylesheet.
    const file = path.join(ui, 'design-system/design-system.css'), css = await fs.readFile(file, 'utf8');
    await fs.writeFile(`${file}___jb_tmp___`, `${css}\nbody{outline:7px solid rgb(11, 12, 13)}\n`);
    await fs.rename(file, `${file}___jb_old___`);
    await fs.rename(`${file}___jb_tmp___`, file);
    await fs.rm(`${file}___jb_old___`);
    await fs.writeFile(`${file}~`, css);
    await until(evaluate, `getComputedStyle(document.body).outlineColor==='rgb(11, 12, 13)'`);
    await sleep(500);
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
  });
});

test('a saved Markdown or type declaration file neither swaps, notifies nor refreshes', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-unloaded');
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    const links = await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`);
    await fs.appendFile(path.join(ui, 'design-system/DESIGN-SYSTEM.md'), '\nsaved\n');
    await fs.appendFile(path.join(ui, 'design-system/design-system.d.ts'), '\n// saved\n');
    await sleep(800);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload');
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`), links, 'no stylesheet swap');
  });
});

test('a saved script swaps the idle page without restarting the server and keeps typed text', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-page');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(new URL('/design?page=input', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('#example-text') && !!document.xrbConsole?.events`);
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    const before = await (await fetch(new URL('/api/ping', panel.url))).json() as { instanceId: string };
    await evaluate(`window.__samePage=true;const bar=document.xrbStatusBar, sync=bar.syncBlocked;bar.syncBlocked=(...args)=>{sync(...args);const label=document.querySelector('[data-status-reloading]');if(label && !label.hidden)sessionStorage.setItem('test-reload-label',label.textContent)};document.querySelector('#example-text').focus();document.querySelector('#example-text').select()`);
    await send('Input.insertText', { text: 'unsaved text' });
    await fs.appendFile(path.join(ui, 'gallery/gallery.tsx'), `
globalThis.__panelAssetVersion='new';
`);
    await until(evaluate, `window.__samePage !== true && window.__panelAssetVersion === 'new' && !!document.xrbStatusBar`, 350);
    await until(evaluate, `document.querySelector('#example-text')?.value === 'unsaved text'`, 350);
    const after = await (await fetch(new URL('/api/ping', panel.url))).json() as { instanceId: string };
    assert.equal(after.instanceId, before.instanceId, 'the panel process did not restart');
    assert.equal(await evaluate(`document.querySelector('#example-text').value`), 'unsaved text');
    assert.equal(await evaluate(`sessionStorage.getItem('test-reload-label')`), 'Reloading', 'the existing label was shown during the swap');
    await until(evaluate, `document.querySelector('[data-status-reloading]').hidden`);
    assert.equal(await evaluate(`document.querySelector('.ds-status-bar [data-status-item="restart"]')`), null, 'the reloaded page has no inline Restart badge');
    t.diagnostic('A saved script reloaded the page behind Reloading on the same panel process; no Restart badge followed.');
    assert.equal(panel.panel.jobs.list().length, 0, 'a page swap starts no job');
  });
});

test('a script change waits for an open dialog before swapping the page', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-dialog');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.xrbConsole?.events`);
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    await evaluate(`window.__samePage=true;const dialog=document.createElement('dialog');dialog.id='fixture-dialog';document.body.append(dialog);dialog.showModal()`);
    await fs.appendFile(path.join(ui, 'gallery/gallery.tsx'), `
globalThis.__panelAssetVersion='dialog-new';
`);
    await sleep(900);
    assert.equal(await evaluate(`window.__samePage === true && document.querySelector('#fixture-dialog').open`), true, 'the dialog is not interrupted');
    await evaluate(`document.querySelector('#fixture-dialog').close()`);
    await until(evaluate, `window.__samePage !== true && window.__panelAssetVersion === 'dialog-new'`, 350);
  });
});

const stylesheetLinks = `[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`;

// XR2-747: an Update's pull renames classes in the stylesheets and the scripts at once. Swapped alone while Update's progress
// dialog held the scripts back, the new stylesheet left the old markup without its layout until the dialog closed.
test('a stylesheet saved with a script waits with it for an open dialog, so the page keeps its styles', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css-js');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.xrbConsole?.events && !!document.querySelector('link[href="/design-system/design-system.css"]')?.sheet`);
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    const before = await evaluate(stylesheetLinks);
    await evaluate(`window.__samePage=true;const dialog=document.createElement('dialog');dialog.id='fixture-dialog';document.body.append(dialog);dialog.showModal()`);
    await fs.appendFile(path.join(ui, 'gallery/gallery.tsx'), `
globalThis.__panelAssetVersion='styles-new';
`);
    await fs.appendFile(path.join(ui, 'design-system/design-system.css'), '\nbody{outline:7px solid rgb(21, 22, 23)}\n');
    await sleep(900);
    assert.equal(await evaluate(`window.__samePage === true && document.querySelector('#fixture-dialog').open`), true, 'the dialog is not interrupted');
    assert.equal(await evaluate(stylesheetLinks), before, 'no stylesheet was swapped under the old page');
    assert.notEqual(await evaluate(`getComputedStyle(document.body).outlineColor`), 'rgb(21, 22, 23)', 'the old page keeps the styles it was drawn with');
    // The pull's next step brings a stylesheet alone while the page still waits.
    await fs.appendFile(path.join(ui, 'design-system/design-system.css'), '\nbody{outline:7px solid rgb(24, 25, 26)}\n');
    await sleep(900);
    assert.equal(await evaluate(`window.__samePage === true && document.querySelector('#fixture-dialog').open`), true, 'the dialog is still not interrupted');
    assert.equal(await evaluate(stylesheetLinks), before, 'a stylesheet saved alone while the page waits is not swapped either');
    await evaluate(`document.querySelector('#fixture-dialog').close()`);
    await until(evaluate, `window.__samePage !== true && window.__panelAssetVersion === 'styles-new' && !!document.body && getComputedStyle(document.body).outlineColor === 'rgb(24, 25, 26)'`, 350);
  });
});

// XR2-747: an Update replaces the panel's files over several steps, and a step can bring a stylesheet alone.
test('a stylesheet saved while an Update runs waits for the Update to end', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css-update');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.xrbConsole?.events && !!document.querySelector('link[href="/design-system/design-system.css"]')?.sheet`);
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    let finish!: () => void;
    const pulled = new Promise<void>(resolve => { finish = resolve; });
    (panel.panel as unknown as { startJob(kind: string, id: null, title: string, run: () => Promise<void>): unknown })
      .startJob('update', null, 'update', () => pulled);
    await until(evaluate, `[...document.xrbConsole.jobs.values()].some(job => job.kind === 'update' && job.state === 'running')`);
    const before = await evaluate(stylesheetLinks);
    await evaluate('window.__samePage = true');
    await fs.appendFile(path.join(ui, 'design-system/design-system.css'), '\nbody{outline:7px solid rgb(31, 32, 33)}\n');
    await sleep(900);
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page is not swapped while Update runs');
    assert.equal(await evaluate(stylesheetLinks), before, 'no stylesheet was swapped while Update runs');
    finish();
    await until(evaluate, `window.__samePage !== true && !!document.body && getComputedStyle(document.body).outlineColor === 'rgb(31, 32, 33)'`, 350);
  });
});

test('a changed server source offers manual Restart only under More', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-server');
  panel.panel.freshnessMaxAgeMs = 0;
  const source = path.join(path.dirname(ui), 'core', 'packages', 'control-panel', 'src', 'server.ts');
  await fs.mkdir(path.dirname(source), { recursive: true });
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await fs.writeFile(source, 'export {};\n');
    const later = new Date(Date.now() + 2000);
    await fs.utimes(source, later, later);
    await evaluate(`document.xrbStatusBar.refresh()`);
    const action = `document.querySelector('.ds-status-more-menu [data-status-item="restart"]')`;
    await until(evaluate, `${action} && !${action}.hidden && ${action}.dataset.tooltip === 'Panel code changed'`);
    assert.equal(await evaluate(`document.querySelector('.ds-status-bar [data-status-item="restart"]')`), null);
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    assert.equal(await evaluate(`${action}.checkVisibility()`), true);
  });
});

test('a stylesheet not loaded by the current page needs Restart instead of being silently dropped', browser, async t => {
  const { panel } = await developmentPanel(t, 'dev-reload-unmatched-css');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.xrbConsole?.events`);
    // The event is sent to open streams only; a page whose stream is still connecting would miss it.
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    panel.hub.send('assets-changed', { paths: ['features/hands/hands.css'] });
    await until(evaluate, `document.xrbPanelAssetsChanged === true`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="restart"]').hidden`), false);
    assert.equal(await evaluate(`!!document.querySelector('.ds-toast')`), false);
  });
});

test('an ordinary launch neither swaps nor notifies when a panel asset changes', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-ordinary', false);
  const requests: string[] = [];
  panel.server.on('request', req => { if (req.url?.startsWith('/api/panel-assets')) requests.push(req.url); });
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(panel.url, `document.readyState === 'complete'`);
    await sleep(300);
    await evaluate('window.__samePage = true');
    const links = await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`);
    await fs.appendFile(path.join(ui, 'pages/style.css'), '\nbody{outline:3px solid rgb(7, 8, 9)}\n');
    await fs.appendFile(path.join(ui, 'pages/app.js'), '\n// saved\n');
    await sleep(800);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload');
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`), links, 'no stylesheet swap');
    assert.deepEqual(requests, [], 'the client makes no request');
    assert.equal(await evaluate('!!document.xrbPanelAssetsChanged'), false, 'no file-change restart flag in ordinary mode');
  });
});

test('the development reload opens no event stream of its own on any panel page', { ...browser, timeout: 180000 }, async t => {
  const pages = ['/', '/debug/', '/calibration/', '/hands/', '/design'];
  // The real core serves the SDK and three.js, so every page, Hands included, runs its own scripts and streams.
  const ordinary = await developmentPanel(t, 'dev-reload-streams-off', false, true), development = await developmentPanel(t, 'dev-reload-streams-on', true, true);
  const probes: string[] = [];
  for (const { panel } of [ordinary, development]) panel.server.on('request', req => { if (req.url?.startsWith('/api/panel-assets')) probes.push(req.url); });
  /** The panel's open event streams once the page has started everything it starts (whenPageReady falls back after 3 s). */
  const settled = async (panel: PanelServer) => {
    await sleep(3500);
    let last = -1, same = 0;
    for (let i = 0; i < 100 && same < 5; i++) { const size = panel.hub.size; same = size === last ? same + 1 : 0; last = size; await sleep(100); }
    return last;
  };
  await withBrowser(async ({ evaluate, navigate }) => {
    for (const page of pages) {
      await navigate(new URL(page, ordinary.panel.url).href, `document.readyState === 'complete'`, { loading: true });
      const plain = await settled(ordinary.panel);
      await navigate('about:blank', 'true', { loading: true });
      await navigate(new URL(page, development.panel.url).href, `document.readyState === 'complete'`, { loading: true });
      const developer = await settled(development.panel);
      assert.ok(plain >= 1, `${page}: the page listens to the panel`);
      if (page === '/hands/') assert.equal(await evaluate(`document.xrbConsole?.events instanceof EventSource`), true, 'Hands hands its stream to the console');
      assert.equal(developer, plain, `${page}: as many event streams in developer mode as in an ordinary launch`);
      assert.deepEqual(probes, [], `${page}: the reload client makes no request before a change`);
      // The reload listens on the page's existing stream: a stylesheet change still reaches this page.
      await until(evaluate, '!!globalThis.xrbPanelReload');
      await evaluate(`window.__swapped=false;new MutationObserver(()=>{if([...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href.includes('xrb-reload=')))__swapped=true;}).observe(document.head,{childList:true})`);
      development.panel.hub.send('assets-changed', { paths: ['design-system/design-system.css'] });
      await until(evaluate, '__swapped === true');
      await navigate('about:blank', 'true', { loading: true });
    }
  });
});

// XR2-680: a developer panel reloaded every open page on any reported save, so a program touching ui files reloaded it every few seconds.
test('a touched file with unchanged contents sends no reload and a real edit still does, naming its file in the log', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-touch');
  const logged = t.mock.method(console, 'log');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.xrbConsole?.events`);
    await until(evaluate, `document.xrbConsole.events.readyState === 1`);
    await evaluate(`window.__samePage=true`);
    const file = path.join(ui, 'gallery/gallery.tsx'), text = await fs.readFile(file, 'utf8');
    // Same bytes, new modification time: what a sync tool or a formatter leaves behind.
    await fs.writeFile(file, text);
    const later = new Date(Date.now() + 5000);
    await fs.utimes(file, later, later);
    await sleep(900);
    assert.equal(await evaluate('window.__samePage === true'), true, 'a touch did not reload the page');
    await fs.appendFile(file, `\nglobalThis.__panelAssetVersion='edited';\n`);
    await until(evaluate, `window.__samePage !== true && window.__panelAssetVersion === 'edited'`, 350);
  });
  const reloads = logged.mock.calls.map(call => String(call.arguments[0])).filter(line => line.includes('[panel] development reload:'));
  assert.equal(reloads.length, 1, 'only the real edit is logged');
  assert.match(reloads[0], /development reload: gallery\/gallery\.tsx$/);
});
