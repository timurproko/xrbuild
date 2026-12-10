import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { isAppVersion } from '../../runtime/src/host.ts';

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
  const artifacts = path.join(REPO, '.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'app-version-'));
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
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
  const runConfig = async (manifest: object) => {
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(manifest));
    const p = await project();
    const args: string[] = await panel.hostArgs(p, p.manifest);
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
  const fromBuild = (await project()).id;
  panel.runVersionFrom.set(fromBuild, 'host:station');
  assert.equal((await runConfig(both)).appVersion, '0.1.11', "a run from Build shows Build's own platform version");
  panel.runVersionFrom.delete(fromBuild);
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
  const shared = panel.packageRunInputs.bind(panel);
  panel.packageRunInputs = async (...args: unknown[]) => { const result = await shared(...args); config = result.config; return result; };
  await panel.preparePackageBuild(await project(), { version: '0.1.7' }).catch(() => {});
  assert.ok(config, 'the build resolved its configuration');
  assert.equal(config.appVersion, '0.1.7', 'a package carries the version it is built with');
  assert.equal((portableHostConfig({ plugins: [], selection: config, config } as any) as { appVersion?: string }).appVersion, '0.1.7');
});
