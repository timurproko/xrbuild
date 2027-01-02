import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { deflateRawSync, gzipSync } from 'node:zlib';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { readArchive } from './archive.mjs';
import { LIMITS, globRegex, manifestProblems, sha256, verifyArea } from './manifest.mjs';
import { NOTICE, stageVendored } from './stage.mjs';
import { changedPackages, parseArgs, remove, vendor, verify } from './vendored.mjs';

// Made-up upstream: nothing here names a real project.
const LICENCE = Buffer.from('Copyright (c) Example Authors\nPermission is hereby granted...\n');
const DATA = Buffer.from('{ "id": "sample-profile" }\r\n');
const MODEL = Buffer.from([0, 1, 2, 3, 255, 13, 10]);

export function tar(files) {
  const blocks = [];
  for (const [name, bytes] of Object.entries(files)) {
    const h = Buffer.alloc(512);
    h.write(name, 0, 'utf8');
    h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
    let sum = 0; for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(h, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

function zip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const n = Buffer.from(name), data = deflateRawSync(bytes);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(bytes.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(bytes.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, n, data); central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 8); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, e]);
}

const UPSTREAM = { 'package/LICENSE.md': LICENCE, 'package/profiles/sample/profile.json': DATA, 'package/profiles/sample/left.glb': MODEL, 'package/README.md': Buffer.from('readme') };
const ARCHIVE = gzipSync(tar(UPSTREAM));
const ARCHIVE_URL = 'https://registry.npmjs.org/example/-/example-1.0.0.tgz';
const fakeFetch = (archives) => async (url) => (archives[url] ? { ok: true, status: 200, arrayBuffer: async () => archives[url] } : { ok: false, status: 404 });

function manifest(over = {}) {
  return {
    version: 1, id: 'sample-assets',
    upstream: { name: 'example', url: 'https://example.org/', version: '1.0.0', archive: { url: ARCHIVE_URL, sha256: sha256(ARCHIVE), root: 'package/' } },
    licence: { id: 'MIT', file: 'LICENSE.md' },
    files: {
      'LICENSE.md': { size: LICENCE.length, sha256: sha256(LICENCE) },
      'profiles/sample/profile.json': { size: DATA.length, sha256: sha256(DATA) },
    },
    ...over,
  };
}
const entriesOf = (m, files = { 'LICENSE.md': LICENCE, 'profiles/sample/profile.json': DATA }, id = 'sample-assets') => [
  { path: `third_party/${id}/vendored.json`, mode: '100644', bytes: Buffer.from(JSON.stringify(m)) },
  ...Object.entries(files).map(([p, b]) => ({ path: `third_party/${id}/files/${p}`, mode: '100644', bytes: b })),
];
const reasons = (r) => r.failures.map((f) => `${f.path}: ${f.reason}`);

test('a valid package verifies every file and the manifest', () => {
  const r = verifyArea(entriesOf(manifest()));
  assert.deepEqual(r.failures, []);
  assert.deepEqual([...r.verified].sort(), ['third_party/sample-assets/files/LICENSE.md', 'third_party/sample-assets/files/profiles/sample/profile.json', 'third_party/sample-assets/vendored.json']);
});

test('the README is ours and not part of the area; any other top-level file fails', () => {
  const r = verifyArea([{ path: 'third_party/README.md', mode: '100644', bytes: Buffer.from('x') }, { path: 'third_party/notes.txt', mode: '100644', bytes: Buffer.from('x') }]);
  assert.deepEqual(reasons(r), ['third_party/notes.txt: only third_party/README.md and package folders third_party/<id>/ belong in third_party/']);
});

test('an unlisted file, changed bytes, a size mismatch and a missing file each fail', () => {
  const r = verifyArea(entriesOf(manifest(), { 'LICENSE.md': LICENCE, 'profiles/sample/profile.json': Buffer.from(DATA.toString().replace('\r\n', '\n')), 'extra.txt': Buffer.from('x') }));
  assert.ok(reasons(r).includes('third_party/sample-assets/files/extra.txt: not listed in third_party/sample-assets/vendored.json'));
  assert.ok(reasons(r).some((x) => x.startsWith('third_party/sample-assets/files/profiles/sample/profile.json: size')));
  const same = Buffer.from(DATA); same[0] = 0x5b;
  assert.ok(reasons(verifyArea(entriesOf(manifest(), { 'LICENSE.md': LICENCE, 'profiles/sample/profile.json': same }))).includes('third_party/sample-assets/files/profiles/sample/profile.json: SHA-256 differs from the manifest'));
  assert.ok(reasons(verifyArea(entriesOf(manifest(), { 'LICENSE.md': LICENCE }))).includes('third_party/sample-assets/files/profiles/sample/profile.json: listed file is missing'));
});

test('a package without a manifest, with invalid JSON or with unknown keys fails', () => {
  const noManifest = entriesOf(manifest()).slice(1);
  assert.ok(reasons(verifyArea(noManifest)).includes('third_party/sample-assets/vendored.json: package "sample-assets" has no vendored.json'));
  const bad = entriesOf(manifest()); bad[0].bytes = Buffer.from('{ nope');
  assert.ok(reasons(verifyArea(bad)).includes('third_party/sample-assets/vendored.json: vendored.json is not valid JSON'));
  assert.ok(manifestProblems({ ...manifest(), note: 'ours' }, 'sample-assets').includes('manifest has unknown key "note"'));
  assert.ok(manifestProblems(manifest(), 'other').includes('id must equal the folder name "other"'));
});

test('a missing or unlisted licence, a disallowed licence and a disallowed host fail', () => {
  assert.ok(manifestProblems(manifest({ licence: { id: 'MIT', file: 'COPYING' } }), 'sample-assets').includes('licence.file must be one of the listed files'));
  assert.ok(manifestProblems(manifest({ licence: { id: 'GPL-3.0-only', file: 'LICENSE.md' } }), 'sample-assets').some((p) => p.startsWith('licence.id "GPL-3.0-only" is not allowed')));
  const m = manifest(); m.upstream.archive.url = 'https://example.org/x.tgz';
  assert.ok(manifestProblems(m, 'sample-assets').some((p) => p.startsWith('upstream.archive.url host "example.org" is not allowed')));
  const h = manifest(); h.upstream.archive.url = 'http://registry.npmjs.org/x.tgz';
  assert.ok(manifestProblems(h, 'sample-assets').includes('upstream.archive.url must be an https URL'));
});

test('our own files, links and non-neutral folder ids fail', () => {
  const own = [...entriesOf(manifest()), { path: 'third_party/sample-assets/stage.ts', mode: '100644', bytes: Buffer.from('x') }];
  assert.ok(reasons(verifyArea(own)).some((x) => x.startsWith('third_party/sample-assets/stage.ts: only vendored.json and files/')));
  const link = entriesOf(manifest()); link[1].mode = '120000';
  assert.ok(reasons(verifyArea(link)).includes('third_party/sample-assets/files/LICENSE.md: links and submodules are not allowed in the vendored area'));
  assert.ok(reasons(verifyArea(entriesOf(manifest({ id: 'Sample_Assets' }), undefined, 'Sample_Assets'))).some((x) => x.includes('is not a neutral id')));
});

test('size limits keep large material out', () => {
  const big = Buffer.alloc(LIMITS.file + 1);
  const m = manifest({ files: { 'LICENSE.md': { size: LICENCE.length, sha256: sha256(LICENCE) }, 'big.bin': { size: big.length, sha256: sha256(big) } } });
  assert.ok(reasons(verifyArea(entriesOf(m, { 'LICENSE.md': LICENCE, 'big.bin': big }))).some((x) => x.includes('larger than 4 MiB')));
  const parts = {}, files = { 'LICENSE.md': { size: LICENCE.length, sha256: sha256(LICENCE) } };
  for (let i = 0; i < 3; i++) { parts[`p${i}.bin`] = Buffer.alloc(3 * 1024 * 1024, i); files[`p${i}.bin`] = { size: parts[`p${i}.bin`].length, sha256: sha256(parts[`p${i}.bin`]) }; }
  assert.ok(reasons(verifyArea(entriesOf(manifest({ files }), { 'LICENSE.md': LICENCE, ...parts }))).some((x) => x.includes('package is larger than 8 MiB')));
});

test('archives are read as tar.gz, tar and zip', () => {
  for (const a of [ARCHIVE, tar(UPSTREAM), zip(UPSTREAM)]) {
    const e = readArchive(a);
    assert.deepEqual([...e.keys()].sort(), Object.keys(UPSTREAM).sort());
    assert.deepEqual(e.get('package/profiles/sample/left.glb'), MODEL);
  }
  assert.throws(() => readArchive(Buffer.from('plain text')), /unsupported archive format/);
});

test('globs match path segments', () => {
  assert.ok(globRegex('profiles/**').test('profiles/sample/left.glb'));
  assert.ok(globRegex('**/*.json').test('profiles/sample/profile.json'));
  assert.ok(!globRegex('profiles/*.glb').test('profiles/sample/left.glb'));
});

async function repoFixture(t) {
  const repo = await temporaryDirectory(t, { prefix: 'vendored' });
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync('git', ['-c', 'user.email=t@example.org', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'base'], { cwd: repo });
  await fs.mkdir(path.join(repo, 'third_party'));
  await fs.writeFile(path.join(repo, 'third_party', 'README.md'), 'ours\n');
  return repo;
}
const quiet = () => {};

test('add, verify against upstream, update and remove round trip', async t => {
  const repo = await repoFixture(t);
  const cacheDir = path.join(repo, '.cache', 'vendored');
  const opts = { cacheDir, fetchFn: fakeFetch({ [ARCHIVE_URL]: ARCHIVE }), log: quiet };
  const m = await vendor(repo, 'sample-assets', parseArgs(['--archive', ARCHIVE_URL, '--root', 'package/', '--include', 'profiles/**/*.json',
    '--licence-id', 'MIT', '--name', 'example', '--home', 'https://example.org/', '--version', '1.0.0']), opts);
  assert.deepEqual(Object.keys(m.files), ['LICENSE.md', 'profiles/sample/profile.json'], 'the licence is always included');
  assert.deepEqual(await fs.readFile(path.join(repo, 'third_party/sample-assets/files/profiles/sample/profile.json')), DATA, 'bytes are unchanged (CRLF kept)');
  assert.deepEqual(await verify(repo, { upstream: true, ...opts }), []);

  // A committed file and its manifest both changed: offline passes, upstream catches it.
  const changed = Buffer.from('{ "id": "private" }\n');
  await fs.writeFile(path.join(repo, 'third_party/sample-assets/files/profiles/sample/profile.json'), changed);
  const mf = path.join(repo, 'third_party/sample-assets/vendored.json');
  const edited = JSON.parse(await fs.readFile(mf, 'utf8'));
  edited.files['profiles/sample/profile.json'] = { size: changed.length, sha256: sha256(changed) };
  edited.files['notes.txt'] = { size: 1, sha256: sha256(Buffer.from('n')) };
  await fs.writeFile(path.join(repo, 'third_party/sample-assets/files/notes.txt'), 'n');
  await fs.writeFile(mf, JSON.stringify(edited));
  assert.deepEqual(await verify(repo, opts), []);
  assert.deepEqual((await verify(repo, { upstream: true, ...opts })).map((f) => f.reason).sort(),
    ['differs from the upstream archive', 'not in the upstream archive at "package/notes.txt"']);

  // A pinned archive whose bytes changed upstream is refused.
  const other = gzipSync(tar({ ...UPSTREAM, 'package/LICENSE.md': Buffer.from('changed') }));
  await fs.rm(cacheDir, { recursive: true });
  const swapped = { ...opts, fetchFn: fakeFetch({ [ARCHIVE_URL]: other }) };
  assert.ok((await verify(repo, { upstream: true, ...swapped })).some((f) => /archive SHA-256 .* differs from the pinned/.test(f.reason)));

  // update re-runs the recorded selection against a new archive.
  const v2 = 'https://registry.npmjs.org/example/-/example-1.1.0.tgz';
  const next = gzipSync(tar({ ...UPSTREAM, 'package/profiles/sample/profile.json': Buffer.from('{ "id": "sample-profile", "v": 2 }') }));
  const v2opts = { update: true, cacheDir, fetchFn: fakeFetch({ [v2]: next }), log: quiet };
  await assert.rejects(vendor(repo, 'sample-assets', parseArgs(['--archive', v2, '--version', '1.1.0']), v2opts), /lacks previously vendored files: notes\.txt/);
  delete edited.files['notes.txt'];
  await fs.writeFile(mf, JSON.stringify(edited));
  // A folder that does not verify as it stands (a file the manifest no longer lists) is not replaced.
  await assert.rejects(vendor(repo, 'sample-assets', parseArgs(['--archive', v2, '--version', '1.1.0']), v2opts), /does not verify, so it is not replaced/);
  await fs.rm(path.join(repo, 'third_party/sample-assets/files/notes.txt'));
  const m2 = await vendor(repo, 'sample-assets', parseArgs(['--archive', v2, '--version', '1.1.0']), v2opts);
  assert.equal(m2.upstream.version, '1.1.0');
  assert.equal(m2.upstream.archive.sha256, sha256(next));
  assert.deepEqual(Object.keys(m2.files), ['LICENSE.md', 'profiles/sample/profile.json']);
  await assert.rejects(vendor(repo, 'sample-assets', parseArgs(['--archive', v2, '--version', '1.1.0', '--licence-id', 'MIT', '--name', 'e', '--home', 'https://e.org/']), { cacheDir, fetchFn: fakeFetch({ [v2]: next }), log: quiet }), /exists; use update/);

  await remove(repo, 'sample-assets');
  assert.equal(await fs.stat(path.join(repo, 'third_party/sample-assets')).then(() => true, () => false), false);
});

test('add refuses a disallowed licence or a missing licence file and writes nothing', async t => {
  const repo = await repoFixture(t);
  const opts = { cacheDir: path.join(repo, '.cache', 'vendored'), fetchFn: fakeFetch({ [ARCHIVE_URL]: ARCHIVE }), log: quiet };
  const base = ['--archive', ARCHIVE_URL, '--root', 'package/', '--name', 'example', '--home', 'https://example.org/', '--version', '1.0.0'];
  await assert.rejects(vendor(repo, 'sample-assets', parseArgs([...base, '--licence-id', 'GPL-3.0-only']), opts), /is not allowed/);
  await assert.rejects(vendor(repo, 'sample-assets', parseArgs([...base, '--licence-id', 'MIT', '--licence', 'COPYING']), opts), /licence file "COPYING" not found/);
  assert.equal(await fs.stat(path.join(repo, 'third_party/sample-assets')).then(() => true, () => false), false);
});

test('changed packages are found since a base ref', async t => {
  const repo = await repoFixture(t);
  const opts = { cacheDir: path.join(repo, '.cache', 'vendored'), fetchFn: fakeFetch({ [ARCHIVE_URL]: ARCHIVE }), log: quiet };
  await vendor(repo, 'sample-assets', parseArgs(['--archive', ARCHIVE_URL, '--root', 'package/', '--licence-id', 'MIT', '--name', 'example', '--home', 'https://example.org/', '--version', '1.0.0']), opts);
  execFileSync('git', ['add', '-A'], { cwd: repo });
  execFileSync('git', ['-c', 'user.email=t@example.org', '-c', 'user.name=t', 'commit', '-q', '-m', 'add'], { cwd: repo });
  assert.deepEqual(await changedPackages(repo, 'HEAD~1'), ['sample-assets']);
  assert.deepEqual(await changedPackages(repo, 'HEAD'), []);
});

test('staging copies the selection, the licence and a notice, and refuses tampered packages', async t => {
  const repo = await repoFixture(t);
  const opts = { cacheDir: path.join(repo, '.cache', 'vendored'), fetchFn: fakeFetch({ [ARCHIVE_URL]: ARCHIVE }), log: quiet };
  await vendor(repo, 'sample-assets', parseArgs(['--archive', ARCHIVE_URL, '--root', 'package/', '--licence-id', 'MIT', '--name', 'example', '--home', 'https://example.org/', '--version', '1.0.0']), opts);
  const out = path.join(repo, 'out', 'app', 'models');
  const staged = await stageVendored('sample-assets', out, { repo, include: ['profiles/**'] });
  assert.deepEqual(staged.map((f) => f.path), ['LICENSE.md', 'profiles/sample/left.glb', 'profiles/sample/profile.json', NOTICE]);
  assert.match(await fs.readFile(path.join(out, NOTICE), 'utf8'), /example 1\.0\.0\nhttps:\/\/example\.org\/\nLicence: MIT \(see LICENSE\.md\)\nIncluded unmodified/);
  assert.deepEqual(await fs.readFile(path.join(out, 'profiles/sample/left.glb')), MODEL);
  await assert.rejects(stageVendored('sample-assets', out, { repo }), /would overwrite/);
  await assert.rejects(stageVendored('sample-assets', path.join(repo, 'out', 'third_party'), { repo }), /must not contain a "third_party" folder/);

  await fs.writeFile(path.join(repo, 'third_party/sample-assets/files/profiles/sample/left.glb'), 'tampered');
  const fresh = path.join(repo, 'out2');
  await assert.rejects(stageVendored('sample-assets', fresh, { repo }), /does not verify/);
  assert.equal(await fs.stat(fresh).then(() => true, () => false), false, 'nothing is written');
});

test('the repository never converts line endings in a vendored package, but does in the third_party README', () => {
  const attr = (p) => execFileSync('git', ['check-attr', 'text', '--', p], { cwd: path.resolve(import.meta.dirname, '../..') }).toString().trim();
  assert.equal(attr('third_party/sample-assets/files/profile.json'), 'third_party/sample-assets/files/profile.json: text: unset');
  assert.equal(attr('third_party/sample-assets/vendored.json'), 'third_party/sample-assets/vendored.json: text: unset');
  assert.equal(attr('third_party/README.md'), 'third_party/README.md: text: unspecified');
});

test('third_party packages are tracked while fetched dependencies stay ignored', () => {
  const ignored = (p) => {
    try { execFileSync('git', ['check-ignore', '-q', '--no-index', '--', p], { cwd: path.resolve(import.meta.dirname, '../..') }); return true; }
    catch { return false; }
  };
  for (const p of ['third_party/README.md', 'third_party/sample-assets/vendored.json', 'third_party/sample-assets/files/LICENSE.md']) assert.equal(ignored(p), false, p);
  for (const p of ['.cache/native-deps/cef/libcef.dll', '.cache/vendored/abc', 'third_party/cef/libcef.dll', 'third_party/nlohmann/json.hpp',
    'third_party/.cache/x.tar.bz2', 'third_party/hand-tracking/sensor/dependency.json']) assert.equal(ignored(p), true, p);
});

test('pinned single files: add, verify against upstream, refuse a disallowed host and changed upstream bytes', async t => {
  const repo = await repoFixture(t);
  const cacheDir = path.join(repo, '.cache', 'vendored');
  const PANORAMA = 'https://dl.polyhaven.org/file/sample.hdr', TEXT = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt';
  const opts = { cacheDir, fetchFn: fakeFetch({ [PANORAMA]: MODEL, [TEXT]: LICENCE }), log: quiet };
  const args = ['--file', `sample.hdr=${PANORAMA}`, '--file', `LICENSE.txt=${TEXT}`, '--licence', 'LICENSE.txt', '--licence-id', 'CC0-1.0', '--name', 'example', '--home', 'https://example.org/', '--version', 'single files'];
  const { vendorFiles } = await import('./vendored.mjs');
  const made = await vendorFiles(repo, 'sample-files', parseArgs(args), opts);
  assert.deepEqual(Object.keys(made.files), ['LICENSE.txt', 'sample.hdr']);
  assert.deepEqual(await fs.readFile(path.join(repo, 'third_party/sample-files/files/sample.hdr')), MODEL);
  assert.deepEqual(await verify(repo, { upstream: true, ...opts }), []);
  const changed = { ...opts, cacheDir: path.join(repo, '.cache', 'other'), fetchFn: fakeFetch({ [PANORAMA]: Buffer.from('other'), [TEXT]: LICENCE }) };
  assert.ok((await verify(repo, { upstream: true, ...changed })).some((f) => /SHA-256 .* differs from the pinned/.test(f.reason)));
});

test('pinned single files are judged before any download or write, and redirects stay on allowed hosts', async t => {
  const repo = await repoFixture(t);
  const { vendorFiles } = await import('./vendored.mjs');
  const TEXT = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt', PANORAMA = 'https://dl.polyhaven.org/file/sample.hdr';
  let fetched = 0;
  const counting = async () => { fetched++; throw new Error('must not be fetched'); };
  const base = ['--licence', 'LICENSE.txt', '--licence-id', 'CC0-1.0', '--name', 'example', '--home', 'https://example.org/', '--version', 'v'];
  const opts = { cacheDir: path.join(repo, '.cache', 'vendored'), fetchFn: counting, log: quiet };
  await assert.rejects(vendorFiles(repo, 'sample-files', parseArgs(['--file', 'sample.hdr=https://example.org/a.hdr', '--file', `LICENSE.txt=${TEXT}`, ...base]), opts), /host "example.org" is not allowed/);
  await assert.rejects(vendorFiles(repo, 'sample-files', parseArgs(['--file', '../up.hdr=' + PANORAMA, '--file', `LICENSE.txt=${TEXT}`, ...base]), opts), /not a safe relative path/);
  await assert.rejects(vendorFiles(repo, '../escape', parseArgs(['--file', `LICENSE.txt=${TEXT}`, ...base]), opts), /is not a package id/);
  assert.equal(fetched, 0);
  await assert.rejects(fs.stat(path.join(repo, '.cache', 'vendored')));
  const redirecting = async (url) => url === PANORAMA
    ? { ok: false, status: 302, headers: new Headers({ location: 'https://evil.example.net/x.hdr' }) }
    : { ok: true, status: 200, arrayBuffer: async () => LICENCE };
  await assert.rejects(vendorFiles(repo, 'sample-files', parseArgs(['--file', `sample.hdr=${PANORAMA}`, '--file', `LICENSE.txt=${TEXT}`, ...base]), { ...opts, fetchFn: redirecting }), /download host "evil.example.net" is not allowed/);
  await assert.rejects(fs.stat(path.join(repo, 'third_party', 'sample-files')));
});

test('an interrupted update leaves the previous folder recoverable and a retry never deletes it unseen', async t => {
  const repo = await repoFixture(t);
  const { vendorFiles } = await import('./vendored.mjs');
  const TEXT = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt', PANORAMA = 'https://dl.polyhaven.org/file/sample.hdr';
  const base = ['--file', `sample.hdr=${PANORAMA}`, '--file', `LICENSE.txt=${TEXT}`, '--licence', 'LICENSE.txt', '--licence-id', 'CC0-1.0', '--name', 'example', '--home', 'https://example.org/', '--version', 'v'];
  const opts = { cacheDir: path.join(repo, '.cache', 'vendored'), fetchFn: fakeFetch({ [PANORAMA]: MODEL, [TEXT]: LICENCE }), log: quiet };
  await vendorFiles(repo, 'sample-files', parseArgs(base), opts);
  const dir = path.join(repo, 'third_party', 'sample-files'), old = path.join(repo, 'third_party', '.sample-files.previous');
  await fs.rename(dir, old); // the swap stopped after moving the old folder aside
  await vendorFiles(repo, 'sample-files', parseArgs(base), { ...opts, update: true });
  assert.deepEqual(await fs.readFile(path.join(dir, 'files', 'sample.hdr')), MODEL);
  await assert.rejects(fs.stat(old), 'recovered, then replaced and cleaned up');
  await fs.mkdir(old); // a leftover beside a present folder is refused, not deleted
  await assert.rejects(vendorFiles(repo, 'sample-files', parseArgs(base), { ...opts, update: true }), /interrupted update/);
  assert.ok((await fs.stat(old)).isDirectory());
  for (const bad of ['-x', 'Upper', 'a--b', 'x'.repeat(41)]) await assert.rejects(vendorFiles(repo, bad, parseArgs(base), opts), /is not a package id/, bad);
});

test('an archive update of a pinned-file package takes the empty root by default instead of failing after the download', async t => {
  const repo = await repoFixture(t);
  const { vendorFiles } = await import('./vendored.mjs');
  const TEXT = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt', PANORAMA = 'https://dl.polyhaven.org/file/sample.hdr';
  const files = ['--file', `sample.hdr=${PANORAMA}`, '--file', `LICENSE.txt=${TEXT}`, '--licence', 'LICENSE.txt', '--licence-id', 'CC0-1.0', '--name', 'example', '--home', 'https://example.org/', '--version', 'v'];
  const cacheDir = path.join(repo, '.cache', 'vendored');
  await vendorFiles(repo, 'sample-files', parseArgs(files), { cacheDir, fetchFn: fakeFetch({ [PANORAMA]: MODEL, [TEXT]: LICENCE }), log: quiet });
  const archive = await fs.readFile(path.join(repo, 'third_party/sample-files/files/LICENSE.txt'));
  const next = gzipSync(tar({ 'LICENSE.md': archive, 'a.txt': Buffer.from('a') }));
  const url = 'https://registry.npmjs.org/example/-/example-2.0.0.tgz';
  const made = await vendor(repo, 'sample-files', parseArgs(['--archive', url, '--version', '2.0.0', '--licence', 'LICENSE.md', '--include', '*.txt']), { update: true, cacheDir, fetchFn: fakeFetch({ [url]: next }), log: quiet });
  assert.equal(made.upstream.archive.root, '');
  assert.equal(made.upstream.files, undefined);
  assert.deepEqual(Object.keys(made.files), ['LICENSE.md', 'a.txt']);
});

test('pinned single files come only from an allowed host and every file needs its URL', () => {
  const m = JSON.parse(JSON.stringify(MANIFEST_WITH_FILES()));
  assert.deepEqual(manifestProblems(m, 'sample-files'), []);
  m.upstream.files['sample.hdr'] = 'https://example.org/sample.hdr';
  assert.match(manifestProblems(m, 'sample-files').join('\n'), /host "example.org" is not allowed/);
  delete m.upstream.files['LICENSE.txt'];
  assert.match(manifestProblems(m, 'sample-files').join('\n'), /missing the URL of "LICENSE.txt"/);
});

function MANIFEST_WITH_FILES() {
  const entry = (bytes) => ({ size: bytes.length, sha256: sha256(bytes) });
  return { version: 1, id: 'sample-files',
    upstream: { name: 'example', url: 'https://example.org/', version: 'single files',
      files: { 'LICENSE.txt': 'https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt', 'sample.hdr': 'https://dl.polyhaven.org/file/sample.hdr' } },
    licence: { id: 'CC0-1.0', file: 'LICENSE.txt' }, files: { 'LICENSE.txt': entry(LICENCE), 'sample.hdr': entry(MODEL) } };
}
