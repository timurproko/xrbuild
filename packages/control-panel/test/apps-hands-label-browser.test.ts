import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';

/** Hands' choice of the built-in synthetic provider, which runs on Desktop only. */
const chooseSynthetic = async (core: string, workspace: string) =>
  saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);

test('Apps Input shows Hands in option and summary, persists hand, and hides it while keeping it saved once unavailable', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'apps-hands-label-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  const file = path.join(dir, 'xrb-project.json');
  await fs.writeFile(file, JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['hand'] }));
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
      await navigate(app.url, `!!document.querySelector('#settings [name="inputs"]')`);
      const summary = () => evaluate(`document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').textContent`);
      assert.equal(await summary(), 'Hands');
      await evaluate(`document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      assert.equal(await evaluate(`[...document.querySelectorAll('[role="option"]')].some(e=>e.textContent.trim()==='Hands')`), true);
      await evaluate(`window.inputSaveStatus=null;const original=fetch;window.fetch=async(...args)=>{const response=await original(...args);if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest'))window.inputSaveStatus=response.status;return response;};document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click();const e=document.querySelector('#settings [name="inputs"]');e.value='["mouse","hand"]';e.dispatchEvent(new Event('change',{bubbles:true}));`);
      // Do not repeatedly open the Windows manifest while the atomic writer is renaming it.
      for (let i = 0; i < 100 && await evaluate('inputSaveStatus===null'); i++) await sleep(30);
      assert.equal(await evaluate('inputSaveStatus'), 200);
      const saved = JSON.parse(await fs.readFile(file, 'utf8'));
      assert.deepEqual(saved.inputs, ['mouse', 'hand']); assert.equal(await summary(), '2 selected', 'several choices are counted');
      available = false;
      await navigate(app.url, `document.querySelector('#settings [name="inputs"]')?.closest('.dropdown').querySelector('.dropdown-btn').textContent === 'Mouse'`);
      assert.equal(await summary(), 'Mouse', 'an unavailable Hands is not named');
      await evaluate(`document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      assert.equal(await evaluate(`[...document.querySelectorAll('[role="option"]')].some(e=>/Hands/.test(e.textContent))`), false, 'an unavailable Hands is not listed');
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).inputs, ['mouse', 'hand']);
      await evaluate(`window.inputSaveStatus=null;const original=fetch;window.fetch=async(...args)=>{const response=await original(...args);if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest'))window.inputSaveStatus=response.status;return response;};document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click();const e=document.querySelector('#settings [name="inputs"]');e.value='["mouse","keyboard"]';e.dispatchEvent(new Event('change',{bubbles:true}));`);
      for (let i = 0; i < 100 && await evaluate('inputSaveStatus===null'); i++) await sleep(30);
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).inputs, ['mouse', 'keyboard', 'hand'], 'the hidden Hands choice stays saved');
    });
  } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Apps Input offers Hands per platform: a Desktop-only provider is hidden on Browser and the saved Hand input returns on Desktop', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'apps-hands-platform-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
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
      const button = `document.querySelector('#settings [name="inputs"]')?.closest('.dropdown').querySelector('.dropdown-btn').textContent`;
      const hint = `document.querySelector('#settings [name="inputs"]').closest('.xrb-field-label')?.textContent ?? ''`;
      await navigate(app.url, `(${button} ?? '') === 'Mouse'`);
      assert.doesNotMatch(await evaluate(hint), /does not run in the browser/, 'no explanation is shown');
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).inputs, ['mouse', 'hand'], 'the saved Hand input is kept on Browser');
      await write();
      await navigate(app.url, `(${button} ?? '') === '2 selected'`);
      assert.doesNotMatch(await evaluate(hint), /does not run in the browser/);
      await evaluate(`document.querySelector('#settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      assert.equal(await evaluate(`[...document.querySelectorAll('[role="option"]')].some(e=>e.textContent.trim()==='Hands')`), true, 'Desktop offers Hands again');
    });
  } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
});
