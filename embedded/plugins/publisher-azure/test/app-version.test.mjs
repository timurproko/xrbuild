import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { createAzurePublisher } from '../src/publisher.mjs';
import { memoryStorage, publicSite, WEB } from './fakes.mjs';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

test('versioned retention preserves the staged-page contract and activation restores its own stamp', async t => {
  const root = await temporaryDirectory(t, { prefix: 'azure-version' });
  const storage = memoryStorage(), azure = createAzurePublisher({ origin: WEB, routePrefix: 'apps', verifyTimeoutMs: 3000 }, { storage, fetch: publicSite(storage, WEB).fetch, sleep: async () => {}, lockWaitMs: 1000 });
  const publication = { id: '77777777-7777-4777-8777-777777777777', slug: 'sample' }, releases = [];
  for (const version of ['0.1.0', '0.1.1']) {
    const app = path.join(root, version); await fs.mkdir(app);
    // Core's staging integration test independently checks this stamp contract at its publisher boundary.
    const html = `<!doctype html><html><head><meta name="app-version" content="${version}"><title>App</title></head><body><p id="app">App</p></body></html>`;
    await fs.writeFile(path.join(app, 'index.html'), html);
    const retained = await azure.releases.publish({ app, publication, version, expectedRevision: null, log() {} });
    releases.push(retained);
    assert.equal(storage.blobs.get(`releases/${publication.id}/${retained.releaseId}/index.html`).body.toString(), html, `retains ${version} with its stamp`);
  }
  await azure.releases.activate({ publication, releaseId: releases[0].releaseId, expectedRevision: null, log() {} });
  assert.equal(/<meta name="app-version" content="([^"]*)">/.exec(storage.blobs.get('apps/sample/index.html').body.toString())[1], '0.1.0', 'activation serves the older release with its version');
});
