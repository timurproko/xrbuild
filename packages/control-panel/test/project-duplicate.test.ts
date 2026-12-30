import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { duplicateManifest } from '../src/embedded-projects.ts';
import type { ProjectRoutePort } from '../src/features/projects/contracts.ts';
import { HttpError } from '../src/http.ts';
import type { IdentityField, PackagerDiscovery } from '../src/packagers.ts';
import type { Manifest } from '../src/projects.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'project-duplicate' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'integration'), projects = path.join(root, 'editable');
  for (const dir of [core, workspace, projects]) await fs.mkdir(dir);
  const write = async (base: string, relative: string, data: unknown) => {
    const file = path.join(base, relative); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); return file;
  };
  const projectPorts: Partial<ProjectRoutePort> = {};
  const port = await freePort(), server = createServer({ repo: core, workspace, projects, port, projectPorts });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const request = async (method: string, url: string, data?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) });
    const text = await response.text(); let json: any;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json };
  };
  return { root, core, projects, embedded: path.join(core, 'embedded'), write, request, projectPorts };
}

function stationPackagers(projects: string, identityFields: IdentityField[]): PackagerDiscovery {
  return {
    found: [{ dir: path.join(projects, 'plugins', 'station'), packager: {
      name: 'station', identityFields, validate: () => [], build: async () => { throw new Error('not built in tests'); },
    } }],
    problems: [],
  };
}

const exists = (file: string) => fs.lstat(file).then(() => true, () => false);
const json = async (file: string) => JSON.parse(await fs.readFile(file, 'utf8'));

test('a workspace app duplicates into its own section with a new identity and without output, caches, links or secrets', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'core', 'app');
  await f.write(source, 'app.json', {
    name: 'App', kind: 'app', entry: 'dist', scripts: { build: 'build' }, platform: 'station',
    plugins: { station: { title: 'App', id: 'app-id', version: '1.2.0', lastPackaged: '1.1.0' }, other: { key: 'kept' } },
    publication: { enabled: true, publisher: 'local', id: '00000000-0000-4000-8000-000000000001', slug: 'app' },
  });
  await f.write(source, 'package.json', { name: 'app', private: true, dependencies: { '@app/runtime': 'file:./runtime' } });
  await f.write(source, 'src/main.js', 'export {};');
  await f.write(source, 'runtime/package.json', { name: '@app/runtime' });
  await f.write(source, 'dist/index.html', '<p>old build</p>');
  await f.write(source, 'build/out.txt', 'x');
  await f.write(source, '.vite/cache.json', '{}');
  await f.write(source, 'debug.log', 'x');
  await f.write(source, '.env.local', 'SECRET=1');
  await f.write(source, 'keys/dev/key.json', '{}');
  // A package store outside the app, linked in the way pnpm links dependencies.
  const store = await f.write(f.root, 'store/lib/index.js', 'export {};');
  await f.write(source, 'libraries/ui/package.json', { name: '@app/ui' });
  await fs.mkdir(path.join(source, 'node_modules'));
  await fs.symlink(path.dirname(store), path.join(source, 'node_modules', 'lib'), 'junction');
  await fs.mkdir(path.join(source, 'libraries', 'ui', 'node_modules'));
  await fs.symlink(path.dirname(store), path.join(source, 'libraries', 'ui', 'node_modules', 'lib'), 'junction');
  // Dedupe or checkout tools leave hard-linked source files; they copy as new files.
  await fs.link(path.join(source, 'src', 'main.js'), path.join(f.root, 'main-alias.js'));

  const response = await f.request('POST', '/api/projects/app/duplicate', { folder: 'new-app', name: 'New App' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  assert.equal(response.json.id, 'new-app');
  const copy = path.join(f.projects, 'projects', 'core', 'new-app');
  const manifest = await json(path.join(copy, 'app.json'));
  assert.equal(manifest.name, 'New App');
  assert.equal(manifest.publication, undefined);
  assert.deepEqual(manifest.plugins.other, { key: 'kept' });
  assert.equal(manifest.platform, 'station');
  assert.equal((await json(path.join(copy, 'package.json'))).name, 'new-app');
  assert.deepEqual((await json(path.join(copy, 'package.json'))).dependencies, { '@app/runtime': 'file:./runtime' });
  assert.equal(await fs.readFile(path.join(copy, 'src', 'main.js'), 'utf8'), 'export {};');
  assert.equal((await fs.stat(path.join(copy, 'src', 'main.js'))).nlink, 1);
  for (const kept of ['runtime/package.json', 'libraries/ui/package.json']) assert.ok(await exists(path.join(copy, kept)), kept);
  for (const left of ['dist', 'build', '.vite', 'debug.log', '.env.local', 'keys', 'node_modules', 'libraries/ui/node_modules']) assert.equal(await exists(path.join(copy, left)), false, left);
  // The source is unchanged.
  assert.equal((await json(path.join(source, 'app.json'))).name, 'App');

  const again = await f.request('POST', '/api/projects/app/duplicate', { folder: 'new-app', name: 'New App' });
  assert.equal(again.status, 409);
  assert.match(again.json.error, /already exists/);
});

test('a link outside skipped folders refuses the duplicate and leaves nothing behind', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', 'app');
  await f.write(source, 'app.json', { name: 'App', kind: 'app', entry: 'www' });
  await f.write(source, 'www/index.html', '<p>app</p>');
  const outside = await f.write(f.root, 'outside/secret.txt', 'x');
  await fs.symlink(path.dirname(outside), path.join(source, 'www', 'linked'), 'junction');
  const response = await f.request('POST', '/api/projects/app/duplicate', { folder: 'copy', name: 'Copy' });
  assert.equal(response.status, 409);
  assert.equal(await exists(path.join(f.projects, 'projects', 'unsorted', 'copy')), false);
});

test('an embedded app duplicates into the workspace section of the same name; busy and archived sources are refused', async (t) => {
  const f = await fixture(t);
  await f.write(path.join(f.embedded, 'projects', 'core', 'demo'), 'xrb-project.json', { name: 'demo', kind: 'app', entry: 'www' });
  await f.write(path.join(f.embedded, 'projects', 'core', 'demo'), 'www/index.html', '<p>demo</p>');
  const response = await f.request('POST', '/api/projects/bundled%3Ademo/duplicate', { folder: 'my-demo', name: 'My demo' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const copy = path.join(f.projects, 'projects', 'core', 'my-demo');
  assert.equal((await json(path.join(copy, 'app.json'))).name, 'My demo');
  assert.ok(await exists(path.join(copy, 'www', 'index.html')));

  await f.write(path.join(f.projects, 'projects', 'archive', 'old'), 'app.json', { name: 'Old', kind: 'app', entry: 'www' });
  assert.equal((await f.request('POST', '/api/projects/archive/old/duplicate', { folder: 'old-copy', name: 'Old copy' })).status, 409);
  assert.equal((await f.request('POST', '/api/projects/my-demo/duplicate', { folder: 'bad folder', name: 'x' })).status, 400);

  f.projectPorts.assertProjectIdle = project => {
    if (project.id === 'my-demo') throw new HttpError(409, 'Project is running');
  };
  const busy = await f.request('POST', '/api/projects/my-demo/duplicate', { folder: 'busy-copy', name: 'Busy copy' });
  assert.equal(busy.status, 409);
  assert.match(busy.json.error, /running/);
  assert.equal(await exists(path.join(f.projects, 'projects', 'core', 'busy-copy')), false);
});

test('the duplicate manifest derives or clears per-app package identities', () => {
  const source: Manifest = {
    name: 'App', kind: 'app', platform: 'station', host: { recordHands: 'hands.json', args: ['--x'] },
    plugins: {
      station: { title: 'App', id: 'old-id', version: '2.0.0', lastPackaged: '1.9.0', slot: 'fixed-slot' },
      kiosk: { title: 'App', id: 'old', version: '1.0.0' },
      settings: { level: 3 },
    },
    publication: { publisher: 'local', slug: 'app' } as Manifest['publication'],
  };
  const fields = {
    station: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'id', label: 'ID', kind: 'text', required: true, fixed: true, deriveStyle: 'package', prefix: 'com.example.' },
      { key: 'slot', label: 'Slot', kind: 'text', required: false, fixed: true }],
    kiosk: [{ key: 'id', label: 'ID', kind: 'text', required: true }],
  } as const;
  const copy = duplicateManifest(source, 'New App 2', platform => (fields as any)[platform] ?? null);
  assert.deepEqual(copy.plugins!.station, { title: 'New App 2', id: 'com.example.new_app_2' });
  assert.deepEqual(copy.plugins!.kiosk, { title: 'App' });
  assert.deepEqual(copy.plugins!.settings, { level: 3 });
  assert.deepEqual(copy.host, { args: ['--x'] });
  assert.equal(copy.publication, undefined);
  assert.equal(copy.name, 'New App 2');
  assert.equal(source.plugins!.station.id, 'old-id');
});

test('review: without packager metadata the selected platform identity is still reset, never kept', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', 'source');
  await f.write(source, 'app.json', { name: 'Source', kind: 'app', entry: 'www', platform: 'station',
    plugins: { station: { title: 'Source', id: 'com.example.source', version: '2.0.0', lastPackaged: '1.9.0', channel: 'beta' }, tool: { level: 2 } } });
  await f.write(source, 'www/index.html', '<p>source</p>');
  const response = await f.request('POST', '/api/projects/source/duplicate', { folder: 'copy', name: 'Copy' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const manifest = await json(path.join(f.projects, 'projects', 'unsorted', 'copy', 'app.json'));
  assert.deepEqual(manifest.plugins.station, { title: 'Copy', channel: 'beta' });
  assert.deepEqual(manifest.plugins.tool, { level: 2 });
});

test('review: a re-derived package ID that another app already uses is made unique', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', '123');
  const fields: IdentityField[] = [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'id', label: 'ID', kind: 'text', required: true, fixed: true, deriveStyle: 'package', prefix: 'com.example.' }];
  f.projectPorts.getPackagers = () => stationPackagers(f.projects, fields);
  await f.write(source, 'app.json', { name: '123', kind: 'app', entry: 'www', platform: 'station', plugins: { station: { title: '123', id: 'com.example.app_123' } } });
  await f.write(source, 'www/index.html', '<p>123</p>');
  const response = await f.request('POST', '/api/projects/123/duplicate', { folder: 'app-123', name: 'App 123' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const manifest = await json(path.join(f.projects, 'projects', 'unsorted', 'app-123', 'app.json'));
  assert.deepEqual(manifest.plugins.station, { title: 'App 123', id: 'com.example.app_123_2' });
});

test('review: authored config, third-party and archive files are kept; a build-backed app drops its declared output only', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', 'built');
  await f.write(source, 'app.json', { name: 'Built', kind: 'app', entry: 'web-output', scripts: { build: 'build' } });
  await f.write(source, 'package.json', { name: 'built', private: true });
  await f.write(source, 'src/main.js', "import settings from '../config/settings.json';");
  await f.write(source, 'config/settings.json', '{}');
  await f.write(source, 'third_party/lib/index.js', 'export {};');
  await f.write(source, 'public/assets.zip', 'zip');
  await f.write(source, 'src/build/helpers.js', 'export {};');
  await f.write(source, 'pnpm-lock.yaml', 'lockfileVersion: 9');
  await f.write(source, 'web-output/index.html', '<p>generated</p>');
  await f.write(source, 'config/plugins/station/signing/key.json', '{}');
  const response = await f.request('POST', '/api/projects/built/duplicate', { folder: 'built-copy', name: 'Built copy' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const copy = path.join(f.projects, 'projects', 'unsorted', 'built-copy');
  for (const kept of ['config/settings.json', 'third_party/lib/index.js', 'public/assets.zip', 'src/build/helpers.js', 'pnpm-lock.yaml']) assert.ok(await exists(path.join(copy, kept)), kept);
  for (const left of ['web-output', 'config/plugins/station/signing']) assert.equal(await exists(path.join(copy, left)), false, left);

  // An app without a build script serves its entry as authored content: it is kept.
  const plain = path.join(f.projects, 'projects', 'unsorted', 'plain');
  await f.write(plain, 'app.json', { name: 'Plain', kind: 'app', entry: 'web-output' });
  await f.write(plain, 'web-output/index.html', '<p>authored</p>');
  assert.equal((await f.request('POST', '/api/projects/plain/duplicate', { folder: 'plain-copy', name: 'Plain copy' })).status, 201);
  assert.ok(await exists(path.join(f.projects, 'projects', 'unsorted', 'plain-copy', 'web-output', 'index.html')));
});

test('review 9: an ID a build derives from the title, with none stored, is reserved like a stored one', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', '123');
  const fields: IdentityField[] = [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'id', label: 'ID', kind: 'text', required: true, fixed: true, deriveStyle: 'package', prefix: 'com.example.' }];
  f.projectPorts.getPackagers = () => stationPackagers(f.projects, fields);
  // No stored ID: the source's build would use com.example.app_123.
  await f.write(source, 'app.json', { name: '123', kind: 'app', entry: 'www', platform: 'station', plugins: { station: { title: '123' } } });
  await f.write(source, 'www/index.html', '<p>123</p>');
  const response = await f.request('POST', '/api/projects/123/duplicate', { folder: 'app-123', name: 'App 123' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const manifest = await json(path.join(f.projects, 'projects', 'unsorted', 'app-123', 'app.json'));
  assert.deepEqual(manifest.plugins.station, { title: 'App 123', id: 'com.example.app_123_2' });
});

test('review 9: an unselected platform with no packager here and no history still loses its retained ID; other settings stay', async (t) => {
  const f = await fixture(t), source = path.join(f.projects, 'projects', 'unsorted', 'source');
  await f.write(source, 'app.json', { name: 'Source', kind: 'app', entry: 'www', platform: 'desktop',
    plugins: { station: { title: 'Source', id: 'com.example.source', version: '0.1.0', channel: 'beta' }, tool: { level: 2 } } });
  await f.write(source, 'www/index.html', '<p>source</p>');
  const response = await f.request('POST', '/api/projects/source/duplicate', { folder: 'copy', name: 'Copy' });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const manifest = await json(path.join(f.projects, 'projects', 'unsorted', 'copy', 'app.json'));
  assert.deepEqual(manifest.plugins.station, { title: 'Copy', channel: 'beta' });
  assert.deepEqual(manifest.plugins.tool, { level: 2 }, 'a section without an identity is left as it was');
});
