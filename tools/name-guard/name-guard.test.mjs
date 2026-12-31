import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { sha256 } from '@xr-build/vendored/manifest';
import { addKeys, checkRepo, checksContents, findNames, hashOf, hookDecision, nameKeys, words } from './name-guard.mjs';

// Made-up names: the guard's own tests name nothing real.
const banned = new Set([...nameKeys('acmecorp'), ...nameKeys('Widget Pro'), ...nameKeys('ZX', true)].map(hashOf));

test('words split on separators and camel case, keeping the whole run', () => {
  assert.deepEqual(words('AcmeCorp-widget_pro2').map((w) => w.word), ['AcmeCorp', 'Acme', 'Corp', 'widget', 'pro2', 'pro', '2']);
});

test('a name is found in text, in any case and spelling of its words', () => {
  const text = 'line one\nuses the ACMECORP sdk\nAcmeCorp again\nWidgetPro and widget-pro and Widget Pro\n';
  assert.deepEqual(findNames(text, banned).map((h) => `${h.line}:${h.word}`), ['2:ACMECORP', '3:AcmeCorp', '4:WidgetPro', '4:widget-pro', '4:Widget Pro']);
});

test('a name inside a package integrity digest is not a match', () => {
  const digest = 'integrity: sha512-fnWVljUchTro6RiCFvZXBbNhJc2NijN7oIQxbwsyL0buWJPG85v81ehlHI9fXrJsMNgTofEoWIQeClKpgxFLrg==';
  assert.deepEqual(findNames(digest, banned), []);
  assert.deepEqual(findNames(`${digest}\nthe ZX runtime`, banned).map((h) => `${h.line}:${h.word}`), ['2:ZX']);
});

test('a name inside a longer word is not a match', () => {
  assert.deepEqual(findNames('superacmecorpx and widgetprofile and zx81', banned), []);
});

test('an exact-case name matches only that spelling', () => {
  assert.deepEqual(findNames('<circle cx="1" zx="2"/> the ZX runtime', banned).map((h) => h.word), ['ZX']);
});

test('a common word is added only forced or in a capitalised exact spelling', () => {
  assert.throws(() => addKeys('display'), (e) => /common word/.test(e.message) && /capitalised --exact/.test(e.message) && /--force/.test(e.message));
  const exact = addKeys('Display', { exact: true });
  assert.deepEqual(exact, ['=Display']);
  assert.deepEqual(findNames('the display shows Display', new Set(exact.map(hashOf))).map((h) => h.word), ['Display']);
  assert.throws(() => addKeys('display', { exact: true }), (e) => /all-lower-case exact ban/.test(e.message) && !/use --exact/.test(e.message));
  assert.deepEqual(addKeys('display', { force: true }), ['display']);
  assert.deepEqual(addKeys('acmecorp'), ['acmecorp'], 'an uncommon word needs no option');
});

test('the repo check reports contents with line numbers, file names and package names', async t => {
  const repo = await temporaryDirectory(t, { prefix: 'name-guard' });
  const w = (rel, t) => fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true }).then(() => fs.writeFile(path.join(repo, rel), t));
  await w('README.md', '# Tool\n\nWorks with the acmecorp board.\n');
  await w('src/acmecorp_bridge.ts', 'export {};\n');
  await w('packages/x/package.json', JSON.stringify({ name: '@widget-pro/x' }));
  await w('src/clean.ts', 'export const ok = 1;\n');
  await w('assets/blob.bin', Buffer.from([0, 1, 2, 0x61, 0x63, 0x6d, 0x65]));
  await w('.xrbuild/plugins/acmecorp/xrb-plugin.json', '{"name":"Acmecorp"}');
  await w('.xrbuild/projects/Apps/demo/index.html', 'Acmecorp');
  await w('.xrbuild/third_party/acmecorp/file.dll', Buffer.from([0, 1, 2]));
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync('git', ['add', '.'], { cwd: repo });
  const hits = await checkRepo(repo, banned);
  assert.deepEqual(hits.map((h) => `${h.file}:${h.line}:${h.word}`).sort(), [
    'README.md:3:acmecorp',
    'packages/x/package.json:1:widget-pro',
    'src/acmecorp_bridge.ts:0:acmecorp',
  ]);
  const staged = await checkRepo(repo, banned, { staged: true });
  assert.equal(staged.length, 3, 'the staged files are checked from the index');
});

test('the whole private workspace is excluded while core files remain checked', () => {
  for (const rel of ['.xrbuild/plugins/acmecorp/README.md', '.xrbuild/plugins/input-tracker/xrb-plugin.json',
    '.xrbuild/third_party/acmecorp/file.dll', '.xrbuild/projects/Apps/demo/index.html']) {
    assert.equal(checksContents(rel), false, rel);
  }
  assert.equal(checksContents('packages/sdk/src/main.ts'), true);
});

test('the agent hook enforces neutral core boundaries and permits the private workspace', () => {
  const repo = path.resolve('/core');
  const deny = hookDecision({ tool_name: 'Edit', tool_input: { file_path: path.join(repo, 'README.md'), old_string: 'x', new_string: 'now with Acmecorp' } }, repo, banned);
  assert.match(deny, /banned name .*Acmecorp in README\.md/);
  assert.match(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, 'src', 'widget-pro.ts'), content: 'clean' } }, repo, banned), /widget-pro/);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, '.xrbuild', 'plugins', 'acmecorp', 'src', 'adapter.cpp'), content: 'clean' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, '.xrbuild', 'plugins', 'input-tracker', 'README.md'), content: 'Acmecorp setup' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, '.xrbuild', 'projects', 'Apps', 'demo', 'index.html'), content: 'Acmecorp' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, '.xrbuild', 'third_party', 'acmecorp', 'file.dll'), content: 'Acmecorp' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, '.xrbuild', 'plugins', 'input-tracker', 'src', 'adapter.cpp'), content: 'AcmecorpApiStart();' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, 'src', 'a.ts'), content: 'clean' } }, repo, banned), null);
  assert.equal(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.resolve('/workspace/plugins/acmecorp/a.cpp'), content: 'acmecorp' } }, repo, banned), null, 'files outside the repository are out of scope');
});

// A vendored package whose upstream bytes spell a banned name in a path and in contents (made-up upstream).
const UPSTREAM_LICENCE = Buffer.from('Copyright (c) AcmeCorp contributors\nPermission is hereby granted\n');
const UPSTREAM_DATA = Buffer.from('{ "profileId": "acmecorp-widget" }\r\n');
function vendoredManifest(id = 'sample-assets', files = { 'LICENSE.md': UPSTREAM_LICENCE, 'acmecorp/profile.json': UPSTREAM_DATA }) {
  return {
    version: 1, id,
    upstream: { name: 'example', url: 'https://example.org/', version: '1.0.0',
      archive: { url: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz', sha256: 'a'.repeat(64), root: 'package/' } },
    licence: { id: 'MIT', file: 'LICENSE.md' },
    files: Object.fromEntries(Object.entries(files).map(([p, b]) => [p, { size: b.length, sha256: sha256(b) }])),
  };
}
async function vendoredRepo(t, { id = 'sample-assets', manifest = vendoredManifest(id), files = { 'LICENSE.md': UPSTREAM_LICENCE, 'acmecorp/profile.json': UPSTREAM_DATA }, extra = {} } = {}) {
  const repo = await temporaryDirectory(t, { prefix: 'name-guard-vendored' });
  const w = (rel, t) => fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true }).then(() => fs.writeFile(path.join(repo, rel), t));
  await w('third_party/README.md', 'Committed upstream material.\n');
  if (manifest) await w(`third_party/${id}/vendored.json`, typeof manifest === 'string' ? manifest : JSON.stringify(manifest, null, 2));
  for (const [p, b] of Object.entries(files)) await w(`third_party/${id}/files/${p}`, b);
  for (const [p, b] of Object.entries(extra)) await w(p, b);
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: repo });
  execFileSync('git', ['add', '.'], { cwd: repo });
  return repo;
}
const shown = (hits) => hits.map((h) => (h.reason ? `${h.file}: ${h.reason}` : `${h.file}:${h.line}:${h.word}`)).sort();

test('verified vendored files pass with banned names in their path and contents, in both modes', async t => {
  const repo = await vendoredRepo(t);
  assert.deepEqual(await checkRepo(repo, banned), []);
  assert.deepEqual(await checkRepo(repo, banned, { staged: true }), []);
});

test('the third_party README and files outside the area are still name-checked', async t => {
  const repo = await vendoredRepo(t, { extra: { 'third_party/README.md': 'About AcmeCorp.\n', 'src/a.ts': '// acmecorp\n' } });
  assert.deepEqual(shown(await checkRepo(repo, banned)), ['src/a.ts:1:acmecorp', 'third_party/README.md:1:AcmeCorp']);
});

test('an unlisted vendored file fails and is name-checked', async t => {
  const repo = await vendoredRepo(t, { extra: { 'third_party/sample-assets/files/notes.txt': 'acmecorp notes\n' } });
  assert.deepEqual(shown(await checkRepo(repo, banned)), [
    'third_party/sample-assets/files/notes.txt: not listed in third_party/sample-assets/vendored.json',
    'third_party/sample-assets/files/notes.txt:1:acmecorp',
    'third_party/sample-assets/vendored.json:23:acmecorp',
  ], 'a failing package exempts nothing, its manifest included');
});

test('changed bytes or a changed size fail and the file is checked like any other', async t => {
  const same = Buffer.from(UPSTREAM_DATA); same[2] = 0x21;
  const repo = await vendoredRepo(t, { files: { 'LICENSE.md': UPSTREAM_LICENCE, 'acmecorp/profile.json': same } });
  assert.deepEqual(shown(await checkRepo(repo, banned)), [
    'third_party/sample-assets/files/acmecorp/profile.json: SHA-256 differs from the manifest',
    'third_party/sample-assets/files/acmecorp/profile.json:0:acmecorp',
    'third_party/sample-assets/files/acmecorp/profile.json:1:acmecorp',
    'third_party/sample-assets/vendored.json:23:acmecorp',
  ]);
  const lf = await vendoredRepo(t, { files: { 'LICENSE.md': UPSTREAM_LICENCE, 'acmecorp/profile.json': Buffer.from(UPSTREAM_DATA.toString().replace('\r\n', '\n')) } });
  assert.ok(shown(await checkRepo(lf, banned)).some((x) => /profile\.json: size \d+ differs from the manifest/.test(x)));
});

test('a package without a manifest or with an invalid one fails', async t => {
  const none = await vendoredRepo(t, { manifest: null });
  assert.ok(shown(await checkRepo(none, banned)).includes('third_party/sample-assets/vendored.json: package "sample-assets" has no vendored.json'));
  const bad = await vendoredRepo(t, { manifest: { ...vendoredManifest(), note: 'ours' } });
  assert.ok(shown(await checkRepo(bad, banned)).includes('third_party/sample-assets/vendored.json: manifest has unknown key "note"'));
});

test('a missing or unlisted licence fails', async t => {
  const m = vendoredManifest('sample-assets', { 'acmecorp/profile.json': UPSTREAM_DATA });
  m.licence.file = 'LICENSE.md';
  const repo = await vendoredRepo(t, { manifest: m, files: { 'acmecorp/profile.json': UPSTREAM_DATA } });
  assert.ok(shown(await checkRepo(repo, banned)).includes('third_party/sample-assets/vendored.json: licence.file must be one of the listed files'));
});

test('our own files in a package folder or directly in third_party fail', async t => {
  const repo = await vendoredRepo(t, { extra: { 'third_party/sample-assets/stage.ts': 'export {};\n', 'third_party/notes.md': 'ours\n' } });
  const out = shown(await checkRepo(repo, banned));
  assert.ok(out.some((x) => x.startsWith('third_party/sample-assets/stage.ts: only vendored.json and files/ belong in a package folder')));
  assert.ok(out.includes('third_party/notes.md: only third_party/README.md and package folders third_party/<id>/ belong in third_party/'));
});

test('a banned name in the package id is reported', async t => {
  const repo = await vendoredRepo(t, { id: 'acmecorp-assets' });
  assert.deepEqual(shown(await checkRepo(repo, banned)), ['third_party/acmecorp-assets:0:acmecorp']);
});

test('an oversized vendored file fails', async t => {
  const big = Buffer.alloc(4 * 1024 * 1024 + 1, 1);
  const files = { 'LICENSE.md': UPSTREAM_LICENCE, 'big.bin': big };
  const repo = await vendoredRepo(t, { manifest: vendoredManifest('sample-assets', files), files });
  assert.ok(shown(await checkRepo(repo, banned)).some((x) => x.startsWith('third_party/sample-assets/files/big.bin: file is larger than 4 MiB')));
});

test('staged mode verifies the whole package from the index', async t => {
  const repo = await vendoredRepo(t);
  execFileSync('git', ['rm', '-q', '--cached', 'third_party/sample-assets/files/LICENSE.md'], { cwd: repo });
  assert.ok(shown(await checkRepo(repo, banned, { staged: true })).includes('third_party/sample-assets/files/LICENSE.md: listed file is missing'));
  execFileSync('git', ['add', '.'], { cwd: repo });
  await fs.writeFile(path.join(repo, 'third_party/sample-assets/files/LICENSE.md'), 'edited in the working tree only');
  assert.deepEqual(await checkRepo(repo, banned, { staged: true }), [], 'staged mode reads the index, not the working tree');
});

test('the editor hook refuses every hand write into a package folder, and checks the README', () => {
  const repo = path.resolve('/core');
  for (const rel of ['third_party/sample-assets/files/LICENSE.md', 'third_party/sample-assets/vendored.json', 'third_party/new-package/files/a.txt']) {
    assert.match(hookDecision({ tool_name: 'Write', tool_input: { file_path: path.join(repo, ...rel.split('/')), content: 'clean' } }, repo, banned), /never edited by hand.*pnpm vendored/, rel);
  }
  assert.equal(hookDecision({ tool_name: 'Edit', tool_input: { file_path: path.join(repo, 'third_party', 'README.md'), old_string: 'a', new_string: 'clean' } }, repo, banned), null);
  assert.match(hookDecision({ tool_name: 'Edit', tool_input: { file_path: path.join(repo, 'third_party', 'README.md'), old_string: 'a', new_string: 'AcmeCorp' } }, repo, banned), /banned name/);
});
