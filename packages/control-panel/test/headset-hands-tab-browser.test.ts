import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { handProfile } from '@app/runtime/core';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { readHandPresetsState, writeHandPresetsState } from '../src/hands-presets-state.ts';
import { meshChoice } from '../src/hand-mesh-state.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

// Asked for: "for hands i want for now headset gets hands tab with presets that other platforms get thats all for initial so i can
// apply presets for headset apps for hands".
test('Headset apps get the Hands tab with every Hands preset while Hands is ticked; the choice survives a reload and a Run preset', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-hands-tab' });
  const project = path.join(workspace, 'projects/Apps/headset-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Headset proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Headset proof</title>');
  const library = await readHandPresetsState(REPO, workspace);
  await writeHandPresetsState(REPO, workspace, library.revision, state => {
    for (const [id, name] of [['p-first', 'First'], ['p-second', 'Second'], ['p-third', 'Third']]) state.presets.push({ id, name, provider: null, profile: handProfile(), postprocessing: meshChoice(undefined) } as any);
  });
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo: REPO, workspace, port });
  server.panel.packagers = { found: [{ dir: REPO, packager }, { dir: REPO, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] }, run: HEADSET_DECLARATION }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const portable = () => fetch(`${server.url}api/projects/headset-proof/portable-run`).then(r => r.json());
  const request = (method: string, route: string, body: unknown) => fetch(new URL(route, server.url), { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      const hands = `document.querySelector('#component-settings [name="handPreset"]')`;
      const pick = async (values: string[]) => {
        await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(values))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify([...(v.values.general?.inputs ?? ['hand','controller'])].sort())===${JSON.stringify(JSON.stringify([...values].sort()))})`);
      };
      const reload = async () => { await navigate(server.url, `!!document.querySelector('#component-settings [name="headsetInputs"]')`); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
      assert.equal(await evaluate(`!!${hands}`), false, 'Desktop with no hand input has no Hands tab');
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`!!${hands}`);
      assert.deepEqual(await evaluate(`${hands}.closest('.dropdown').dataset.options.split('|')`), ['p-first', 'p-second', 'p-third'], 'every Hands preset is listed');
      assert.equal(await evaluate(`${hands}.value`), 'p-first', 'an unset choice follows the first preset');
      // The status pill speaks for the headset, not for a tracker that does not run there.
      assert.deepEqual(await evaluate(`(()=>{const pill=document.querySelector('#component-settings [data-hands-preset-status]');return [pill.textContent.trim(), /headset/.test(pill.dataset.tooltip)]})()`), ['Ready', true]);
      await evaluate(`{const f=${hands};f.value='p-second';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.hands?.presetId==='p-second')`);
      await reload();
      await until(`${hands}?.value==='p-second'`);
      const view = await portable();
      await request('PUT', '/api/portable-presets', { platform: 'headset', revision: view.libraryRevision, edit: { action: 'add', name: 'Third hands', values: { hands: { presetId: 'p-third' } } } });
      const after = await portable(), added = after.presets.find((preset: any) => preset.name === 'Third hands');
      await request('PUT', '/api/projects/headset-proof/portable-run', { action: 'apply', platform: 'headset', revision: after.workingRevision, libraryRevision: after.libraryRevision, presetId: added.id });
      await reload();
      await until(`${hands}?.value==='p-third'`);
      await pick(['controller']);
      await until(`!${hands}`);
      await pick(['hand', 'controller']);
      await until(`${hands}?.value==='p-third'`);
    });
  } finally { await server.close(); }
});
