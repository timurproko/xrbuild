import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter, once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { pageAsset, watchAssets } from '../src/http.ts';
import { PANEL_DIR } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(t: TestContext, name: string) {
  const root = await temporaryDirectory(t, { prefix: name }), repo = path.join(root, 'core'), workspace = path.join(root, 'absent'), assets = path.join(root, 'ui');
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

test('the development panel tells open pages which of its assets changed, coalescing a burst of saves', async t => {
  const { repo, workspace, assets } = await fixture(t, 'dev-reload-on');
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true, uiDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  try {
    assert.ok(panel.assetWatcher, 'developer mode watches the assets');
    const stream = await listen(port);
    await delay(50);
    // Written synchronously, as an editor in another process writes them: the panel reads the notifications only after the
    // whole burst, so a slow disk on a loaded runner cannot spread the saves past the watcher's delay.
    writeFileSync(path.join(assets, 'style.css'), 'body{color:red}');
    writeFileSync(path.join(assets, 'style.css'), 'body{color:blue}');
    writeFileSync(path.join(assets, 'design-system', 'gallery.css'), 'body{color:green}');
    const until = performance.now() + 3_000;
    while (!stream.events.length && performance.now() < until) await delay(20);
    await delay(250);
    await stream.stop();
    assert.equal(stream.events.length, 1, 'one event per burst');
    assert.deepEqual(stream.events[0], ['design-system/gallery.css', 'style.css']);
    assert.equal(panel.panel.jobs.list().length, 0, 'a save starts no job');
  } finally { await panel.close(); }
});

test('an ordinary launch creates no asset watcher and sends no asset event', async t => {
  const { repo, workspace, assets } = await fixture(t, 'dev-reload-off');
  const port = await freePort(), panel = createServer({ repo, workspace, port, uiDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  try {
    assert.equal(panel.assetWatcher, null);
    const stream = await listen(port);
    await delay(50);
    await fs.writeFile(path.join(assets, 'style.css'), 'body{color:red}');
    await delay(400);
    await stream.stop();
    assert.deepEqual(stream.events, []);
  } finally { await panel.close(); }
});

test('closing the server closes the asset watcher', async t => {
  const { repo, workspace, assets } = await fixture(t, 'dev-reload-close');
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true, uiDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  const sent: string[] = [], send = panel.hub.send.bind(panel.hub);
  panel.hub.send = (type, data) => { sent.push(type); send(type, data); };
  await panel.close();
  await fs.writeFile(path.join(assets, 'style.css'), 'body{color:red}');
  await delay(400);
  assert.ok(!sent.includes('assets-changed'));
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

// Saves that kept coming within the delay were reported twice once the burst outlasted the delay counted from its first
// notification; the coalescing test above failed this way on hosted Windows runners.
test('a burst of saves is reported once, after it has been quiet for the whole delay, however long it lasts', async () => {
  const changes: string[][] = [];
  let listener: ((event: string, name: string) => void) | null = null;
  const fake = Object.assign(new EventEmitter(), { close() {} });
  const watch = ((_root: string, _options: unknown, cb: (event: string, name: string) => void) => { listener = cb; return fake; }) as unknown as typeof import('node:fs').watch;
  const watcher = watchAssets('unused', paths => changes.push(paths), { watch, debounceMs: 100 });
  // Windows reports two notifications for each saved file. Each save comes 60 ms after the one before: 120 ms in all.
  for (const [index, name] of ['style.css', 'style.css', path.join('design-system', 'gallery.css')].entries()) {
    if (index) await delay(60);
    listener!('change', name);
    listener!('change', name);
  }
  await delay(300);
  watcher.close();
  assert.deepEqual(changes, [['design-system/gallery.css', 'style.css']]);
});

/** Saves `file` the way JetBrains' safe write does: a temporary copy, the old file moved aside, the copy renamed in. */
async function jetbrainsSave(file: string, text: string) {
  await fs.writeFile(`${file}___jb_tmp___`, text);
  await fs.rename(file, `${file}___jb_old___`);
  await fs.rename(`${file}___jb_tmp___`, file);
  await fs.rm(`${file}___jb_old___`);
}

test('only files a panel page loads count as changed assets', () => {
  for (const rel of ['style.css', 'app.js', 'index.html', 'design-system/gallery.css', 'design-system/components.js', 'features/hands/hands-suzanne.json', 'module.mjs', 'react/settings-card.tsx', 'react/store.ts'])
    assert.equal(pageAsset(rel), true, rel);
  for (const rel of ['style.css___jb_tmp___', 'style.css___jb_old___', '.style.css.swp', 'style.css.swp', 'style.css.swo', 'style.css~', '4913', '#style.css#',
    '.hidden.js', '.idea/workspace.css', 'design-system', 'DESIGN-SYSTEM.md', 'design-system.d.ts', 'design-system/prerequisite-setup-fixture.d.ts', 'react/types.d.ts', 'react/blocks.tsx___jb_tmp___',
    'debug-background/config.json', 'fixture.json'])
    assert.equal(pageAsset(rel), false, rel);
});

test('every data file a panel page fetches counts as a page asset', async () => {
  const ui = path.join(PANEL_DIR, 'ui'), fetched: string[] = [];
  for (const entry of await fs.readdir(ui, { recursive: true })) {
    if (!entry.endsWith('.js')) continue;
    const text = await fs.readFile(path.join(ui, entry), 'utf8');
    for (const match of text.matchAll(/fetch\(\s*['"`]\/([^'"`?]+\.json)/g)) fetched.push(match[1]);
  }
  assert.ok(fetched.length > 0, 'the panel fetches at least one data file');
  for (const rel of fetched) assert.equal(pageAsset(rel), true, rel);
});

test('editor temporary files and files no page loads do not reach the open pages', async t => {
  const { repo, workspace, assets } = await fixture(t, 'dev-reload-temp');
  await fs.writeFile(path.join(assets, 'DESIGN-SYSTEM.md'), '# notes');
  await fs.writeFile(path.join(assets, 'design-system.d.ts'), 'export {};');
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true, uiDir: assets });
  panel.server.listen(port, '127.0.0.1'); await once(panel.server, 'listening');
  try {
    const stream = await listen(port);
    await delay(50);
    // A JetBrains save of a stylesheet, with vim's swap and backup files next to it: only the stylesheet is reported.
    await jetbrainsSave(path.join(assets, 'style.css'), 'body{color:red}');
    await fs.writeFile(path.join(assets, '.style.css.swp'), 'swap');
    await fs.writeFile(path.join(assets, 'style.css~'), 'body{}');
    await fs.rm(path.join(assets, '.style.css.swp'));
    const until = performance.now() + 3_000;
    while (!stream.events.length && performance.now() < until) await delay(20);
    await delay(250);
    assert.deepEqual(stream.events, [['style.css']]);
    // Files no page loads: no event at all.
    await fs.writeFile(path.join(assets, 'DESIGN-SYSTEM.md'), '# changed');
    await fs.writeFile(path.join(assets, 'design-system.d.ts'), 'export type A = 1;');
    await fs.writeFile(path.join(assets, 'fixture.json'), '{}');
    await delay(500);
    await stream.stop();
    assert.deepEqual(stream.events, [['style.css']], 'no event for files a page never loads');
  } finally { await panel.close(); }
});
