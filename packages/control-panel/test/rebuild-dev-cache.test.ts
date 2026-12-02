import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';

test('Rebuild clears the dev server dependency cache, so the next dev start uses current dependencies', { timeout: 120000 }, async t => {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const root = await fs.mkdtemp(path.join(REPO, '.artifacts/rebuild-dev-cache-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/Unsorted/demo');
  await fs.mkdir(core, { recursive: true });
  await fs.mkdir(path.join(dir, 'node_modules/.vite/deps'), { recursive: true });
  await fs.writeFile(path.join(dir, 'node_modules/.vite/deps/stale.js'), '// pre-bundled before a dependency changed');
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, packageManager: 'pnpm@9.15.9', scripts: { build: 'node build.mjs' } }));
  await fs.writeFile(path.join(dir, 'build.mjs'), "import fs from 'node:fs'; fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', '<html><head></head><body>built</body></html>');");
  const panel = new Panel(core, workspace, new EventHub());
  const p = (await discoverProjectCatalog(core, workspace)).projects.map(record => record.project).find(item => item.id === 'demo')!;
  const job = await panel.jobs.wait(panel.rebuildApp(p));
  assert.equal(job.state, 'done', job.error ?? '');
  await assert.rejects(fs.access(path.join(dir, 'node_modules/.vite')), 'the stale dependency cache is gone');
  assert.match(await fs.readFile(path.join(dir, 'dist/index.html'), 'utf8'), /built/);
});

test('Rebuild refreshes a local file: dependency whose files were replaced since the last install', { timeout: 180000 }, async t => {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const root = await fs.mkdtemp(path.join(REPO, '.artifacts/rebuild-local-dep-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/Unsorted/demo'), lib = path.join(dir, 'lib');
  await fs.mkdir(core, { recursive: true }); await fs.mkdir(lib, { recursive: true });
  await fs.writeFile(path.join(workspace, 'package.json'), JSON.stringify({ name: 'ws', private: true, packageManager: 'pnpm@9.15.9' }));
  await fs.writeFile(path.join(workspace, 'pnpm-workspace.yaml'), 'packages:\n  - projects/*/*\n');
  // A peer dependency makes pnpm install the local package as its own copy, as vendored app libraries are.
  await fs.writeFile(path.join(lib, 'package.json'), JSON.stringify({ name: 'lib', version: '1.0.0', type: 'module', main: 'index.js', peerDependencies: { three: '*' } }));
  await fs.writeFile(path.join(lib, 'index.js'), "export const version = 'old';");
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, type: 'module', scripts: { build: 'node build.mjs' }, dependencies: { lib: 'file:./lib', three: '0.170.0' } }));
  await fs.writeFile(path.join(dir, 'build.mjs'), "import fs from 'node:fs'; import { version } from 'lib'; fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', `<html><head></head><body>${version}</body></html>`);");
  const panel = new Panel(core, workspace, new EventHub(), workspace, true);
  const project = async () => (await discoverProjectCatalog(core, workspace)).projects.map(record => record.project).find(item => item.id === 'demo')!;
  const rebuild = async () => { const job = await panel.jobs.wait(panel.rebuildApp(await project())); assert.equal(job.state, 'done', job.error ?? ''); return fs.readFile(path.join(dir, 'dist/index.html'), 'utf8'); };
  assert.match(await rebuild(), /old/);
  // Replaced, not edited in place (as a pull or a fresh vendored copy does): the installed copy no longer shares it.
  await fs.rm(path.join(lib, 'index.js')); await fs.writeFile(path.join(lib, 'index.js'), "export const version = 'new';");
  assert.match(await rebuild(), /new/, 'the build uses the replaced dependency');
});
