import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { uiRevision } from '../src/ui-revision.ts';
import { createServer } from '../src/server.ts';
import { servedOutsideUi } from '../src/platform/static.ts';
import { freePort } from '../src/host-runner.ts';

// Intent: /api/ping carries uiRevision (a fingerprint of the served ui/ files) so a page can tell whether a restarted
// panel serves the files it already runs (XR2-51 quiet restart).
test('uiRevision is stable for unchanged files and changes with content, a new file or a rename', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'ui-revision' });
  await fs.mkdir(path.join(dir, 'sub'));
  await fs.writeFile(path.join(dir, 'app.js'), 'export const a = 1;\n');
  await fs.writeFile(path.join(dir, 'sub', 'x.css'), 'body{}\n');
  const first = uiRevision(dir);
  assert.match(first, /^[0-9a-f]{16}$/);
  assert.equal(uiRevision(dir), first, 'same files, same revision');
  // A touch that keeps the bytes is not a change: the page would be identical.
  const now = new Date(Date.now() + 5000);
  await fs.utimes(path.join(dir, 'app.js'), now, now);
  assert.equal(uiRevision(dir), first);
  await fs.writeFile(path.join(dir, 'app.js'), 'export const a = 2;\n');
  const edited = uiRevision(dir);
  assert.notEqual(edited, first);
  await fs.writeFile(path.join(dir, 'sub', 'y.css'), 'p{}\n');
  const added = uiRevision(dir);
  assert.notEqual(added, edited);
  await fs.rename(path.join(dir, 'sub', 'y.css'), path.join(dir, 'sub', 'z.css'));
  assert.notEqual(uiRevision(dir), added, 'a rename changes what is served');
});

test('/api/ping reports ready once the first plugin discovery settled, and the revision of the served ui files', async t => {
  const root = await temporaryDirectory(t, { prefix: 'ping-ready' });
  const ui = path.join(root, 'ui');
  await fs.mkdir(ui);
  await fs.writeFile(path.join(ui, 'index.html'), '<!doctype html>');
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort(), uiDir: ui });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  t.after(() => panel.close());
  const ping = () => fetch(new URL('/api/ping', panel.url)).then(r => r.json());
  const settled = async () => { for (let i = 0; i < 200; i++) { if ((await ping()).ready === true) return; await new Promise(r => setTimeout(r, 50)); } assert.fail('never ready'); };
  const first = await ping();
  assert.equal(first.uiRevision, uiRevision(ui, servedOutsideUi(path.join(root, 'core'))));
  assert.equal(first.ready, false, 'the first ping finds no settled discovery: it starts one and reports not ready');
  await settled(); // a ping alone starts the discovery: nothing else reads from a restarted panel yet
  assert.equal((await ping()).ready, true, 'stays ready');
  await fs.writeFile(path.join(ui, 'index.html'), '<!doctype html><p>changed');
  const changedUi = (await ping()).uiRevision;
  assert.notEqual(changedUi, first.uiRevision);
  // Modules the panel serves from the core repository are part of what a page runs, though they are not in ui/.
  const charts = path.join(root, 'core', 'packages', 'charts', 'src');
  await fs.mkdir(charts, { recursive: true });
  await fs.writeFile(path.join(charts, 'index.js'), 'export const a = 1;\n');
  const withCharts = (await ping()).uiRevision;
  assert.notEqual(withCharts, changedUi);
  await fs.writeFile(path.join(charts, 'index.js'), 'export const a = 22;\n');
  assert.notEqual((await ping()).uiRevision, withCharts);
  // A loaded panel extension's browser files are part of the page too: the ping fingerprints whatever the extensions report.
  const extensionFile = path.join(root, 'extension-browser.mjs');
  await fs.writeFile(extensionFile, 'export const v = 1;\n');
  (panel.panel.extensions as any).browserFiles = () => [extensionFile];
  const withExtension = (await ping()).uiRevision;
  assert.notEqual(withExtension, withCharts, 'a listed extension file joins the fingerprint');
  await fs.writeFile(extensionFile, 'export const v = 22;\n');
  assert.notEqual((await ping()).uiRevision, withExtension, 'a changed extension browser file changes the fingerprint');
});

test('the fingerprint covers the React packages the /vendor/ bundle is built from, the SDK modules and the chart library', async t => {
  const root = await temporaryDirectory(t, { prefix: 'served' });
  const served = servedOutsideUi(path.join(root, 'core')).map(file => file.split(path.sep).join('/'));
  for (const needle of ['/react/package.json', '/react-dom/package.json']) assert.ok(served.some(file => file.endsWith(needle)), needle);
  assert.ok(served.some(file => file.endsWith('/packages/charts/src/index.js')) && served.some(file => file.endsWith('/packages/runtime/src/controller-schemas.ts')));
});
