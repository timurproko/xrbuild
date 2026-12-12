import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageEmbedded, withPackageEmbed, packagePublicationReady } from '../ui/package-embed.js';
import { checkPublishedAddress, packagePublication, withoutObsoleteEmbed } from '../src/package-embed.ts';

test('online packages require the selected published route on every platform', async () => {
  const publication = { publisher: 'web', id: 'id', slug: 'sample' };
  let status: any = { state: 'unpublished' };
  const publisher: any = { name: 'web', origin: 'https://example.test', routePrefix: 'apps', status: async () => status };
  const publishers = { found: [{ dir: '', publisher }], problems: [] };
  for (const platform of ['desktop-package', 'station']) {
    const m: any = { kind: 'app', name: 'Sample', publication, plugins: { [platform]: { embed: 'false' } } };
    await assert.rejects(packagePublication(m, platform, publishers), /Publish the app first/);
    assert.equal(packagePublicationReady({ manifest: m, publication: { status } }), false);
    status = { state: 'published', deployedSlug: 'other' };
    await assert.rejects(packagePublication(m, platform, publishers), /Publish the app first/);
    status = { state: 'published', deployedSlug: 'sample' };
    assert.deepEqual(await packagePublication(m, platform, publishers), { embed: false, launchUrl: 'https://example.test/apps/sample/', publication: { publisher: 'web', id: 'id' } });
    assert.equal(packagePublicationReady({ manifest: m, publicationDestinations: { web: { status } } }), true);
    assert.deepEqual(await packagePublication(withPackageEmbed(m, platform, true), platform, { found: [], problems: [] }), { embed: true });
    await assert.rejects(packagePublication({ ...m, publication: undefined }, platform, publishers), /Publish the app first/);
    status = { state: 'unpublished' };
  }
});

test('online mesh Build checks the real final address without inheriting redirect authority', async () => {
  const selected = 'https://publisher.test/apps/sample/?mode=live#scene';
  const calls: string[] = [];
  const stable = (async (url, options) => {
    calls.push(String(url));
    assert.equal(options?.redirect, 'manual'); assert.equal(options?.credentials, 'omit');
    assert.equal(options?.cache, 'no-store'); assert.ok(options?.signal);
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  await checkPublishedAddress(selected, stable); assert.deepEqual(calls, [selected]);
  for (const final of ['/apps/sample/index.html', '/other-app/', 'https://cdn.test/apps/sample/']) {
    let hops = 0;
    await assert.rejects(checkPublishedAddress(selected, (async () => ++hops === 1
      ? new Response(null, { status: 302, headers: { location: final } })
      : new Response(null, { status: 200 })) as typeof fetch), /redirects to .*Update the publisher.*exact frozen address/);
    assert.equal(hops, 2);
  }
  for (const location of ['http://publisher.test/apps/sample/', 'https://user:private@publisher.test/apps/sample/']) {
    let hops = 0;
    await assert.rejects(checkPublishedAddress(selected, (async () => {
      ++hops; return new Response(null, { status: 301, headers: { location } });
    }) as typeof fetch), /HTTPS address without credentials/);
    assert.equal(hops, 1, 'unsafe redirects are never fetched');
  }
  let hops = 0;
  await assert.rejects(checkPublishedAddress(selected, (async () => { ++hops; return new Response(null, { status: 307, headers: { location: selected } }); }) as typeof fetch), /too many redirects/);
  assert.equal(hops, 6);
  await assert.rejects(checkPublishedAddress(selected, (async () => new Response(null, { status: 503 })) as typeof fetch), /HTTP 503.*retry Build/);
  await assert.rejects(checkPublishedAddress(selected, (async () => { throw new Error('certificate validation failed'); }) as typeof fetch), /certificate validation failed/);
  const controller = new AbortController(); controller.abort(new Error('Build cancelled'));
  await assert.rejects(checkPublishedAddress(selected, stable, controller.signal), /Build cancelled/);
});

test('Embed defaults on and persists independently per platform without changing identity', () => {
  let manifest: any = { name: 'Sample', plugins: { headset: { id: 'com.example.sample', version: '1.0.0' } } };
  for (const platform of ['desktop-package', 'station', 'headset']) assert.equal(packageEmbedded(manifest, platform), true);
  manifest = withPackageEmbed(manifest, 'headset', false);
  const saved = JSON.parse(JSON.stringify(manifest));
  assert.equal(packageEmbedded(saved, 'headset'), false);
  assert.equal(packageEmbedded(saved, 'station'), true);
  assert.equal(packageEmbedded(saved, 'desktop-package'), true);
  const restored = withPackageEmbed(saved, 'headset', true);
  assert.deepEqual(restored.plugins.headset, { id: 'com.example.sample', version: '1.0.0' });
  assert.equal(saved.plugins.headset.embed, 'false', 'updates never mutate the previous manifest');
});

test('a published-only platform ignores every stored Embedded value and always needs the live HTTPS route', async () => {
  const publication = { publisher: 'web', id: 'id', slug: 'sample' };
  let status: any = { state: 'unpublished' };
  const publisher: any = { name: 'web', origin: 'https://example.test', routePrefix: 'apps', status: async () => status };
  const publishers = { found: [{ dir: '', publisher }], problems: [] };
  // Absent (the old implicit default), the old string spellings, and an unexpected value: none selects a local package.
  for (const settings of [{}, { embed: 'true' }, { embed: 'false' }, { embed: true }]) {
    const m: any = { kind: 'app', name: 'Sample', publication, plugins: { headset: { id: 'com.example.sample', ...settings } } };
    const before = JSON.stringify(m);
    status = { state: 'unpublished' };
    await assert.rejects(packagePublication(m, 'headset', publishers, 'published'), /Publish the app first/);
    await assert.rejects(packagePublication(m, 'headset', { found: [], problems: [] }, 'published'), /Publish the app first/);
    status = { state: 'published', deployedSlug: 'sample' };
    assert.deepEqual(await packagePublication(m, 'headset', publishers, 'published'),
      { embed: false, content: 'published', launchUrl: 'https://example.test/apps/sample/', publication: { publisher: 'web', id: 'id' } });
    assert.equal(JSON.stringify(m), before, 'reading never rewrites the stored choice');
  }
  const local: any = { ...publisher, origin: 'http://localhost:4000' };
  status = { state: 'published', deployedSlug: 'sample' };
  await assert.rejects(packagePublication({ kind: 'app', name: 'Sample', publication, plugins: {} } as any, 'headset', { found: [{ dir: '', publisher: local }], problems: [] }, 'published'), /HTTPS/);
});

test('an explicit save drops only the obsolete Embedded choice of published-only platforms', () => {
  const manifest: any = { name: 'Sample', run: { keep: true }, plugins: { headset: { id: 'com.example.sample', version: '1.0.0', embed: 'false', other: 'x' }, station: { embed: 'false' } } };
  const before = JSON.stringify(manifest);
  const saved: any = withoutObsoleteEmbed(manifest, ['headset']);
  assert.deepEqual(saved.plugins.headset, { id: 'com.example.sample', version: '1.0.0', other: 'x' });
  assert.deepEqual(saved.plugins.station, { embed: 'false' }, 'other platforms keep their Embed choice');
  assert.deepEqual(saved.run, { keep: true });
  assert.equal(JSON.stringify(manifest), before, 'the previous manifest is not mutated');
  const clean: any = { name: 'Sample', plugins: { headset: { id: 'com.example.sample' } } };
  assert.equal(withoutObsoleteEmbed(clean, ['headset']), clean, 'nothing to drop returns the same manifest');
  assert.equal(withoutObsoleteEmbed({ name: 'Sample' } as any, ['headset']).plugins, undefined);
});

test('an old stored Headset Embed choice never reaches either target contract inside the package identity', async () => {
  const fs = await import('node:fs/promises'), path = await import('node:path'), os = await import('node:os');
  const { Panel } = await import('../src/panel.ts'), { EventHub } = await import('../src/http.ts'), { discoverAll } = await import('../src/projects.ts');
  const repo = path.resolve(import.meta.dirname, '../../..');
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'headset-identity-'));
  const file = path.join(root, 'projects/Apps/demo/app.json');
  await fs.mkdir(path.join(path.dirname(file), 'dist'), { recursive: true });
  await fs.writeFile(path.join(path.dirname(file), 'dist/index.html'), '<html><title>demo</title></html>');
  const manifest = { name: 'Demo', kind: 'app', entry: 'dist', target: 'webxr', platform: 'headset',
    plugins: { headset: { id: 'com.example.review', version: '1.0.0', title: 'Demo', embed: 'true', keep: 'yes' } },
    publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'demo' } };
  await fs.writeFile(file, JSON.stringify(manifest));
  const original = await fs.readFile(file, 'utf8');
  const panel = new Panel(repo, root, new EventHub());
  try {
    await panel.loadPackagers();
    const found = panel.packagers.found.find(entry => entry.packager.name === 'headset')!;
    assert.equal(found.packager.content, 'published', 'the real discovered Headset policy');
    panel.publishers = { found: [{ dir: root, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', status: async () => ({ state: 'published', deployedSlug: 'demo' }) } as any }], problems: [] };
    const project = (await discoverAll(root)).find(entry => entry.id === 'demo')!;
    // Publication freshness has its own tests (headset-publication.test.ts); here the live page counts as current.
    panel.packagePublicationState = async () => ({ state: 'current', launchUrl: 'https://example.test/apps/demo/', publication: { publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111' }, token: { kind: 'legacy', publishedMs: 1 }, inputs: 'fixed' }) as any;
    const real = found.packager;
    // Modern (needs.built) and previous (no needs) target contracts: both stop at the target, before any native tool.
    for (const [contract, contractShape] of [
      ['modern', { needs: { built: true }, prepare: undefined, prepareBuild: undefined, artifact: undefined }],
      ['legacy', { needs: undefined, prepare: undefined, prepareBuild: undefined, artifact: undefined }],
    ] as const) {
      let captured: any;
      found.packager = { ...real, ...contractShape, setupStatus: async () => ({ state: 'ready' }), build: async (input: any) => { captured = input; throw new Error('captured target boundary'); } } as any;
      const job = await panel.jobs.wait(await panel.packageBuild(project, { embed: true } as any));
      assert.equal(job.state, 'failed'); assert.match(job.error ?? '', /captured target boundary/, contract);
      // The modern contract hands the target its project input; the previous one the staged options.
      const delivered = contract === 'modern' ? captured.project : captured;
      assert.equal(Object.hasOwn(delivered, 'embed'), false, `${contract}: no top-level Embedded member`);
      assert.equal(Object.hasOwn(delivered.identity, 'embed'), false, `${contract}: no Embedded choice inside the identity`);
      assert.equal(delivered.identity.keep, 'yes', `${contract}: unrelated settings stay`);
      assert.equal(delivered.identity.id, 'com.example.review');
      assert.equal(delivered.launchUrl, 'https://example.test/apps/demo/');
    }
    assert.equal(await fs.readFile(file, 'utf8'), original, 'reading and building never rewrite stored settings');
  } finally { await panel.dispose(); await fs.rm(root, { recursive: true, force: true }); }
});
