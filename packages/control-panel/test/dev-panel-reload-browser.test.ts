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
async function developmentPanel(t: { after(fn: () => Promise<void>): void }, name: string, developerMode = true): Promise<{ panel: PanelServer; ui: string }> {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const root = await fs.mkdtemp(path.join(REPO, `.artifacts/${name}-`)), ui = path.join(root, 'ui');
  await fs.cp(path.join(PANEL_DIR, 'ui'), ui, { recursive: true });
  const port = await freePort(), panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port, developerMode, uiDir: ui });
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
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(panel.url, `document.readyState === 'complete'`);
    await sleep(300);
    await evaluate('window.__samePage = true');
    assert.equal(await evaluate('globalThis.xrbPanelReload === undefined'), true, 'the client stays idle');
    const links = await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`);
    await fs.appendFile(path.join(ui, 'style.css'), '\nbody{outline:3px solid rgb(7, 8, 9)}\n');
    await fs.appendFile(path.join(ui, 'app.js'), '\n// saved\n');
    await sleep(800);
    assert.equal(await evaluate('window.__samePage === true'), true, 'no reload');
    assert.equal(await evaluate(NOTICE), false, 'no notice');
    assert.equal(await evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href).join(' ')`), links, 'no stylesheet swap');
  });
});
