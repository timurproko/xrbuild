import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer, type PanelServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { PANEL_DIR, REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const browser = { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 };

/** A development panel that serves and watches a copy of the panel's ui folder, so a test can save its files. */
async function developmentPanel(t: { after(fn: () => Promise<void>): void }, name: string, developerMode = true, realCore = false): Promise<{ panel: PanelServer; ui: string }> {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const root = await fs.mkdtemp(path.join(REPO, `.artifacts/${name}-`)), ui = path.join(root, 'ui');
  await fs.cp(path.join(PANEL_DIR, 'ui'), ui, { recursive: true });
  const port = await freePort(), panel = createServer({ repo: realCore ? REPO : path.join(root, 'core'), workspace: path.join(root, 'workspace'), port, developerMode, uiDir: ui });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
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
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    await typeInto(b, 'half typed');
    const css = await fs.readFile(path.join(ui, 'design-system.css'), 'utf8');
    await fs.writeFile(path.join(ui, 'design-system.css'), `${css}\nbody{outline:7px solid rgb(1, 2, 3)}\n`);
    await until(evaluate, `getComputedStyle(document.body).outlineColor==='rgb(1, 2, 3)'`);
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
    assert.equal(await evaluate(`document.querySelector('#fixture-field').value`), 'half typed', 'the form keeps its input');
    assert.equal(await evaluate(`document.activeElement?.id`), 'fixture-field', 'focus stays in the field');
    await until(evaluate, `document.querySelectorAll('link[rel="stylesheet"]').length===[...document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>!link.dataset.xrbReplacing).length`);
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>new URL(link.href).pathname==='/design-system.css').length`), 1, 'the old stylesheet was removed');
    assert.equal(await evaluate(`!!document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"]')`), false, 'a stylesheet change shows no refresh notice');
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
    await evaluate(`window.__swaps=0;new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.dataset?.xrbReplacing)__swaps++;}).observe(document.head,{childList:true})`);
    await fs.rm(path.join(ui, 'fixture-reload.css'));
    await until(evaluate, `__swaps>0 && ![...document.querySelectorAll('link')].some(link=>link.dataset.xrbReplacing)`);
    assert.equal(await evaluate(`window.__original.isConnected`), true, 'the old stylesheet stays');
    assert.equal(await evaluate(`getComputedStyle(document.body).outlineColor`), 'rgb(4, 5, 6)', 'its styles still apply');
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
  });
});

test('a stylesheet saved through an editor temporary file swaps in place and does not refresh the page', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-css-temp');
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    // JetBrains safe write, with a vim backup in the same burst: a temporary copy renamed over the stylesheet.
    const file = path.join(ui, 'design-system.css'), css = await fs.readFile(file, 'utf8');
    await fs.writeFile(`${file}___jb_tmp___`, `${css}\nbody{outline:7px solid rgb(11, 12, 13)}\n`);
    await fs.rename(file, `${file}___jb_old___`);
    await fs.rename(`${file}___jb_tmp___`, file);
    await fs.rm(`${file}___jb_old___`);
    await fs.writeFile(`${file}~`, css);
    await until(evaluate, `getComputedStyle(document.body).outlineColor==='rgb(11, 12, 13)'`);
    await sleep(500);
    assert.equal(await evaluate('window.__samePage === true'), true, 'the page was not reloaded');
    assert.equal(await evaluate(`!!document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"]')`), false, 'no refresh notice');
  });
});

test('a saved Markdown or type declaration file neither swaps, notifies nor refreshes', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-unloaded');
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system.css"]')?.sheet`);
    await evaluate('window.__samePage = true');
    const links = await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`);
    await fs.appendFile(path.join(ui, 'DESIGN-SYSTEM.md'), '\nsaved\n');
    await fs.appendFile(path.join(ui, 'design-system.d.ts'), '\n// saved\n');
    await sleep(800);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload');
    assert.equal(await evaluate(`!!document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"]')`), false, 'no notice');
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`), links, 'no stylesheet swap');
  });
});

const NOTICE = `!!document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"]')`;
const DESIGN_READY = `!!globalThis.xrbPanelReload && !!document.querySelector('link[href="/design-system.css"]')?.sheet`;
/** Saves a panel script on disk (the watcher reports it) and returns once the page has shown the notice or reloaded. */
async function saveScript(ui: string, evaluate: Browser['evaluate']) {
  const file = path.join(ui, 'design-system', 'gallery.js');
  await fs.appendFile(file, '\n// saved\n');
  await until(evaluate, `window.__samePage !== true || ${NOTICE}`);
}

test('a script saved while the development panel is idle refreshes the page by itself', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-idle');
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, DESIGN_READY);
    await evaluate('window.__samePage = true');
    await saveScript(ui, evaluate);
    await until(evaluate, `window.__samePage !== true && document.readyState === 'complete'`);
    assert.equal(panel.panel.jobs.list().length, 0, 'a save starts no job');
  });
});

test('a script saved while a job runs shows the refresh notice and reloads only on Refresh', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-job');
  const active = panel.panel.jobs.active.bind(panel.panel.jobs);
  panel.panel.jobs.active = () => [{ id: 1, state: 'running' } as ReturnType<typeof active>[number]];
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(new URL('/design', panel.url).href, DESIGN_READY);
    await evaluate('window.__samePage = true');
    await saveScript(ui, evaluate);
    await sleep(500);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload under a running job');
    assert.equal(await evaluate(`document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"] strong').textContent`), 'Panel files changed');
    // A repeated save updates the same notice.
    await fs.appendFile(path.join(ui, 'design-system', 'components.js'), '\n// saved\n');
    await until(evaluate, `document.querySelector('.xrb-toast[data-toast-id="xrb-panel-reload"]')?.textContent.includes('components.js')`);
    assert.equal(await evaluate(`document.querySelectorAll('.xrb-toast[data-toast-id="xrb-panel-reload"]').length`), 1);
    assert.equal(await evaluate('window.__samePage === true'), true);
    await evaluate(`[...document.querySelectorAll('.xrb-toast[data-toast-id="xrb-panel-reload"] button')].find(button=>button.textContent==='Refresh').click()`);
    await until(evaluate, `window.__samePage !== true && document.readyState === 'complete'`);
  });
  panel.panel.jobs.active = active;
});

test('a script saved with unsaved input or an open dialog only shows the refresh notice', browser, async t => {
  const { panel, ui } = await developmentPanel(t, 'dev-reload-busy');
  await withBrowser(async b => {
    const { evaluate, navigate } = b;
    await navigate(new URL('/design', panel.url).href, DESIGN_READY);
    await evaluate('window.__samePage = true');
    await typeInto(b, 'unsaved');
    await saveScript(ui, evaluate);
    await sleep(500);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload with unsaved input');
    assert.equal(await evaluate(NOTICE), true);
    assert.equal(await evaluate(`document.querySelector('#fixture-field').value`), 'unsaved');

    await navigate(new URL('/design', panel.url).href, DESIGN_READY);
    await evaluate(`window.__samePage = true;(()=>{const dialog=document.createElement('dialog');dialog.textContent='Open dialog';document.body.append(dialog);dialog.showModal();})()`);
    await saveScript(ui, evaluate);
    await sleep(500);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload with an open dialog');
    assert.equal(await evaluate(NOTICE), true);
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
    await fs.appendFile(path.join(ui, 'style.css'), '\nbody{outline:3px solid rgb(7, 8, 9)}\n');
    await fs.appendFile(path.join(ui, 'app.js'), '\n// saved\n');
    await sleep(800);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload');
    assert.equal(await evaluate(NOTICE), false, 'no notice');
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`), links, 'no stylesheet swap');
    assert.deepEqual(requests, [], 'the client makes no request');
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
      development.panel.hub.send('assets-changed', { paths: ['design-system.css'] });
      await until(evaluate, '__swapped === true');
      await navigate('about:blank', 'true', { loading: true });
    }
  });
});
