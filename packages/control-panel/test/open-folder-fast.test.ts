import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';

test('opening a folder answers at once: it never waits for the plugin discovery scan other writes start with', async t => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'open-folder-')); t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  t.after(() => server.close());
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const synced: boolean[] = [], opened: string[] = [];
  server.panel.synchronizePluginServices = async (force = false) => { synced.push(force); await new Promise(r => setTimeout(r, 1000)); };
  server.panel.openInShell = (target: string) => { opened.push(target); };
  const post = (route: string, body: unknown) => fetch(`${server.url}api/${route}`, { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const started = performance.now();
  const response = await post('packages/open-folder', { channel: 'desktop' });
  assert.equal(response.status, 200);
  assert.ok(performance.now() - started < 500, 'the folder opens without the discovery scan');
  assert.deepEqual(synced, []);
  assert.deepEqual(opened, [path.join(workspace, 'builds', 'desktop')]);
  await post('packages/not-a-route', {}).then(r => r.body?.cancel());
  assert.deepEqual(synced, [true], 'other writes still check plugin discovery first');
});
