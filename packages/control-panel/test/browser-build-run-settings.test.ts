import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { BrowserBuild, type BrowserBuildPort } from '../src/features/rebuild/browser-build.ts';
import { readProject } from '../src/projects.ts';
import type { JobContext } from '../src/jobs.ts';

test('browser build accepts Run-adjusted settings but rejects an actual saved edit', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'browser-run-settings' });
  const dir = path.join(workspace, 'demo'), entry = path.join(dir, 'dist');
  await fs.mkdir(dir);
  const saved = { name: 'Demo', kind: 'app', entry: 'dist', description: 'Saved', scripts: { build: 'build' } };
  const manifestFile = path.join(dir, 'app.json');
  await fs.writeFile(manifestFile, JSON.stringify(saved));
  const p = (await readProject(dir, 'demo', null))!;
  assert.ok(p.manifest);
  const adjusted = { ...p.manifest, description: 'Run-adjusted' };
  const port = {
    paths: () => ({ repo: workspace, workspace, projects: workspace }),
    writableRoot: () => workspace,
    entryOf: () => entry,
    editableManifest: () => p.manifest!,
    appRunning: () => false,
    ensureInstalled: async () => {},
    appEnv: () => ({}),
  } as unknown as BrowserBuildPort;
  let edit = false;
  const ctx = { line() {}, async run() {
    await fs.mkdir(entry, { recursive: true });
    await fs.writeFile(path.join(entry, 'index.html'), '<html><head></head><body>built</body></html>');
    if (edit) await fs.writeFile(manifestFile, JSON.stringify({ ...saved, description: 'Edited' }));
  } } as unknown as JobContext;
  const build = new BrowserBuild(port);
  await build.rebuildBrowserOutput(p, adjusted, ctx);
  edit = true;
  await assert.rejects(build.rebuildBrowserOutput(p, adjusted, ctx), /Project settings changed during Build/);
});
