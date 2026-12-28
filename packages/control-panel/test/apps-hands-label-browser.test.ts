import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { readProject } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

/** Hands' choice of the built-in synthetic provider, which runs on Desktop only. */
const chooseSynthetic = async (core: string, workspace: string) =>
  saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);

const input = `document.querySelector('#component-settings [name="inputs"]')`, drop = `${input}?.closest('.dropdown')`;
const summary = `${drop}?.querySelector('.dropdown-btn').textContent`;
/** The Input list's options as shown: label and whether it is checked. */
const listed = `(async()=>{${drop}.querySelector('.dropdown-btn').click();await new Promise(r=>setTimeout(r,100));const items=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>[e.textContent.trim(),e.getAttribute('aria-selected')]);${drop}.querySelector('.dropdown-btn').click();return items;})()`;
const choose = (inputs: string[]) => `(()=>{${input}.value=${JSON.stringify(JSON.stringify(inputs))};${input}.dispatchEvent(new Event('change',{bubbles:true}));})()`;
const saved = (url: string) => fetch(new URL('/api/projects/example/portable-run', url)).then(r => r.json()).then(v => v.values.general?.inputs);

// Asked for: "make hands hidden if they not avaliable on some platform so i don thave this unavaliable thing".
test('Apps Input shows Hands in option and summary, saves it to the Run settings, and hides it while unavailable without forgetting it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-hands-label' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  const file = path.join(dir, 'xrb-project.json');
  await fs.writeFile(file, JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['hand'] }));
  const own = await fs.readFile(file, 'utf8');
  let available = true;
  const app = createServer({ repo: core, workspace, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [
    { name: 'desktop', role: 'display', builtin: true, path: null, version: '1', description: 'fixture' },
    ...(available ? [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fixture' }] : []),
  ], error: null, rejected: [] });
  await chooseSynthetic(core, workspace);
  await new Promise<void>(resolve => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
      await navigate(app.url, `${summary} === 'Hands' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'false'], ['Keyboard', 'false'], ['Hands', 'true']]);
      await evaluate(choose(['mouse', 'hand']));
      for (let i = 0; i < 100 && JSON.stringify(await saved(app.url)) !== '["mouse","hand"]'; i++) await sleep(30);
      assert.deepEqual(await saved(app.url), ['mouse', 'hand'], 'the choice is a Run setting of the app');
      assert.equal(await evaluate(summary), '2 selected', 'several choices are counted');
      assert.equal(await fs.readFile(file, 'utf8'), own, 'the app itself is not rewritten');
      available = false;
      await navigate(`${app.url}?gone`, `${summary} === 'Mouse' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false']], 'an unavailable Hands is not listed');
      // Editing what is shown keeps the hidden Hands saved, so it is back once its tracker is.
      await evaluate(choose(['mouse', 'keyboard']));
      for (let i = 0; i < 100 && JSON.stringify(await saved(app.url)) !== '["mouse","keyboard","hand"]'; i++) await sleep(30);
      assert.deepEqual(await saved(app.url), ['mouse', 'keyboard', 'hand']);
      available = true;
      await navigate(`${app.url}?back`, `${summary} === '3 selected' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'true'], ['Hands', 'true']], 'Hands is offered and checked again');
      assert.equal(await fs.readFile(file, 'utf8'), own);
    });
  } finally { await app.close(); }
});

// Asked for: "so i will not have this modal eather": Play on Browser starts without the hidden Hands and says why in Logs.
test('Apps Input offers Hands per platform: a Desktop-only provider is hidden on Browser, where Play starts without it, and offered on Desktop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-hands-platform' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  const file = path.join(dir, 'xrb-project.json');
  const write = (target?: 'webxr') => fs.writeFile(file, JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', ...(target ? { target } : {}), inputs: ['mouse', 'hand'] }));
  await write('webxr');
  await fs.mkdir(path.join(dir, 'dist')); await fs.writeFile(path.join(dir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  await writeBuildReceipt(workspace, 'example', (await readProject(dir, 'example', 'unsorted'))!.manifestMtimeMs, path.join(dir, 'dist'));
  const app = createServer({ repo: core, workspace, port: await freePort() }), panel = app.panel as any;
  app.panel.nativeProviders = async () => ({ providers: [
    { name: 'desktop', role: 'display', builtin: true, path: null, version: '1', description: 'fixture' },
    { name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fixture' },
  ], error: null, rejected: [] });
  // The preview's browser window is not opened; the panel's own Run route and run log are real.
  const opened: string[] = [];
  panel.launchBrowser = async (url: string) => { opened.push(url); return { once() {}, on() {}, exitCode: null, pid: 1 }; };
  const idle = () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); };
  await chooseSynthetic(core, workspace);
  await new Promise<void>(resolve => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expr: string, message: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
      const hint = `${input}.closest('.ds-field-label')?.textContent ?? ''`;
      await navigate(app.url, `${summary} === 'Mouse' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false']], 'Browser does not list Hands');
      assert.doesNotMatch(await evaluate(hint), /does not run in the browser/, 'no explanation is shown');
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).inputs, ['mouse', 'hand'], 'the saved Hand input is kept on Browser');
      await evaluate(`document.querySelector('[data-panel-run-control] .ds-run-button:not(.ds-run-pause)').click()`);
      await until(`document.querySelector('#run-state')?.textContent === 'Running'`, 'Play on Browser starts the preview');
      assert.equal(opened.length, 1);
      await evaluate(`document.querySelector('#activity-log-tab').click()`);
      const line = 'Hands: Synthetic hands does not run in the browser; running without hand input.';
      await until(`document.body.innerText.includes(${JSON.stringify(line)})`, 'Logs says once why the run has no hand input');
      assert.equal(await evaluate(`document.body.innerText.split(${JSON.stringify(line)}).length - 1`), 1);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog')].filter(d => d.open).map(d => d.innerText)`), [], 'no error dialog');
      idle();
      await write();
      await navigate(`${app.url}?desktop`, `${summary} === '2 selected' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false'], ['Hands', 'true']], 'Desktop offers Hands again');
    });
  } finally { idle(); await app.close(); }
});
