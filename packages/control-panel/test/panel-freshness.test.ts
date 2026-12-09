import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { panelFreshness, panelSourceRoots } from '../src/panel-freshness.ts';

async function write(root: string, rel: string, mtimeMs: number) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, 'x');
  // Windows file times move in ~16 ms ticks: date every file explicitly.
  await fs.utimes(file, mtimeMs / 1000, mtimeMs / 1000);
}

test('panel code changed after the start makes the panel outdated, naming the newest file', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'panel-freshness-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'core'), workspace = path.join(root, 'ws');
  const publisher = path.join(workspace, 'plugins', 'publisher-web');
  const started = Date.now() - 60_000;
  await write(repo, 'packages/control-panel/src/server.ts', started - 10_000);
  await write(repo, 'packages/app-icon/src/icon.ts', started - 10_000);
  await write(publisher, 'publisher.mjs', started - 10_000);
  const roots = panelSourceRoots(repo, workspace, [publisher]);
  assert.deepEqual(panelFreshness(roots, started, 7), { pid: 7, startedMs: started, outdated: false, newestSource: null });

  // UI files, installed packages, build output and tests do not need a restart.
  await write(repo, 'packages/control-panel/ui/app.js', started + 1_000);
  await write(publisher, 'node_modules/dep/index.js', started + 1_000);
  await write(publisher, 'bin/plugin.dll', started + 1_000);
  await write(publisher, 'test/publisher.test.mjs', started + 1_000);
  // State a plugin keeps next to its code is not code.
  await write(publisher, 'state.json', started + 1_000);
  await write(publisher, 'README.md', started + 1_000);
  assert.equal(panelFreshness(roots, started).outdated, false);

  await write(repo, 'packages/app-icon/src/icon.ts', started + 1_000);
  await write(publisher, 'config/production.json', started + 2_000);
  assert.deepEqual(panelFreshness(roots, started, 7),
    { pid: 7, startedMs: started, outdated: true, newestSource: path.join('plugins', 'publisher-web', 'config', 'production.json') });
});

test('a service loaded from an application component generation counts from its load, not the process start or its source', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'panel-freshness-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'core'), workspace = path.join(root, 'ws');
  const source = path.join(repo, 'embedded', 'plugins', 'publisher-web');
  const generation = path.join(workspace, 'build', 'embedded', 'e-1', 'w-2', 'workspace', 'plugins', 'publisher-web');
  const started = Date.now() - 60_000, loaded = started + 5_000;
  await write(repo, 'packages/control-panel/src/server.ts', started - 10_000);
  // Rebuild wrote the generation after the start and before the load; its source moved on after the start too.
  await write(generation, 'publisher.mjs', started + 4_000);
  await write(source, 'publisher.mjs', started + 3_000);
  const roots = panelSourceRoots(repo, workspace, [{ dir: generation, sinceMs: loaded }]);
  assert.equal(panelFreshness(roots, started).outdated, false, 'the generation it loaded is not newer than the load');
  assert.equal(panelFreshness(panelSourceRoots(repo, workspace, [source]), started).outdated, true, 'a service loaded from source keeps the source check');

  // A generation file changed after the load is reported; the panel's own code keeps the process start.
  await write(generation, 'publisher.mjs', loaded + 1_000);
  assert.equal(panelFreshness(roots, started).outdated, true);
  await write(generation, 'publisher.mjs', started + 4_000);
  await write(repo, 'packages/control-panel/src/server.ts', started + 1_000);
  assert.deepEqual(panelFreshness(roots, started, 7),
    { pid: 7, startedMs: started, outdated: true, newestSource: path.join('packages', 'control-panel', 'src', 'server.ts') });
});

test('the same folder loaded at the start and again from a later load keeps the earlier time', () => {
  const roots = panelSourceRoots('/core', '/ws', ['/ws/plugins/p', { dir: '/ws/plugins/p', sinceMs: 5 }]);
  assert.equal(roots.find(root => root.dir.endsWith(`plugins${path.sep}p`))?.sinceMs, undefined);
  assert.equal(panelSourceRoots('/core', '/ws', [{ dir: '/ws/plugins/p', sinceMs: 9 }, { dir: '/ws/plugins/p', sinceMs: 5 }]).at(-1)?.sinceMs, 5);
});
