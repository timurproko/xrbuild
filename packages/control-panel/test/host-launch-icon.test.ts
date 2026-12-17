import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { hostSelection } from './host-selection.ts';

// Item 28: the native host creates its window with the app's icon, so the launch must carry it: the app's own icon, a
// generated default for any colour or shape but the blue sphere, and nothing for the blue sphere (the host's built-in icon).
test('a desktop run hands the host its icon at launch: the app icon, a generated default, or the built-in blue sphere', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'launch-icon' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  await fs.writeFile(path.join(dir, 'icon.png'), png);
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const panel = server.panel as any;
  panel.preparationNeeded = async () => false;
  const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'] };
  const iconArg = async (manifest: object) => {
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(manifest));
    const p = (await discoverProjectCatalog(REPO, workspace, panel.projects)).projects.find(({ project }: any) => project.id === 'sample')!.project;
    const args: string[] = await panel.hostArgs(p, p.manifest, undefined, await hostSelection(panel, p.manifest));
    return args.find(arg => arg.startsWith('--icon='))?.slice('--icon='.length);
  };
  assert.equal(await iconArg({ ...app, icon: 'icon.png' }), path.join(dir, 'icon.png'), 'the app icon');
  const generated = await iconArg({ ...app, iconColor: 'red', iconShape: 'cube' });
  assert.ok(generated, 'a generated default');
  assert.deepEqual([...(await fs.readFile(generated!)).subarray(0, 8)], [...png.subarray(0, 8)], 'written as a PNG before launch');
  assert.equal(await iconArg(app), undefined, 'the blue sphere is the host\'s built-in icon');
  assert.equal(await iconArg({ ...app, icon: 'missing.png' }), undefined, 'a missing file falls back to the built-in icon');
});
