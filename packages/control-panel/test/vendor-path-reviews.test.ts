import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { reviewFixture } from './vendor-review.fixture.ts';
import { parseVendorPathExceptions, createVendorReviewContext, checkedVendorReviewContext, summarizePathFindings, containsProtectedAuthorPath, protectedAuthorPath } from '../src/vendor-path-reviews.ts';

test('strict compact review schema refuses unbounded, wildcard, duplicate and sensitive declarations', () => {
  const record = { dependency: 'supplier', path: 'library.dll', sha256: 'a'.repeat(64), findings: { count: 640, sha256: 'b'.repeat(64) }, reason: 'Supplier build metadata reviewed' };
  assert.equal(parseVendorPathExceptions({ version: 1, files: [record] })!.files[0].findings.count, 640);
  for (const bad of [null, [], { version: 2, files: [record] }, { version: 1, files: [] }, { version: 1, files: [record, record] },
    ...[{ path: '*.dll' }, { path: '../library.dll' }, { path: '.env' }, { path: 'private.key' }, { dependency: '../supplier' }, { reason: 'C:/Users/author/review' }, { sha256: 'a'.repeat(63) }, { findings: { count: 0, sha256: 'b'.repeat(64) } }, { findings: { count: 65537, sha256: 'b'.repeat(64) } }, { blanket: true }].map(patch => ({ version: 1, files: [{ ...record, ...patch }] }))]) assert.throws(() => parseVendorPathExceptions(bad));
});

test('independent supplier pins issue non-serialized proof bound to exact staged root/inventory', async t => {
  const f = await reviewFixture(t), plan = await f.read(), declared = { 'plugins/device/library.dll': f.hash };
  const token = await createVendorReviewContext(path.join(f.root, 'staged'), declared, [{ content: plan, destinations: { 'library.dll': 'plugins/device/library.dll' } }], []);
  const checked = await checkedVendorReviewContext(path.join(f.root, 'staged'), declared, token);
  assert.equal(checked.files.size, 1);
  assert.equal(JSON.stringify(plan).includes('Supplier build metadata'), false);
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'staged'), declared, {}), /context/);
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'staged'), { ...declared }, token), /context/);
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'other'), declared, token), /context/);
  declared['plugins/device/library.dll'] = '0'.repeat(64);
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'staged'), declared, token), /context/);
});

test('wrong review hash, missing pins, unused reviews and non-dependency authored bytes fail closed', async t => {
  const f = await reviewFixture(t);
  f.review.sha256 = '0'.repeat(64); await assert.rejects(f.read(), /pin/); f.review.sha256 = f.hash;
  await f.write('owner/deps.lock.json', {}); await assert.rejects(f.read(), /pin/);
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': f.hash });
  f.review.path = 'missing.dll'; await assert.rejects(f.read(), /Unused/); f.review.path = 'library.dll';
  await f.write('owner/bin/library.dll', 'supplier library'); f.manifest.files[0].from = 'bin';
  await assert.rejects(f.read(), /non-dependency/);
});

test('archive-wide preparation stamp cannot substitute for a per-file vendor pin', async t => {
  const f = await reviewFixture(t);
  await f.write('owner/deps.json', [{ id: 'supplier', kind: 'archive', dest: 'supplier' }]);
  await f.write('owner/deps.lock.json', { 'archive:supplier': 'a'.repeat(64) });
  await f.write('dependencies/supplier/.fetched-sha256', 'a'.repeat(64));
  await assert.rejects(f.read(), /per-file pin/);
});

test('review context rechecks supplier bytes and metadata and refuses remaps, app targets and serialized proof', async t => {
  const f = await reviewFixture(t), plan = await f.read(), declared = { 'runtime/library.dll': f.hash };
  const bindings = [{ content: plan, destinations: { 'library.dll': 'runtime/library.dll' } }];
  const token = await createVendorReviewContext(path.join(f.root, 'staged'), declared, bindings, []);
  await assert.rejects(createVendorReviewContext(path.join(f.root, 'staged'), declared, [{ content: plan, destinations: {} }], []));
  await assert.rejects(createVendorReviewContext(path.join(f.root, 'staged'), { 'app/library.dll': f.hash }, [{ content: plan, destinations: { 'library.dll': 'app/library.dll' } }], []), /Unsafe/);
  const cloned = { ...plan, files: plan.files.map(f => ({ ...f, relative: 'other.dll' })) };
  await assert.rejects(createVendorReviewContext(path.join(f.root, 'staged'), declared, [{ content: cloned, destinations: {} }], []), /provenance/);
  const serialized = await createVendorReviewContext(path.join(f.root, 'staged'), declared, [{ content: JSON.parse(JSON.stringify(plan)), destinations: bindings[0].destinations }], []);
  assert.equal((await checkedVendorReviewContext(path.join(f.root, 'staged'), declared, serialized)).files.size, 0);
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': 'a'.repeat(64) });
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'staged'), declared, token), /pins/);
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': f.hash }); await fs.writeFile(f.source, 'changed');
  await assert.rejects(checkedVendorReviewContext(path.join(f.root, 'staged'), declared, token), /bytes/);
});

test('protected roots use lexical drive, UNC and POSIX semantics on isolated path candidates', () => {
  for (const [root, candidate] of [
    ['Q:/Author Workspace', 'Q:/Publisher/../Author Workspace/private/source.cpp'],
    ['Q:/Scratch/../Author Workspace', 'Q:\\Publisher\\.\\..\\Author Workspace\\private\\source.cpp'],
    ['//server/share/Author Workspace', '//server/share/Publisher/../Author Workspace/private/source.cpp'],
    ['/home/author workspace', '/home/publisher/../author workspace/private/source.cpp'],
  ]) {
    assert.equal(protectedAuthorPath(candidate, [root]), true, candidate);
    assert.equal(containsProtectedAuthorPath(`prefix\0${candidate}\0R:/other/../../neutral`, [root]), true, candidate);
  }
  assert.equal(containsProtectedAuthorPath('bad%escape\0file:///Q:/Publisher/%2e%2e/Author%20Workspace/private.cpp', ['Q:/Author Workspace']), true);
  assert.equal(protectedAuthorPath('//server/share/../Author Workspace/private.cpp', ['//server/Author Workspace']), false, 'UNC parent traversal cannot escape its share');
  assert.equal(containsProtectedAuthorPath('Q:/Publisher/../Author Workspace-other/source.cpp', ['Q:/Author Workspace']), false);
  assert.equal(containsProtectedAuthorPath('R:/Publisher/../Supplier/source.cpp', ['Q:/Author Workspace']), false);
});

test('finding summaries bind each offset, encoding, full candidate and count with deterministic ordering', () => {
  const f = [{ offset: 2, encoding: 'latin1' as const, value: 'R:/supplier/source.cpp' }, { offset: 1, encoding: 'utf16le' as const, value: 'S:/build/source.cpp' }];
  assert.deepEqual(summarizePathFindings(f), summarizePathFindings([...f].reverse()));
  assert.deepEqual(summarizePathFindings(f), summarizePathFindings([...f, f[0]]));
  assert.notDeepEqual(summarizePathFindings(f), summarizePathFindings([{ ...f[0], offset: 3 }, f[1]]));
  assert.notDeepEqual(summarizePathFindings(f), summarizePathFindings([{ ...f[0], value: 'R:/author/source.cpp' }, f[1]]));
});
