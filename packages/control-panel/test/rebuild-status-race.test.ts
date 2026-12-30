import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

type Status = { stale: boolean; at: number };
type Panel = { appRebuildReasons: () => Promise<string[]>; appsNeedingRebuild: () => Promise<string[]>; appStatus: Status };

test('readers that arrive while an older read runs after a job ended all get the fresh list, never the old one', async t => {
  const root = await temporaryDirectory(t, { prefix: 'rebuild-status-race' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'example', private: true, scripts: { build: 'vite build' } }));
  const app = createServer({ repo: core, workspace, port: await freePort() });
  t.after(() => app.close());
  const panel = app.panel as unknown as Panel;
  // Each read waits until the test lets it answer: the first (periodic) one sees the app out of date, later ones current.
  const gates: Array<() => void> = []; let rebuilt = false;
  panel.rebuild.appRebuildReasons = async () => { const out = rebuilt ? [] : ['not built yet']; await new Promise<void>(go => gates.push(go)); return out; };
  const next = async () => { for (let i = 0; i < 200 && !gates.length; i++) await new Promise(r => setTimeout(r, 5)); gates.shift()?.(); };
  // A periodic read is under way (the list is a minute old) when the app's Rebuild ends.
  panel.appStatus.at = Date.now() - 120_000;
  const periodic = panel.appsNeedingRebuild();
  for (let i = 0; i < 200 && !gates.length; i++) await new Promise(r => setTimeout(r, 5));
  rebuilt = true; panel.appStatus.stale = true;
  const first = panel.appsNeedingRebuild(), second = panel.appsNeedingRebuild();
  await next();          // the old read answers (out of date)
  await periodic;          // a periodic read answers with the last list at once
  await next();          // the fresh read answers (current)
  assert.deepEqual(await first, []);
  assert.deepEqual(await second, [], 'the second reader waits for the fresh read too');
});
