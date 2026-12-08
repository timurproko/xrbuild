import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { digest } from '../src/package-content.ts';
import { createVendorReviewContext, summarizePathFindings, prefixVendorReviewFile } from '../src/vendor-path-reviews.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { deliveryFindings, verifyDelivery } from '../src/delivery-gates.ts';
import { peFixture } from './pe.fixture.ts';
import { reviewFixture } from './vendor-review.fixture.ts';
import { resolvePrerequisites } from '../src/delivery-prerequisites.ts';
import { AUTHOR_DOT_SEGMENT_ALIASES, AUTHOR_PATH_ENCODINGS, authorAliasPE } from './vendor-author-path.fixture.ts';

function supplierPE(text = 'R:/publisher/build/source.cpp', encoding: BufferEncoding = 'latin1') {
  const data = peFixture(['kernel32.dll']); Buffer.from(text + '\0', encoding).copy(data, 3001); return data;
}
async function admitted(t: TestContext, data = supplierPE(), target = 'plugins/device/library.dll', protect: string[] = []) {
  const f = await reviewFixture(t, data);
  const scan = await scanDeliveryFile(f.source, 'library.dll', false, undefined, true);
  f.review.findings = summarizePathFindings(scan.paths);
  const plan = await f.read(), root = path.join(f.root, 'staged');
  await f.write(`staged/${target}`, data);
  const declared = { [target]: f.hash };
  const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': target } }], protect);
  return { ...f, plan, target, root, declared, token, scan };
}

test('exact reviewed dependency passes package and native-source gates, while legacy calls remain blocking', async t => {
  for (const [target, profile] of [['plugins/device/library.dll', 'package'], ['native/plugins/device/library.dll', 'source']] as const) {
    const f = await admitted(t, supplierPE(), target);
    assert.equal(f.scan.paths.length, 1);
    assert.deepEqual(await deliveryFindings(f.root, f.declared, profile, undefined, f.token), []);
    await assert.rejects(verifyDelivery(f.root, f.declared, () => {}, profile), /absolute author path/);
    await verifyDelivery(f.root, f.declared, () => {}, profile, undefined, f.token);
  }
});

test('wrong staged hash, extra finding, absent expected finding and unused file reviews are blocking', async t => {
  const f = await admitted(t), file = path.join(f.root, f.target);
  const changed = supplierPE(); changed.write('S:/another/build/source.cpp\0', 3200);
  await fs.writeFile(file, changed);
  let findings = await deliveryFindings(f.root, f.declared, 'package', undefined, f.token);
  assert.ok(findings.some(f => /declared content changed/.test(f.reason)));
  assert.ok(findings.some(f => /exact finding set/.test(f.reason)));
  await fs.unlink(file);
  findings = await deliveryFindings(f.root, f.declared, 'package', undefined, f.token);
  assert.ok(findings.some(f => /unused reviewed/.test(f.reason)));
  const g = await reviewFixture(t, supplierPE('R:/publisher/build/one.cpp\0S:/publisher/build/two.cpp'));
  const scan = await scanDeliveryFile(g.source, 'library.dll', false, undefined, true);
  assert.equal(scan.paths.length, 2);
  g.review.findings = summarizePathFindings(scan.paths.slice(0, 1));
  const plan = await g.read(), declared = { 'runtime/library.dll': g.hash }, root = path.join(g.root, 'staged');
  await g.write('staged/runtime/library.dll', await fs.readFile(g.source));
  const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': 'runtime/library.dll' } }], []);
  await assert.rejects(verifyDelivery(root, declared, () => {}, 'package', undefined, token), /exact finding set/);
  g.review.findings = { count: 3, sha256: '0'.repeat(64) };
  const absent = await g.read();
  const missing = await createVendorReviewContext(root, declared, [{ content: absent, destinations: { 'library.dll': 'runtime/library.dll' } }], []);
  await assert.rejects(verifyDelivery(root, declared, () => {}, 'package', undefined, missing), /exact finding set/);
});

test('a review on a clean file fails even though its pin and bytes match', async t => {
  const f = await reviewFixture(t, supplierPE('neutral supplier bytes'));
  const plan = await f.read(), root = path.join(f.root, 'staged'), declared = { 'runtime/library.dll': f.hash };
  await f.write('staged/runtime/library.dll', await fs.readFile(f.source));
  const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': 'runtime/library.dll' } }], []);
  await assert.rejects(verifyDelivery(root, declared, () => {}, 'package', undefined, token), /exact finding set/);
});

test('a protected author path explicitly included in the exact hashed findings cannot be excepted', async t => {
  for (const text of ['Q:/Author Workspace/private/source.cpp', 'q:\\author workspace\\private\\source.cpp', 'file:///Q:/Author%20Workspace/private/source.cpp', '\\\\?\\Q:\\Author Workspace\\private\\source.cpp']) {
    const f = await admitted(t, supplierPE(text + '\0R:/publisher/build/source.cpp', 'utf16le'), 'runtime/library.dll', ['Q:/Author Workspace']);
    const findings = await deliveryFindings(f.root, f.declared, 'package', undefined, f.token);
    assert.ok(findings.some(f => /protected author path/.test(f.reason)), text);
  }
  const f = await reviewFixture(t, supplierPE());
  const source = supplierPE(`${f.root.replaceAll('\\', '/')}/author/private.cpp`);
  await fs.writeFile(f.source, source); const hash = await digest(f.source);
  f.review.sha256 = hash; await f.write('owner/deps.lock.json', { 'supplier/library.dll': hash });
  f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', false, undefined, true)).paths);
  const plan = await f.read(), root = path.join(f.root, 'staged'), declared = { 'runtime/library.dll': hash };
  await f.write('staged/runtime/library.dll', source);
  const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': 'runtime/library.dll' } }], [f.root]);
  await assert.rejects(verifyDelivery(root, declared, () => {}, 'package', undefined, token), /protected author path/);
});

test('reviewed dot-segment author aliases are blocking without rewriting exact occurrence hashes', async t => {
  for (const text of AUTHOR_DOT_SEGMENT_ALIASES) for (const { encoding, offset } of AUTHOR_PATH_ENCODINGS) {
    const f = await admitted(t, authorAliasPE(text, encoding, offset), 'runtime/library.dll', ['Q:/Author Workspace']);
    const expected = structuredClone(f.review.findings);
    if (!text.includes('%')) assert.ok(f.scan.paths.some(p => p.value.includes('..')), 'original dot segments stay in review occurrences');
    const findings = await deliveryFindings(f.root, f.declared, 'package', undefined, f.token);
    assert.ok(findings.some(f => /protected author path/.test(f.reason)), `${encoding}@${offset}: ${text}`);
    assert.deepEqual(summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths), expected);
  }
  const upstream = await admitted(t, supplierPE('R:/Publisher/../Supplier/source.cpp'), 'runtime/library.dll', ['Q:/Author Workspace']);
  await verifyDelivery(upstream.root, upstream.declared, () => {}, 'package', undefined, upstream.token);
});

test('reviewed binaries still reject secrets, private keys, branding and unresolved imports', async t => {
  for (const [text, expected] of [['XRBuild private tooling', /marker/], ['-----BEGIN PRIVATE KEY-----', /private-key/], ['password=actual-secret-value', /credential/]] as const) {
    const bytes = supplierPE(); bytes.write(text + '\0', 3250);
    const f = await admitted(t, bytes);
    await assert.rejects(verifyDelivery(f.root, f.declared, () => {}, 'package', undefined, f.token), expected);
  }
  const bytes = peFixture(['missing-supplier.dll']); bytes.write('R:/publisher/build/source.cpp\0', 3000);
  const f = await admitted(t, bytes);
  await assert.rejects(verifyDelivery(f.root, f.declared, () => {}, 'package', undefined, f.token), /unresolved library/);
  for (const target of ['runtime/.hidden/library.dll', 'runtime/private.key', 'runtime/credentials/library.dll']) {
    const g = await reviewFixture(t, supplierPE()), plan = await g.read();
    await assert.rejects(createVendorReviewContext(path.join(g.root, 'staged'), { [target]: g.hash }, [{ content: plan, destinations: { 'library.dll': target } }], []), /sensitive|forbidden/);
  }
});

test('supplier reviews cannot borrow temporary host or ABI branding exemptions', async t => {
  for (const target of ['runtime/app-host.exe', 'plugins/device/xrb_library.dll']) {
    const bytes = supplierPE(); bytes.write('XRBuild tooling\0', 3300);
    const f = await admitted(t, bytes, target);
    await assert.rejects(verifyDelivery(f.root, f.declared, () => {}, 'package', undefined, f.token), /marker/);
  }
});

test('selected graph prefixes retain proof and conflicting reviews for shared files are refused', async t => {
  const f = await reviewFixture(t, supplierPE());
  f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths);
  await f.write('owner/bin/LICENSE.txt', 'Supplier notices');
  await f.write('owner/notices.json', { version: 2, files: [{ from: 'bin', include: ['LICENSE.txt'], redistributable: true }] });
  await f.write('owner/library.json', f.manifest);
  const nodes = [{ id: 'notice', kind: 'notice', label: 'Supplier notice', payload: 'notices.json', redistributable: true },
    { id: 'library', kind: 'payload', label: 'Supplier library', payload: 'library.json', to: 'supplier', notices: ['notice'], redistributable: true }];
  await f.write('owner/xrb-delivery.json', { version: 1, nodes });
  const owner = { ...f.context, key: 'workspace:device', bin: path.join(f.root, 'owner/bin'), userRoot: path.join(f.root, 'user'), settings: {} };
  const use = { hand: false, mesh: false, context: 'embedded' as const, settings: {} };
  const graph = await resolvePrerequisites([owner], use), plan = graph.plans.get(owner.key)!;
  await graph.verify();
  const root = path.join(f.root, 'staged'), declared: Record<string, string> = {}, destinations: Record<string, string> = {};
  for (const file of plan.files) { const relative = `runtime/${file.relative}`; await f.write(`staged/${relative}`, await fs.readFile(file.source!)); declared[relative] = file.hash; destinations[file.relative] = relative; }
  const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations }], []);
  await verifyDelivery(root, declared, () => {}, 'package', undefined, token);
  await f.write('owner/other.json', { ...f.manifest, vendorPathExceptions: { version: 1, files: [{ ...f.review, findings: { count: 2, sha256: '0'.repeat(64) } }] } });
  await f.write('owner/xrb-delivery.json', { version: 1, nodes: [...nodes, { ...nodes[1], id: 'other', payload: 'other.json' }] });
  await assert.rejects(resolvePrerequisites([owner], use), /collision/);
});

test('stream boundary and UTF-16 alignments produce one stable exact occurrence per real path', async t => {
  for (const [offset, encoding] of [[1048570, 'latin1'], [1048571, 'utf16le'], [1048572, 'utf16le'], [1040371, 'utf16le']] as const) {
    const data = Buffer.alloc(1049000); Buffer.from('R:/publisher/build/source.cpp\0', encoding).copy(data, offset);
    const f = await admitted(t, data, 'runtime/library.dll');
    assert.deepEqual(f.scan.paths, [{ offset, encoding, value: 'R:/publisher/build/source.cpp' }]);
    await verifyDelivery(f.root, f.declared, () => {}, 'package', undefined, f.token);
  }
});

test('opaque proof survives only an explicit checked graph prefix and binds later staged mapping', async t => {
  const f = await reviewFixture(t, supplierPE());
  f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', false, undefined, true)).paths);
  const plan = await f.read(), mapped = prefixVendorReviewFile(plan.files[0], 'supplier/library.dll');
  const root = path.join(f.root, 'staged'), declared = { 'native/plugins/device/supplier/library.dll': f.hash };
  await f.write('staged/native/plugins/device/supplier/library.dll', await fs.readFile(f.source));
  const token = await createVendorReviewContext(root, declared, [{ content: { ...plan, files: [mapped] }, destinations: { 'supplier/library.dll': 'native/plugins/device/supplier/library.dll' } }], []);
  await verifyDelivery(root, declared, () => {}, 'source', undefined, token);
  assert.throws(() => prefixVendorReviewFile(plan.files[0], 'other.dll'), /mapping/);
});

test('an archived mesh runtime is gated member by member, as the loose files it replaces', async t => {
  const { writeStoredZip } = await import('../src/zip-writer.ts');
  const { archivedMeshFiles } = await import('../src/mesh-archive.ts');
  const { createHash } = await import('node:crypto');
  const data = supplierPE(), f = await reviewFixture(t, data);
  const scan = await scanDeliveryFile(f.source, 'library.dll', false, undefined, true);
  f.review.findings = summarizePathFindings(scan.paths);
  const plan = await f.read();
  const stage = async (name: string, extra: string) => {
    const root = path.join(f.root, name), mesh = path.join(root, 'runtime/hand-mesh');
    await fs.mkdir(mesh, { recursive: true });
    const notes = path.join(f.root, `${name}-notes.txt`); await fs.writeFile(notes, extra);
    const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
    const members = [{ name: 'lib/library.dll', source: f.source, hash: f.hash }, { name: 'notes.txt', source: notes, hash: sha(extra) }];
    const archive = await writeStoredZip(members, path.join(mesh, 'runtime.zip'), 'mesh runtime');
    const manifest = JSON.stringify({ files: members.map(m => ({ file: m.name, sha256: m.hash })), archive: { format: 'zip-stored-v1', file: 'runtime.zip', sha256: archive.sha256, size: archive.size } });
    await fs.writeFile(path.join(mesh, 'mesh.json'), manifest);
    const declared = { 'runtime/hand-mesh/mesh.json': sha(manifest), 'runtime/hand-mesh/runtime.zip': archive.sha256 };
    const archived = (await archivedMeshFiles(root, declared))!;
    const token = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': 'runtime/hand-mesh/lib/library.dll' } }], [], undefined, archived);
    return { root, declared, token };
  };
  const clean = await stage('clean', 'plain notes');
  assert.deepEqual(await deliveryFindings(clean.root, clean.declared, 'package', undefined, clean.token), [], 'a reviewed member passes as its loose file would');
  await verifyDelivery(clean.root, clean.declared, () => {}, 'package', undefined, clean.token);
  await assert.rejects(verifyDelivery(clean.root, clean.declared, () => {}, 'package'), /runtime\/hand-mesh\/lib\/library\.dll: absolute author path/);
  const branded = await stage('branded', 'made with xr-build');
  await assert.rejects(verifyDelivery(branded.root, branded.declared, () => {}, 'package', undefined, branded.token), /runtime\/hand-mesh\/notes\.txt: build-tool marker/);
  const archive = path.join(clean.root, 'runtime/hand-mesh/runtime.zip'), bytes = await fs.readFile(archive);
  bytes[bytes.indexOf('plain notes') + 1] ^= 1; await fs.writeFile(archive, bytes);
  const findings = await deliveryFindings(clean.root, clean.declared, 'package', undefined, clean.token);
  assert.ok(findings.some(x => x.path === 'runtime/hand-mesh/runtime.zip' && /declared content changed/.test(x.reason)));
  assert.ok(findings.some(x => x.path === 'runtime/hand-mesh/notes.txt' && /declared content changed/.test(x.reason)));
});
