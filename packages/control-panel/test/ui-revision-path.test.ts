// Intent: panel files are served under /rev/<revision>/ with immutable caching so a section switch reuses them, an edited
// file is served under a new revision and an unchanged one keeps its path; documents and /api stay no-store (revision-cache).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { revisionedDocument } from '../src/ui-revision-path.ts';

let ui: string, base: string, close: () => Promise<void>;

const PAGE = '<!doctype html><html><head><meta charset="utf-8">\n'
  + '<script type="importmap">{"imports":{"react":"/vendor/react.js","other":"https://example.com/x.js"}}</script>\n'
  + '<link rel="stylesheet" href="/features/demo/demo.css"></head><body><script type="module" src="/features/demo/main.js"></script>'
  + '<a href="/">Apps</a><a href="https://example.com/features/x">out</a></body></html>';

before(async () => {
  const root = await temporaryDirectory(undefined, { prefix: 'ui-revision-path' });
  ui = path.join(root, 'ui');
  await fs.mkdir(path.join(ui, 'features', 'demo'), { recursive: true });
  await fs.mkdir(path.join(ui, 'pages'), { recursive: true });
  await fs.writeFile(path.join(ui, 'pages', 'index.html'), PAGE);
  await fs.writeFile(path.join(ui, 'features', 'demo', 'main.js'), "import { x } from '/features/demo/dep.js'; export default x;\n");
  await fs.writeFile(path.join(ui, 'features', 'demo', 'dep.js'), 'export const x = 1;\n');
  await fs.writeFile(path.join(ui, 'features', 'demo', 'demo.css'), 'body{margin:0}\n');
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false, uiDir: ui });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  base = app.url.replace(/\/$/, '');
  close = () => app.close();
});
after(async () => { await close?.(); });

const revisionOf = async () => {
  const response = await fetch(`${base}/plugins`);
  const html = await response.text();
  return { response, html, revision: /\/rev\/([0-9a-f]{16})\//.exec(html)?.[1] };
};

test('a document names its files under the revision path and stays no-store', async () => {
  const { response, html, revision } = await revisionOf();
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(revision, 'the document carries a revision');
  assert.ok(html.includes(`<link rel="stylesheet" href="/rev/${revision}/features/demo/demo.css">`));
  assert.ok(html.includes(`src="/rev/${revision}/features/demo/main.js"`));
  assert.ok(html.includes('href="https://example.com/features/x"'), 'another site is left alone');
  assert.ok(html.includes('<a href="/">Apps</a>'), 'a route is left alone');
  const map = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(html)![1]!) as { imports: Record<string, string> };
  assert.equal(map.imports['/features/'], `/rev/${revision}/features/`, 'absolute imports inside the files follow the revision');
  assert.equal(map.imports.react, `/rev/${revision}/vendor/react.js`);
  assert.equal(map.imports.other, 'https://example.com/x.js');
});

test('a file under the revision path is cacheable until it changes; the ordinary path and the API are not', async () => {
  const { revision } = await revisionOf();
  const cached = await fetch(`${base}/rev/${revision}/features/demo/dep.js`);
  assert.equal(cached.status, 200);
  assert.equal(cached.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await cached.text(), 'export const x = 1;\n');
  assert.equal((await fetch(`${base}/features/demo/dep.js`)).headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(`${base}/api/ping`)).headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(`${base}/rev/${revision}/pages/index.html`)).status, 404, 'documents are not served from the cacheable path');
});

test('an unchanged file keeps its revision; an edit gives a new one and the old path stops answering', async () => {
  const first = await revisionOf();
  const again = await revisionOf();
  assert.equal(again.revision, first.revision, 'nothing changed, so the browser reuses its files');
  await fs.writeFile(path.join(ui, 'features', 'demo', 'dep.js'), 'export const x = 22;\n');
  const edited = await revisionOf();
  assert.notEqual(edited.revision, first.revision);
  const fresh = await fetch(`${base}/rev/${edited.revision}/features/demo/dep.js`);
  assert.equal(await fresh.text(), 'export const x = 22;\n');
  const stale = await fetch(`${base}/rev/${first.revision}/features/demo/dep.js`);
  assert.equal(stale.status, 404, 'the old revision is never answered with the new bytes');
  assert.equal(stale.headers.get('cache-control'), 'no-store');
});

test('a document without an import map gets one ahead of its scripts', () => {
  const html = revisionedDocument('<html><head><title>x</title><script type="module" src="/pages/a.js"></script></head></html>', '0123456789abcdef');
  assert.ok(html.indexOf('importmap') < html.indexOf('type="module"'));
  assert.ok(html.includes('src="/rev/0123456789abcdef/pages/a.js"'));
});

test('a document that pins its import map in a content security policy is left as it is', () => {
  const page = '<html><head><meta http-equiv="Content-Security-Policy" content="script-src \'sha256-x\'"><script type="importmap">{"imports":{}}</script><script type="module" src="/pages/a.js"></script></head></html>';
  assert.equal(revisionedDocument(page, '0123456789abcdef'), page);
});
