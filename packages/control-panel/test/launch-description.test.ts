// Intent: XR2-1062, moving the run's launch description out of Panel changes no behavior: the real Panel's hostArgs
// writes the config its own runtimeConfig member returns, so a replaced member is not bypassed (source: the move's review).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { Panel } from '../src/panel.ts';
import type { Manifest, Project } from '../src/projects.ts';

test('Panel.hostArgs writes the config a replaced Panel.runtimeConfig returns', async t => {
  const temp = await temporaryDirectory(t, { prefix: 'launch-description' }), core = path.join(temp, 'core'), workspace = path.join(temp, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace);
  const panel = new Panel(core, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
  onTeardown(t, () => panel.dispose());
  const sentinel = 'config-from-the-replaced-runtimeConfig';
  (panel as unknown as { runtimeConfig: unknown }).runtimeConfig = async (_m: Manifest, selection: object) => ({ ...selection, plugins: { sentinel }, debugTopics: {} });
  const args = await panel.hostArgs({ id: 'demo', dir: workspace } as Project, { name: 'Demo', kind: 'app' }, undefined, { input: 'none', inputs: [], display: 'desktop', platform: '' });
  const config = JSON.parse(await fs.readFile(args.find(a => a.startsWith('--config='))!.slice('--config='.length), 'utf8'));
  assert.deepEqual(config.plugins, { sentinel });
});
