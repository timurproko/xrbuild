import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { appVersionDocument } from '../src/publication.ts';
import { getAppVersion } from '../../runtime/src/host.ts';
// @ts-expect-error The bundled Azure publisher and its in-memory test storage are plain JavaScript modules.
import { createAzurePublisher } from '../../../embedded/plugins/publisher-azure/src/publisher.mjs';
// @ts-expect-error As above.
import { memoryStorage, publicSite, WEB } from '../../../embedded/plugins/publisher-azure/test/fakes.mjs';

const freePort = async () => {
  const probe = http.createServer(); await new Promise<void>(r => probe.listen(0, '127.0.0.1', r));
  const port = (probe.address() as { port: number }).port; await new Promise<void>(r => probe.close(() => r()));
  return port;
};
const stamped = (html: string) => /<meta name="app-version" content="([^"]*)">/.exec(html)?.[1];
/** What `getAppVersion()` gives on a served page in a plain browser: no host, the page's own `<meta>`. */
function pageVersion(html: string): string | undefined {
  const g = globalThis as typeof globalThis & Record<string, unknown>, original = g.document;
  g.document = { querySelector: (selector: string) => selector === 'meta[name="app-version"]' && stamped(html) !== undefined ? { getAttribute: () => stamped(html)! } : null };
  try { return getAppVersion(); } finally { if (original === undefined) delete g.document; else g.document = original; }
}

test('the stamp replaces any app-version meta and goes first in the head', () => {
  assert.equal(appVersionDocument('<!doctype html><html><head><title>A</title></head><body></body></html>', '0.1.1'), '<!doctype html><html><head><meta name="app-version" content="0.1.1"><title>A</title></head><body></body></html>');
  assert.equal(appVersionDocument('<!doctype html>\n<head>\n  <meta name="app-version" content="9.9.9">\n  <META NAME=\'app-version\' CONTENT=\'old\' />\n<meta name="app-version-note" content="kept">\n</head>', '0.2.0'),
    '<!doctype html>\n<head><meta name="app-version" content="0.2.0">\n<meta name="app-version-note" content="kept">\n</head>', 'every older stamp goes, a similar name stays');
  assert.equal(appVersionDocument('<!doctype html><title>A</title>', '1.0.0'), '<!doctype html><meta name="app-version" content="1.0.0"><title>A</title>', 'without a head: after the doctype');
  assert.equal(appVersionDocument('<p>bare</p>', '1.0.0'), '<meta name="app-version" content="1.0.0"><p>bare</p>');
  assert.throws(() => appVersionDocument('<p></p>', '1.0"><script>'), /three-part/, 'only a release version is ever written');
});

// Through the bundled Localhost publisher on a free port, with the panel's real publication staging: each versioned
// publish serves its own version, activating an older release serves that release's version, and the bytes the panel
// hands a versioned publisher are what the Azure publisher retains. A legacy publisher gets no stamp.
test('each published release reports its own version; activation serves the activated release; legacy publishes carry none', { timeout: 120000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../..'), artifacts = process.env.XRB_TEST_ROOT ?? path.join(root, '.artifacts');
  await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'app-version-'));
  const app = async (slug: string, publisher: string, id: string, staleStamp: boolean) => {
    const dir = path.join(workspace, 'projects/Apps', slug);
    await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: slug, kind: 'app', entry: 'dist', target: 'webxr', publication: { enabled: true, publisher, id, slug } }));
    // The versioned app's source already carries a stale stamp: the published page must report the release, not this.
    await fs.writeFile(path.join(dir, 'dist/index.html'), `<!doctype html><html><head>${staleStamp ? '<meta name="app-version" content="9.9.9">' : ''}<title>App</title></head><body><p id="app">App</p></body></html>`);
  };
  await app('sample', 'local-test', '77777777-7777-4777-8777-777777777777', true);
  await app('legacy', 'legacy-fixture', '88888888-8888-4888-8888-888888888888', false);
  // A legacy (unversioned) publisher that keeps the page it was handed.
  const legacyDir = path.join(workspace, 'plugins/legacy');
  await fs.mkdir(legacyDir, { recursive: true });
  await fs.writeFile(path.join(legacyDir, 'xrb-plugin.json'), JSON.stringify({ title: 'Legacy', type: 'publisher', version: '0.1.0' }));
  await fs.writeFile(path.join(legacyDir, 'package.json'), JSON.stringify({ name: 'legacy', xrBuild: { publisher: './publisher.mjs' } }));
  await fs.writeFile(path.join(legacyDir, 'publisher.mjs'), `import fs from 'node:fs/promises'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
export const publisher={name:'legacy-fixture',origin:'https://legacy.example.test',routePrefix:'apps',validate(){return []},async status(p){return {state:'unpublished',selectedUrl:'https://legacy.example.test/apps/'+p.slug+'/'}},
 async publish(o){await fs.writeFile(path.join(here,'received.html'),await fs.readFile(path.join(o.app,'index.html')));return {url:'https://legacy.example.test/apps/'+o.publication.slug+'/'}},async unpublish(){return {}}};`);
  const localPort = await freePort(), config = path.join(workspace, 'config/plugins/publisher-webxr');
  await fs.mkdir(config, { recursive: true });
  const defaults = Object.fromEntries(JSON.parse(await fs.readFile(path.join(root, 'embedded/plugins/publisher-webxr/xrb-plugin.json'), 'utf8')).config.map((f: { key: string; default: unknown }) => [f.key, f.default]));
  await fs.writeFile(path.join(config, 'config.json'), JSON.stringify({ ...defaults, localPort }));
  const port = await freePort(), panel = createServer({ repo: root, workspace, port });
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  await panel.panel.loadPublishers();
  const found = (name: string) => panel.panel.publishers.found.find(f => f.publisher.name === name)?.publisher as any;
  assert.ok(found('local-test') && found('legacy-fixture'), `both publishers load: ${panel.panel.publishers.problems.join('; ')}`);
  // The fixture's dist is the build; publication staging (where the stamp lands) runs for real.
  (panel.panel as any).ensureBrowserBuild = async () => {}; (panel.panel as any).rebuildBrowserOutput = async () => {};
  // Every versioned publisher receives the same staged copy: hand it to the Azure publisher on in-memory storage too.
  const storage = memoryStorage(), azure = createAzurePublisher({ origin: WEB, routePrefix: 'apps', verifyTimeoutMs: 3000 }, { storage, fetch: publicSite(storage, WEB).fetch, sleep: async () => {}, lockWaitMs: 1000 });
  const azureReleases: Array<{ version: string; releaseId: string }> = [];
  const localReleases = found('local-test').releases, localPublish = localReleases.publish.bind(localReleases);
  localReleases.publish = async (o: { version: string }) => {
    const retained = await azure.releases.publish({ ...o, expectedRevision: null, log: () => {} });
    azureReleases.push({ version: o.version, releaseId: retained.releaseId });
    return localPublish(o);
  };
  await new Promise<void>(r => panel.server.listen(port, '127.0.0.1', r));
  const request = (method: string, urlPath: string, body?: unknown) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, ...(payload === undefined ? {} : { 'content-type': 'application/json' }) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let json: any = null; try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ } resolve({ status: res.statusCode ?? 0, json }); });
    });
    req.on('error', reject); req.end(payload);
  });
  const done = async (response: { status: number; json: any }) => {
    assert.equal(response.status, 202, JSON.stringify(response.json));
    const job = await panel.panel.jobs.wait(panel.panel.jobs.get(response.json.id)!);
    assert.equal(job.state, 'done', job.error ?? '');
  };
  const catalog = async () => (await request('GET', '/api/projects/sample')).json.publication.releases.catalog;
  const live = `http://127.0.0.1:${localPort}/apps/sample/`, served = async () => (await fetch(live)).text();
  try {
    await done(await request('POST', '/api/projects/sample/publish', { version: '0.1.0', expectedRevision: (await catalog()).revision }));
    assert.equal(pageVersion(await served()), '0.1.0', 'the first release reports 0.1.0');
    await done(await request('POST', '/api/projects/sample/publish', { version: '0.1.1', expectedRevision: (await catalog()).revision }));
    const second = await served();
    assert.equal(pageVersion(second), '0.1.1', 'the second release reports 0.1.1');
    assert.equal(second.match(/name="app-version"/g)?.length, 1, 'the source stamp was replaced, not repeated');
    assert.match(second, /<p id="app">App<\/p>/, 'the rest of the page is untouched');
    const current = await catalog(), first = current.releases.find((r: { version: string }) => r.version === '0.1.0');
    await done(await request('POST', '/api/projects/sample/activate', { releaseId: first.releaseId, confirm: true, expectedRevision: current.revision }));
    assert.equal(pageVersion(await served()), '0.1.0', 'the activated older release reports its own version');

    // The Azure publisher retained exactly the stamped pages, and activating its older release serves that version.
    assert.deepEqual(azureReleases.map(r => r.version), ['0.1.0', '0.1.1']);
    for (const r of azureReleases) assert.equal(stamped(storage.blobs.get(`releases/77777777-7777-4777-8777-777777777777/${r.releaseId}/index.html`).body.toString()), r.version, `Azure retains ${r.version} with its stamp`);
    await azure.releases.activate({ publication: { id: '77777777-7777-4777-8777-777777777777', slug: 'sample' }, releaseId: azureReleases[0]!.releaseId, expectedRevision: null, log: () => {} });
    assert.equal(stamped(storage.blobs.get('apps/sample/index.html').body.toString()), '0.1.0', 'Azure activation serves the older release with its version');

    await done(await request('POST', '/api/projects/legacy/publish', {}));
    const legacy = await fs.readFile(path.join(legacyDir, 'received.html'), 'utf8');
    assert.match(legacy, /<p id="app">App<\/p>/);
    assert.equal(pageVersion(legacy), undefined, 'a legacy publish gets no stamp and reports no version');
  } finally {
    await found('local-test')?.close?.();
    await panel.close();
    await fs.rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
