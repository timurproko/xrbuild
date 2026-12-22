import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { isAppVersion } from '@app/runtime/core';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { hostSelection } from './host-selection.ts';

// The app's version reaches the runtime's host info (`appVersion`) through the host configuration: a package carries
// the version it is built with, a run from the panel the version its package would be built with (app.json, else the Build tab's default), else none.

test('an app version is 1 to 32 letters, digits, dots, dashes and pluses, starting with a letter or digit', () => {
  for (const version of ['0.1.5', '2.0.0-beta.1', '1.0+build.7', 'X']) assert.ok(isAppVersion(version), version);
  for (const version of ['', '.1', '-1', '1.0 <b>', 'a'.repeat(33), 0.15, null, undefined, {}]) assert.ok(!isAppVersion(version), String(version));
});

test('the packaged host configuration carries a valid app version and drops anything else', () => {
  const base = { input: 'none', inputs: [], display: 'desktop', platform: '' };
  const packaged = (appVersion: unknown) => portableHostConfig({ plugins: [], selection: base, config: { ...base, plugins: {}, appVersion } } as any) as { appVersion?: string };
  assert.equal(packaged('0.1.5').appVersion, '0.1.5');
  assert.equal(packaged('1.0 <script>').appVersion, undefined);
  assert.equal(packaged(undefined).appVersion, undefined);
});

test('a run carries the manifest version of its Build platform; a package build carries the version it builds', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'app-version' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const panel = server.panel as any;
  panel.preparationNeeded = async () => false;
  const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'] };
  // A standalone desktop packager, as the core's own (its build is never reached here).
  panel.packagers = { found: [{ dir: REPO, packager: { name: 'desktop-package', label: 'Desktop', standalone: true, needs: { built: true },
    identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async () => { throw new Error('fixture: no build'); } } }], problems: [] };
  const platform = panel.packagingOf(app).platform as string;
  assert.ok(platform, 'a desktop app builds with the standalone packager');
  const project = async () => (await discoverProjectCatalog(REPO, workspace, panel.projects)).projects.find(({ project }: any) => project.id === 'sample')!.project;
  const runConfig = async (manifest: object, versionFrom?: string) => {
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(manifest));
    const p = await project();
    const args: string[] = await panel.hostArgs(p, p.manifest, undefined, await hostSelection(panel, p.manifest), versionFrom);
    return JSON.parse(await fs.readFile(args.find(arg => arg.startsWith('--config='))!.slice('--config='.length), 'utf8'));
  };
  assert.equal((await runConfig({ ...app, plugins: { [platform]: { version: '0.1.6' } } })).appVersion, '0.1.6', 'a run shows the Build platform version from app.json');
  assert.equal((await runConfig({ ...app, plugins: { other: { version: '9.9.9' } } })).appVersion, '0.1.0', "another platform's version is not the run's: the Build tab's default shows");
  assert.equal((await runConfig(app)).appVersion, '0.1.0', 'no version saved: the version the Build tab shows (0.1.0)');
  // A run started from Build on another platform (here Station) shows that platform's version, not the Run platform's.
  panel.packagers.found.push({ dir: REPO, packager: { name: 'station', label: 'Station', standalone: false, needs: { built: true },
    identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async () => { throw new Error('fixture: no build'); } } });
  const both = { ...app, plugins: { [platform]: { version: '0.1.6' }, station: { version: '0.1.11' } } };
  assert.equal((await runConfig(both, 'host:station')).appVersion, '0.1.11', "a run from Build shows Build's own platform version");
  assert.equal((await runConfig(both)).appVersion, '0.1.6', 'a run from Run shows the Run platform version');
  panel.packagers.found.pop();
  const unpackaged = panel.packagers; panel.packagers = { found: [], problems: [] };
  assert.equal((await runConfig(app)).appVersion, undefined, 'no packager, so no package version: none');
  panel.packagers = unpackaged;

  // A package build: the version it builds goes into the configuration it packages (the build itself stops later,
  // at the host this workspace does not have).
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ ...app, plugins: { [platform]: { version: '0.1.6', id: 'sample', title: 'Sample' } } }));
  panel.packageSetupStatus = async () => ({ state: 'ready' });
  let config: any = null;
  const shared = panel.deliveryInputs.bind(panel);
  panel.deliveryInputs = async (...args: unknown[]) => { const result = await shared(...args); config = result.config; return result; };
  await panel.preparePackageBuild(await project(), { version: '0.1.7' }, await panel.admitDelivery(await project(), 'build', {})).catch(() => {});
  assert.ok(config, 'the build resolved its configuration');
  assert.equal(config.appVersion, '0.1.7', 'a package carries the version it is built with');
  assert.equal((portableHostConfig({ plugins: [], selection: config, config } as any) as { appVersion?: string }).appVersion, '0.1.7');
});

// The saved Sync render with tracking (frame-rate governor) off choice reaches the packaged host config even when a stereo display drops the desktop block.
test('a saved Sync render with tracking off survives packaging with a non-desktop display and adds nothing else', () => {
  const stereo = { input: 'mouse', inputs: ['mouse'], display: 'stereo-panel', platform: 'stereo-panel' };
  const pack = (plugins: object) => portableHostConfig({ plugins: ['stereo-panel'], selection: stereo, config: { ...stereo, plugins } } as any) as Record<string, any>;
  const off = pack({ desktop: { frameGovernor: false, fullscreen: true } });
  assert.equal(off.frameGovernor, false);
  assert.equal('desktop' in off.plugins, false, 'unselected provider settings stay out');
  assert.equal('frameGovernor' in pack({ desktop: { frameGovernor: true } }), false);
  assert.equal('frameGovernor' in pack({}), false);
});
// Intent: the owner's render target, tracking target and rate step follow a packaged app whatever display it is built with.
test('saved Sync render with tracking stepper values survive packaging with a non-desktop display', () => {
  const stereo = { input: 'mouse', inputs: ['mouse'], display: 'stereo-panel', platform: 'stereo-panel' };
  const pack = (plugins: object) => portableHostConfig({ plugins: ['stereo-panel'], selection: stereo, config: { ...stereo, plugins } } as any) as Record<string, any>;
  const tuned = pack({ desktop: { frameGovernorMinFps: 45, frameGovernorTargetHz: 35, frameGovernorStepFps: 5 } });
  assert.deepEqual([tuned.frameGovernorMinFps, tuned.frameGovernorTargetHz, tuned.frameGovernorStepFps], [45, 35, 5]);
  const bad = pack({ desktop: { frameGovernorMinFps: 47, frameGovernorTargetHz: '35', frameGovernorStepFps: 7 } });
  assert.equal('frameGovernorMinFps' in bad || 'frameGovernorTargetHz' in bad || 'frameGovernorStepFps' in bad, false, 'values the steppers cannot hold stay out');
});
