import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter, once } from 'node:events';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { watchAssets } from '../src/http.ts';
import { freePort } from '../src/host-runner.ts';

const parent = path.resolve(import.meta.dirname, '../../../.artifacts');
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(name: string) {
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, name)), repo = path.join(root, 'core'), workspace = path.join(root, 'absent'), assets = path.join(root, 'ui');
  await fs.mkdir(repo); await fs.mkdir(path.join(assets, 'design-system'), { recursive: true });
  await fs.writeFile(path.join(assets, 'style.css'), 'body{}');
  await fs.writeFile(path.join(assets, 'design-system', 'gallery.css'), 'body{}');
  return { root, repo, workspace, assets };
}

/** Collects `assets-changed` events from the panel's event stream. */
async function listen(port: number) {
  const controller = new AbortController(), events: string[][] = [];
  const response = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: controller.signal });
  const reader = response.body!.getReader(), decoder = new TextDecoder();
  let buffer = '';
  const reading = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let end: number;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end); buffer = buffer.slice(end + 2);
          if (/^event: assets-changed$/m.test(block)) events.push(JSON.parse(block.match(/^data: (.*)$/m)![1]).paths);
        }
      }
    } catch { /* aborted */ }
  })();
  return { events, stop: async () => { controller.abort(); await reading; } };
}

test('the development panel tells open pages which of its assets changed, coalescing a burst of saves', async () => {
  const { root, repo, workspace, assets } = await fixture('dev-reload-on-');
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true, assetDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  try {
    assert.ok(panel.assetWatcher, 'developer mode watches the assets');
    assert.deepEqual(await fetch(`http://127.0.0.1:${port}/api/panel-assets`).then(r => r.json()), { watching: true, activeJobs: 0 });
    const stream = await listen(port);
    await delay(50);
    await fs.writeFile(path.join(assets, 'style.css'), 'body{color:red}');
    await fs.writeFile(path.join(assets, 'style.css'), 'body{color:blue}');
    await fs.writeFile(path.join(assets, 'design-system', 'gallery.css'), 'body{color:green}');
    const until = performance.now() + 3_000;
    while (!stream.events.length && performance.now() < until) await delay(20);
    await delay(250);
    await stream.stop();
    assert.equal(stream.events.length, 1, 'one event per burst');
    assert.deepEqual(stream.events[0], ['design-system/gallery.css', 'style.css']);
    assert.equal(panel.panel.jobs.list().length, 0, 'a save starts no job');
  } finally { await panel.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('an ordinary launch creates no asset watcher and sends no asset event', async () => {
  const { root, repo, workspace, assets } = await fixture('dev-reload-off-');
  const port = await freePort(), panel = createServer({ repo, workspace, port, assetDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  try {
    assert.equal(panel.assetWatcher, null);
    assert.deepEqual(await fetch(`http://127.0.0.1:${port}/api/panel-assets`).then(r => r.json()), { watching: false, activeJobs: 0 });
    const stream = await listen(port);
    await delay(50);
    await fs.writeFile(path.join(assets, 'style.css'), 'body{color:red}');
    await delay(400);
    await stream.stop();
    assert.deepEqual(stream.events, []);
  } finally { await panel.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('closing the server closes the asset watcher', async () => {
  const { root, repo, workspace, assets } = await fixture('dev-reload-close-');
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true, assetDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  const sent: string[] = [], send = panel.hub.send.bind(panel.hub);
  panel.hub.send = (type, data) => { sent.push(type); send(type, data); };
  await panel.close();
  await fs.writeFile(path.join(assets, 'style.css'), 'body{color:red}');
  await delay(400);
  assert.ok(!sent.includes('assets-changed'));
  await fs.rm(root, { recursive: true, force: true });
});

test('a watcher error is logged once and stops watching without throwing', async () => {
  const lines: string[] = [], changes: string[][] = [];
  let listener: ((event: string, name: string) => void) | null = null, closes = 0;
  const fake = Object.assign(new EventEmitter(), { close() { closes++; } });
  const watch = ((_root: string, _options: unknown, cb: (event: string, name: string) => void) => { listener = cb; return fake; }) as unknown as typeof import('node:fs').watch;
  const watcher = watchAssets('unused', paths => changes.push(paths), { log: line => lines.push(line), watch, debounceMs: 10 });
  listener!('change', 'style.css');
  fake.emit('error', new Error('folder gone'));
  fake.emit('error', new Error('again'));
  await delay(50);
  watcher.close();
  assert.deepEqual(lines, ['[panel] development reload stopped: folder gone']);
  assert.equal(closes, 1);
  assert.deepEqual(changes, [], 'no event after the watcher stopped');
});
