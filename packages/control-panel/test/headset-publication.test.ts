// Headset publication freshness: a published-only package needs the live page to be the app as it is now.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject, saveManifest, type Manifest } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { headsetInputIdentity, publicationMessages, RECEIPT_DIR } from '../src/headset-publication.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const ID = '11111111-1111-4111-8111-111111111111';
const TEXT = publicationMessages('Headset');

async function fixture(t: test.TestContext, origin = 'https://example.test') {
  const root = await fs.realpath(await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'headset-pub-')));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), projects = path.join(workspace, 'projects');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'packages/runtime/package.json'), { name: '@app/runtime', version: '1.0.0' });
  await write(path.join(core, 'packages/runtime/src/index.ts'), 'export const runtime = 1;');
  const dir = path.join(projects, 'Apps/glasses');
  const manifest = { name: 'Glasses', kind: 'app', entry: 'dist', target: 'webxr', platform: 'headset', headset: { handRay: true },
    plugins: { headset: { id: 'com.example.glasses', version: '0.2.0' } }, publication: { enabled: true, publisher: 'fixture', id: ID, slug: 'glasses' } };
  await write(path.join(dir, 'xrb-project.json'), manifest);
  await write(path.join(dir, 'src/main.js'), 'export const app = 1;');
  await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>glasses</body></html>');
  await write(path.join(projects, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
  const port = await freePort(), server = createServer({ repo: core, workspace, port });
  const pub = { status: { state: 'unpublished', selectedUrl: '' } as any, publishes: 0, fail: false, catalog: null as any, published: '' };
  const publisher: any = { name: 'fixture', origin, routePrefix: 'apps', validate: () => [], status: async () => pub.status,
    async publish(input: { app: string }) {
      if (pub.fail) throw new Error('publisher refused');
      pub.published = await fs.readFile(path.join(input.app, 'index.html'), 'utf8');
      pub.publishes++; pub.status = { state: 'published', selectedUrl: `${origin}/apps/glasses/`, deployedSlug: 'glasses', publishedMs: 1000 + pub.publishes }; return {};
    }, async unpublish() { return {}; } };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  const built: Array<Record<string, unknown>> = [];
  const hooks = { duringBuild: async () => {} };
  const packager: any = { name: 'headset', label: 'Headset', target: 'webxr', content: 'published', validate: () => [],
    identityFields: [{ key: 'id', label: 'Package ID', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    async build(o: any) {
      await hooks.duringBuild();
      await fs.mkdir(o.out, { recursive: true }); const file = path.join(o.out, `${o.identity.id}-${o.identity.version}.apk`);
      const record = { embed: Object.hasOwn(o, 'embed') ? o.embed : 'absent', launchUrl: o.launchUrl, headsetInputs: o.headsetInputs, mapping: o.controllerMapping ?? null };
      built.push(record); await fs.writeFile(file, JSON.stringify(record)); return { file, sizeBytes: (await fs.stat(file)).size };
    } };
  server.panel.packagers = { found: [{ dir: workspace, packager, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } } as any], problems: [] };
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  const project = async () => (await readProject(dir, 'glasses', 'Apps'))!;
  await writeBuildReceipt(workspace, 'glasses', (await project()).manifestMtimeMs, path.join(dir, 'dist'));
  const receipts = path.join(workspace, RECEIPT_DIR);
  const snapshot = async () => {
    const names = await fs.readdir(receipts).catch(() => [] as string[]);
    return Object.fromEntries(await Promise.all(names.map(async name => [name, await fs.readFile(path.join(receipts, name), 'utf8')])));
  };
  const status = async (body: unknown = {}) => {
    const r = await fetch(new URL("/api/projects/glasses/package-publication-status", server.url), { method: 'POST', headers: { 'content-type': 'application/json', Origin: server.url.replace(/\/$/, '') }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() as { state: string; reason?: string; error?: string } };
  };
  const publish = async (body: Record<string, unknown> = {}) => server.panel.jobs.wait(await server.panel.publish(await project(), body));
  t.after(async () => { await server.close(); await fs.rm(root, { recursive: true, force: true }); });
  return { root, core, workspace, projects, dir, write, server, panel: server.panel, pub, publisher, packager, built, hooks, project, snapshot, status, publish, receipts, manifest };
}

test('the input identity follows app source, locks, runtime, metadata, Run values and mapping bindings, not package identity', async t => {
  const f = await fixture(t);
  const p = await f.project(), m = p.manifest!;
  const mapping = { mapping: { left: { trigger: 'select' } }, schema: { id: 'map-1', name: 'Map', revision: 'r1' } } as any;
  const effective = { headsetInputs: { hands: true, controllers: true, handRay: true, controllerModels: 'realistic' as const }, controllerMapping: mapping };
  const identity = (manifest: Manifest = m, eff = effective) => headsetInputIdentity(f.core, f.projects, p, manifest, eff);
  const base = await identity();
  const differs = async (why: string, change: () => Promise<unknown>, undo: () => Promise<unknown>) => {
    await change(); assert.notEqual(await identity(), base, why); await undo(); assert.equal(await identity(), base, `${why}: undone`);
  };
  await differs('app source', () => f.write(path.join(f.dir, 'src/main.js'), 'export const app = 2;'), () => f.write(path.join(f.dir, 'src/main.js'), 'export const app = 1;'));
  await differs('a new hidden source file', () => f.write(path.join(f.dir, '.hidden/x.js'), '1'), () => fs.rm(path.join(f.dir, '.hidden'), { recursive: true }));
  await differs('the dependency lock', () => f.write(path.join(f.projects, 'pnpm-lock.yaml'), 'lockfileVersion: 9.1\n'), () => f.write(path.join(f.projects, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n'));
  await differs('runtime bytes', () => f.write(path.join(f.core, 'packages/runtime/src/index.ts'), 'export const runtime = 2;'), () => f.write(path.join(f.core, 'packages/runtime/src/index.ts'), 'export const runtime = 1;'));
  await differs('static published output', () => f.write(path.join(f.dir, 'dist/extra.js'), '1'), () => fs.rm(path.join(f.dir, 'dist/extra.js')));
  assert.notEqual(await identity({ ...m, name: 'Other' }), base, 'publication-relevant metadata');
  assert.notEqual(await identity(m, { ...effective, headsetInputs: { ...effective.headsetInputs, handRay: false } }), base, 'effective Run value');
  assert.notEqual(await identity(m, { ...effective, controllerMapping: { ...mapping, mapping: { left: { trigger: 'menu' } } } }), base, 'binding change under the same mapping ID');
  assert.notEqual(await identity(m, { ...effective, controllerMapping: { ...mapping, schema: { ...mapping.schema, revision: 'r2' } } }), base, 'mapping revision');
  // Package-only identity, the obsolete Embed choice, the selected platform and the stored (non-effective) Run values don't count.
  assert.equal(await identity({ ...m, plugins: { headset: { id: 'com.example.other', title: 'T', version: '9.9.9', embed: 'false', lastPackaged: '0.2.0' } } }), base);
  assert.equal(await identity({ ...m, platform: '', headset: { handRay: false }, platformSettings: { 'webxr:headset': {} } } as Manifest), base);
  assert.equal(await identity(m, { ...effective, controllerMapping: { ...mapping, schema: { ...mapping.schema, name: mapping.schema.name } } }), base);
  // The manifest file itself, installs and generated caches are not inputs (the saved version bumps after every package).
  await f.write(path.join(f.dir, 'xrb-project.json'), { ...f.manifest, plugins: { headset: { id: 'com.example.glasses', version: '0.3.0', lastPackaged: '0.2.0' } } });
  await f.write(path.join(f.dir, 'node_modules/dep/index.js'), 'x'); await f.write(path.join(f.dir, '.vite/cache'), 'x'); await f.write(path.join(f.dir, '.npmrc'), 'registry=https://example.test');
  assert.equal(await identity(), base);
});

test('publish records the live deployment; status reads never write; the three states and Build admission follow it', async t => {
  const f = await fixture(t);
  assert.deepEqual((await f.status()).body, { state: 'unpublished', reason: TEXT.unpublished });
  await assert.rejects(f.panel.packageBuild(await f.project(), {}), (e: any) => e.status === 409 && e.message === TEXT.unpublished);
  const done = await f.publish();
  assert.equal(done.state, 'done', done.error ?? '');
  assert.match(f.pub.published, /glasses/);
  const recorded = await f.snapshot();
  assert.equal(Object.keys(recorded).length, 1, 'one record per project and route');
  assert.equal(Object.keys(recorded)[0]!.includes('glasses'), false, 'named by a hash, never the slug or a path');
  for (let i = 0; i < 3; i++) assert.deepEqual((await f.status()).body, { state: 'current' });
  const pageRun = { run: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: true, controllerModels: 'realistic' } } };
  assert.deepEqual((await f.status(pageRun)).body, { state: 'current' }, 'the page\'s Custom values equal to the saved ones');
  assert.deepEqual(await f.snapshot(), recorded, 'status reads never write');
  // Changed since publishing: app source; then back to the published bytes is current again.
  await f.write(path.join(f.dir, 'src/main.js'), 'export const app = 2;');
  assert.deepEqual((await f.status()).body, { state: 'changed', reason: TEXT.changed });
  await assert.rejects(f.panel.packageBuild(await f.project(), {}), (e: any) => e.status === 409 && e.message === TEXT.changed && e.details?.publication === 'changed');
  await assert.rejects(fs.access(path.join(f.workspace, 'builds/headset')), 'a refused Build stages and writes nothing');
  await f.write(path.join(f.dir, 'src/main.js'), 'export const app = 1;');
  // A package-only change (the Build version) keeps the publication current, and Build packages the live HTTPS page.
  const p = await f.project();
  await saveManifest(p.dir, { ...p.manifest!, plugins: { headset: { id: 'com.example.glasses', version: '0.4.0', embed: 'false' } } }, p.manifestMtimeMs);
  assert.deepEqual((await f.status()).body, { state: 'current' });
  const job = await f.panel.jobs.wait(await f.panel.packageBuild(await f.project(), {}));
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(f.built.at(-1)!.embed, 'absent'); assert.equal(f.built.at(-1)!.launchUrl, 'https://example.test/apps/glasses/');
  assert.deepEqual((await f.status()).body, { state: 'current' }, 'the version bump after packaging is not an app change');
  // Someone published again elsewhere (a different deployment): this workspace has no evidence for it.
  f.pub.status = { ...f.pub.status, publishedMs: 5 };
  assert.deepEqual((await f.status()).body, { state: 'changed', reason: TEXT.changed });
  // A legacy deployment without a deployment time can't be verified: same message, never silently current.
  f.pub.status = { state: 'published', selectedUrl: '', deployedSlug: 'glasses' };
  assert.deepEqual((await f.status()).body, { state: 'changed', reason: TEXT.changed });
  for (const [status, state] of [[{ state: 'pending' }, 'pending'], [{ state: 'checking' }, 'pending'], [{ state: 'failed', error: 'x' }, 'unavailable'], [{ state: 'unavailable' }, 'unavailable'], [{ state: 'published', deployedSlug: 'other' }, 'unpublished']] as const) {
    f.pub.status = { selectedUrl: '', ...status };
    assert.equal((await f.status()).body.state, state, JSON.stringify(status));
  }
  f.publisher.status = async () => { throw new Error('offline'); };
  assert.equal((await f.status()).body.state, 'unavailable');
  assert.deepEqual(await f.snapshot(), recorded, 'none of these reads wrote');
});

test('a release becomes current when it goes live, without a second publish; failures and races keep earlier evidence', async t => {
  const f = await fixture(t);
  f.pub.catalog = { revision: 'r0', releases: [], requestedReleaseId: null, liveReleaseId: null, legacyLive: false };
  f.publisher.releases = {
    catalog: async () => f.pub.catalog,
    async publish(input: { app: string; version: string }) {
      if (f.pub.fail) throw new Error('publisher refused');
      f.pub.publishes++; f.pub.published = await fs.readFile(path.join(input.app, 'index.html'), 'utf8');
      const releaseId = `release-${f.pub.publishes}`;
      f.pub.catalog = { revision: `r${f.pub.publishes}`, releases: [...f.pub.catalog.releases, { releaseId, version: input.version, digest: 'a'.repeat(64), createdMs: f.pub.publishes }], requestedReleaseId: releaseId, liveReleaseId: f.pub.catalog.liveReleaseId, legacyLive: false };
      f.pub.status = { state: 'pending', selectedUrl: '' };
      return { releaseId, version: input.version };
    },
    async activate() { throw new Error('unused'); }, async delete() { throw new Error('unused'); },
  };
  assert.equal((await f.publish({ version: '1.0.0', expectedRevision: 'r0' })).state, 'done');
  const recorded = await f.snapshot();
  assert.equal(Object.keys(recorded).length, 1, 'a release is recorded by its ID while it deploys');
  assert.equal((await f.status()).body.state, 'pending', 'a deploying publisher shows the pending state');
  f.pub.status = { state: 'published', selectedUrl: '', deployedSlug: 'glasses' };
  assert.equal((await f.status()).body.state, 'pending', 'requested but not live cannot enable Build');
  f.pub.catalog = { ...f.pub.catalog, liveReleaseId: 'release-1' };
  assert.deepEqual((await f.status()).body, { state: 'current' }, 'live now, without a second Publish');
  assert.deepEqual(await f.snapshot(), recorded, 'and without a read-time write');
  // A failed publish keeps the last successful record.
  f.pub.fail = true;
  assert.equal((await f.publish({ version: '1.0.1', expectedRevision: 'r1' })).state, 'failed');
  assert.deepEqual(await f.snapshot(), recorded);
  assert.deepEqual((await f.status()).body, { state: 'current' });
  // An app change while a publish runs is not recorded as current.
  f.pub.fail = false;
  const original = f.publisher.releases.publish;
  f.publisher.releases.publish = async (input: any) => { await f.write(path.join(f.dir, 'src/main.js'), 'export const app = 3;'); return original(input); };
  const raced = await f.publish({ version: '1.0.1', expectedRevision: 'r1' });
  assert.equal(raced.state, 'done');
  assert.ok(raced.lines.some((line: string) => /changed while it was being published/.test(line)));
  f.pub.catalog = { ...f.pub.catalog, liveReleaseId: 'release-2' }; f.pub.status = { state: 'published', selectedUrl: '', deployedSlug: 'glasses' };
  assert.deepEqual((await f.status()).body, { state: 'changed', reason: TEXT.changed });
  // A malformed record fails closed with guidance and is kept.
  const [name] = Object.keys(recorded);
  await fs.writeFile(path.join(f.receipts, name!), '{broken');
  const broken = (await f.status()).body;
  assert.equal(broken.state, 'unavailable'); assert.match(broken.reason!, /unreadable\. Move it aside to keep it, then publish again/);
  assert.equal(await fs.readFile(path.join(f.receipts, name!), 'utf8'), '{broken', 'never silently deleted');
  // A different selected route is a different publication.
  await fs.writeFile(path.join(f.receipts, name!), recorded[name!]!);
  f.pub.catalog = { ...f.pub.catalog, liveReleaseId: 'release-1' };
  await f.write(path.join(f.dir, 'src/main.js'), 'export const app = 1;');
  assert.deepEqual((await f.status()).body, { state: 'current' });
  const p = await f.project();
  await saveManifest(p.dir, { ...p.manifest!, publication: { ...p.manifest!.publication!, slug: 'glasses-two' } }, p.manifestMtimeMs);
  assert.equal((await f.status()).body.state, 'unpublished', 'not live at the newly selected route');
  f.pub.status = { state: 'published', selectedUrl: '', deployedSlug: 'glasses-two' };
  assert.deepEqual((await f.status()).body, { state: 'changed', reason: TEXT.changed }, 'nothing recorded for the new route');
});

test('the status request accepts only the Build request\'s Run choice, starts nothing and cannot be told it is current', async t => {
  const f = await fixture(t);
  for (const body of [{ launchUrl: 'https://evil.test/' }, { state: 'current' }, { current: true }, [], { runPreset: 7 }])
    assert.equal((await f.status(body)).status, 400, JSON.stringify(body));
  assert.equal((await f.status({ runPreset: 'missing-preset' })).status, 409);
  const fallback = await f.status({ runPreset: 'missing-preset', run: { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: false, controllerModels: 'realistic' } } });
  assert.equal(fallback.body.state, 'unpublished', JSON.stringify(fallback));
  const page = await f.status({ run: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } } });
  assert.equal(page.body.state, 'unpublished', `the page's own Custom request: ${JSON.stringify(page)}`);
  assert.equal(f.panel.jobs.list().length, 0, 'no job was started');
  await assert.rejects(fs.access(path.join(f.workspace, RECEIPT_DIR)), 'no record was written');
  await assert.rejects(fs.access(path.join(f.workspace, 'builds')));
});

test('a publisher without HTTPS cannot enable Headset Build', async t => {
  const f = await fixture(t, 'http://localhost:4000');
  assert.equal((await f.publish()).state, 'done');
  const body = (await f.status()).body;
  assert.equal(body.state, 'unavailable'); assert.match(body.reason!, /HTTPS publication/);
  await assert.rejects(f.panel.packageBuild(await f.project(), {}), /HTTPS publication/);
});

test('a publication change during packaging fails that Build, removes only its own package and keeps earlier ones', async t => {
  const f = await fixture(t);
  assert.equal((await f.publish()).state, 'done');
  const earlier = path.join(f.workspace, 'builds/headset/0.1.0/com.example.glasses-0.1.0.apk');
  await f.write(earlier, 'earlier package');
  // Another deployment replaces the live page while this package is being made.
  f.hooks.duringBuild = async () => { f.pub.status = { ...f.pub.status, publishedMs: 77 }; };
  const job = await f.panel.jobs.wait(await f.panel.packageBuild(await f.project(), {}));
  assert.equal(job.state, 'failed');
  assert.match(job.error ?? '', /App changed since publishing.*after packaging/);
  await assert.rejects(fs.access(path.join(f.workspace, 'builds/headset/0.2.0/com.example.glasses-0.2.0.apk')));
  assert.equal(await fs.readFile(earlier, 'utf8'), 'earlier package');
  assert.equal((await f.project()).manifest!.plugins!.headset!.version, '0.2.0', 'the failed Build does not raise the version');
});
