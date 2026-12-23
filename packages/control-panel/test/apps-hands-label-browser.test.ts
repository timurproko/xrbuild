import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

/** Hands' choice of the built-in synthetic provider, which runs on Desktop only. */
const chooseSynthetic = async (core: string, workspace: string) =>
  saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);

const input = `document.querySelector('#component-settings [name="inputs"]')`, drop = `${input}?.closest('.dropdown')`;
const summary = `${drop}?.querySelector('.dropdown-btn').textContent`;
/** The Input list's options as shown: label and whether it is checked. */
const listed = `(async()=>{${drop}.querySelector('.dropdown-btn').click();await new Promise(r=>setTimeout(r,100));const items=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>[e.textContent.trim(),e.getAttribute('aria-selected')]);${drop}.querySelector('.dropdown-btn').click();return items;})()`;
const choose = (inputs: string[]) => `(()=>{${input}.value=${JSON.stringify(JSON.stringify(inputs))};${input}.dispatchEvent(new Event('change',{bubbles:true}));})()`;
/**
 * Each test's limit holds the fixture's Chrome startup allowance plus 40 s for its own steps. On a loaded hosted runner
 * Chrome has taken 30 s to load its launch page, and a 40 s limit that also held startup timed out a test whose steps
 * take under 20 s.
 */
const LIMIT_MS = BROWSER_STARTUP_MS + 40000;
const saved = (url: string) => fetch(new URL('/api/projects/example/portable-run', url)).then(r => r.json()).then(v => v.values.general?.inputs);

test('Apps Input shows Hands in option and summary, saves it to the Run settings, and keeps it checked as not available once unavailable', { skip: !process.env.XRB_TEST_BROWSER, timeout: LIMIT_MS }, async t => {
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
      await navigate(`${app.url}?gone`, `${summary} === '2 selected' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      await until(`(async()=>JSON.stringify(await ${listed}))().then(s=>s.includes('Hands (not available)'))`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false'], ['Hands (not available)', 'true']], 'an unavailable Hands stays checked and says so');
      // It can be unchecked, and then not checked again.
      await evaluate(choose(['mouse', 'keyboard']));
      for (let i = 0; i < 100 && JSON.stringify(await saved(app.url)) !== '["mouse","keyboard"]'; i++) await sleep(30);
      assert.deepEqual(await saved(app.url), ['mouse', 'keyboard']);
      await until(`!${drop}.dataset.options.includes('hand')`);
      await evaluate(choose(['mouse', 'keyboard', 'hand'])); await sleep(500);
      assert.deepEqual(await saved(app.url), ['mouse', 'keyboard'], 'an unavailable Hands cannot be added');
      assert.equal(await fs.readFile(file, 'utf8'), own);
    });
  } finally { await app.close(); }
});

test('Apps Input offers Hands per platform: a Desktop-only provider reads not available on Browser and is offered on Desktop', { skip: !process.env.XRB_TEST_BROWSER, timeout: LIMIT_MS }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-hands-platform' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  const file = path.join(dir, 'xrb-project.json');
  const write = (target?: 'webxr') => fs.writeFile(file, JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', ...(target ? { target } : {}), inputs: ['mouse', 'hand'] }));
  await write('webxr');
  const app = createServer({ repo: core, workspace, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [
    { name: 'desktop', role: 'display', builtin: true, path: null, version: '1', description: 'fixture' },
    { name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fixture' },
  ], error: null, rejected: [] });
  await chooseSynthetic(core, workspace);
  await new Promise<void>(resolve => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const hint = `${input}.closest('.xrb-field-label')?.textContent ?? ''`;
      await navigate(app.url, `${summary} === '2 selected' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      for (let i = 0; i < 60 && !JSON.stringify(await evaluate(listed)).includes('not available'); i++) await sleep(50);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false'], ['Hands (not available)', 'true']], 'Browser keeps the saved Hand input, not available there');
      assert.doesNotMatch(await evaluate(hint), /does not run in the browser/, 'no explanation is shown');
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).inputs, ['mouse', 'hand'], 'the saved Hand input is kept on Browser');
      await write();
      await navigate(`${app.url}?desktop`, `${summary} === '2 selected' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`);
      assert.deepEqual(await evaluate(listed), [['Mouse', 'true'], ['Keyboard', 'false'], ['Hands', 'true']], 'Desktop offers Hands again');
    });
  } finally { await app.close(); }
});
