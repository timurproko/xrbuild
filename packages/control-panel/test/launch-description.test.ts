// Intent: XR2-1062, moving the run's launch description out of Panel changes no behavior. hostArgs writes the host config
// from Panel's runtimeConfig member, so a replaced member answers (source: the move's review), and appEnv names exactly
// the core tree and plugin API a script needs, with no camera or channel key.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { LaunchDescription, type LaunchDescriptionPorts } from '../src/features/run/launch-description.ts';
import { pluginApiPath } from '../src/plugin-api-location.ts';
import type { Manifest, Project } from '../src/projects.ts';

async function description(t: test.TestContext, over: Partial<LaunchDescriptionPorts> = {}) {
  const temp = await temporaryDirectory(t, { prefix: 'launch-description' }), repo = path.join(temp, 'core'), workspace = path.join(temp, 'user');
  await fs.mkdir(repo); await fs.mkdir(workspace);
  const none = { available: false as const, platform: '', channel: '', packager: null, fields: [], errors: [], reason: 'none' };
  const ports: LaunchDescriptionPorts = {
    repo, workspace, projects: workspace, instanceId: 'instance',
    panelUrl: () => null,
    nativeProviders: async () => ({ providers: [], rejected: [], error: null }) as never,
    runtimeConfig: async (_m, selection) => ({ ...selection, plugins: {}, debugTopics: {} as never }),
    packagingOf: () => none, packagingChoicesOf: () => ({}),
    writableRoot: () => workspace, manifestOf: p => p.manifest!, savedManifest: async p => p.manifest!,
    activeRun: () => null, runner: { busy: false, on: () => undefined, off: () => undefined },
    retryDeferredRefresh: () => undefined,
    launchReadings: () => ({ restartPending: false, changingPlugins: false, preparingRebuild: false, maintainingCache: false, servicesPending: false, servicesProblem: null, servicesNeedRestart: false, preparingNativeRun: false, preparingPreview: false }),
    ...over,
  };
  return { launch: new LaunchDescription(ports), repo, workspace };
}

test('hostArgs writes the config Panel\'s runtimeConfig returns, so a replaced member is not bypassed', async t => {
  const sentinel = 'config-from-the-ports-runtimeConfig';
  const { launch, workspace } = await description(t, { runtimeConfig: async (_m, selection) => ({ ...selection, plugins: { sentinel }, debugTopics: {} as never }) });
  const manifest: Manifest = { name: 'Demo', kind: 'app' };
  const args = await launch.hostArgs({ id: 'demo', dir: workspace } as Project, manifest, undefined, { input: 'none', inputs: [], display: 'desktop', platform: '' });
  const config = JSON.parse(await fs.readFile(args.find(a => a.startsWith('--config='))!.slice('--config='.length), 'utf8'));
  assert.deepEqual(config.plugins, { sentinel });
});

test('appEnv names the core tree and the plugin API and nothing else', async t => {
  const { launch, repo } = await description(t);
  assert.deepEqual(launch.appEnv(), { XRB_CORE: repo, XRB_PLUGIN_API: pluginApiPath(repo) });
});
