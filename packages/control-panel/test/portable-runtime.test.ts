import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { nativeBuildRootLeak, portableNativeFiles, verifyPortableNativeRuntime } from '../src/portable-native.ts';
import { PORTABLE_VERIFIER, portableFileLeaks, portableVerificationKey, RootScanPool, rootLeak } from '../src/portable-scan.ts';
import { REVIEWED_RUNTIME_PATH_HASHES, REVIEWED_SUPPLIER_FILES, supplierScanMatches, type ReviewedSupplierFile } from '../src/delivery-gates.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { SCAN_WINDOW, scanOverlap } from '../src/portable-scan-worker.ts';
import { containsProtectedAuthorPath, summarizePathFindings } from '../src/vendor-path-reviews.ts';
import { digest, plainPath } from '../src/package-content.ts';

async function scratch(t: TestContext) {
  return temporaryDirectory(t, { prefix: 'portable-runtime' });
}

test('native producer checks full encoded roots across chunks without treating retained branding as a root', async t => {
  const root = await scratch(t);
  const file = path.join(root, 'sample.dll'), author = 'C:/Users/Build-Author/checkouts/engine';
  for (const [encoding, value, shift] of [
    ['utf8', 'c:\\USERS\\build-author\\checkouts\\engine\\object.cpp', 0],
    ['utf16le', author + '/object.cpp', 0],
    ['utf16le', author + '/object.cpp', 1],
    ['utf8', encodeURIComponent(author) + '%2Fobject.cpp', 0],
    ['utf16le', encodeURIComponent(author) + '%2Fobject.cpp', 1],
  ] as const) {
    await fs.writeFile(file, Buffer.concat([Buffer.alloc(1024 * 1024 - 15 + shift), Buffer.from(value, encoding)]));
    assert.equal(await nativeBuildRootLeak(file, [author]), true, `${encoding}/${shift}`);
  }
  const unicodeRoot = 'C:/Users/Example ü/checkouts';
  await fs.writeFile(file, Buffer.from(unicodeRoot + '/source.cpp', 'utf8'));
  assert.equal(await nativeBuildRootLeak(file, [unicodeRoot]), true, 'Unicode UTF-8 build root');
  await fs.writeFile(file, 'engine core third_party XR Build');
  assert.equal(await nativeBuildRootLeak(file, [author, REPO]), false);
  const cancelled = new AbortController(); cancelled.abort(new Error('stop native scan'));
  await assert.rejects(nativeBuildRootLeak(file, [author], cancelled.signal), /stop native scan/);
});

test('native producer scans package selection, not development/test output, with no authored-path exception', async t => {
  const root = await scratch(t);
  await fs.writeFile(path.join(root, 'app-host.exe'), 'retained development identity XR Build');
  await fs.writeFile(path.join(root, 'host-tests.exe'), 'C:\\Users\\build-author\\tests\\source.cpp');
  await verifyPortableNativeRuntime(root, [REPO]);
  await fs.writeFile(path.join(root, 'mesh-supervisor.exe'), 'D:\\absolute-source\\wrapper.cc');
  await assert.rejects(verifyPortableNativeRuntime(root, []), /mesh-supervisor.exe: absolute author\/build path/);
  await fs.writeFile(path.join(root, 'mesh-supervisor.exe'), 'clean helper');
  await fs.writeFile(path.join(root, 'app-host.exe'), Buffer.from('C:\\Users\\build-author\\static-library\\assert.cc', 'utf16le'));
  await assert.rejects(verifyPortableNativeRuntime(root, []), /app-host.exe: absolute author\/build path/);
});

// The streaming loop nativeBuildRootLeak used before the windows moved to portable-scan.ts, kept verbatim as the oracle.
async function previousRootLeak(file: string, roots: readonly string[], signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  await plainPath(file);
  const handle = await fs.open(file, 'r');
  let tail = Buffer.alloc(0);
  const overlap = Math.max(16384, ...roots.map(root => Buffer.byteLength(root, 'utf8') * 12 + 16));
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
      signal?.throwIfAborted();
      const bytes = Buffer.concat([tail, chunk]);
      for (const text of [bytes.toString('utf8'), bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')])
        if (containsProtectedAuthorPath(text, roots)) return true;
      tail = Buffer.from(bytes.subarray(-overlap));
    }
    signal?.throwIfAborted();
    return false;
  } finally { await handle.close(); }
}

/** Deterministic noise with NUL bytes, '/' and '\\' runs, so the matcher meets real candidates. */
function noise(size: number, seed: number) {
  const bytes = Buffer.alloc(size); let state = seed;
  for (let i = 0; i < size; i++) { state = (state * 1103515245 + 12345) >>> 0; bytes[i] = state >>> 24; }
  return bytes;
}

test('the windowed search, inline and on workers, gives the previous loop\'s verdict at every window boundary and decoding', async t => {
  const root = await scratch(t);
  const author = 'C:/Users/Build-Author/checkouts/engine', unicode = 'C:/Users/Exämple/checkouts', roots = [author, unicode];
  const overlap = scanOverlap(roots), size = 6 * SCAN_WINDOW + 4321, pool = new RootScanPool(3);
  onTeardown(t, () => pool.close());
  const spellings: [string, Buffer][] = [
    ['utf8', Buffer.from('c:\\USERS\\build-author\\checkouts\\engine\\object.cpp', 'utf8')],
    ['latin1', Buffer.from(unicode + '/source.cpp', 'latin1')],
    ['utf8 unicode', Buffer.from(unicode + '/source.cpp', 'utf8')],
    ['utf16le', Buffer.from(author + '/object.cpp', 'utf16le')],
    ['utf16le shifted', Buffer.concat([Buffer.from([0x41]), Buffer.from(author + '/object.cpp', 'utf16le')])],
    ['percent', Buffer.from(encodeURIComponent(author) + '%2Fobject.cpp', 'utf8')],
  ];
  const file = path.join(root, 'sample.dll');
  const verdicts = async (label: string) => {
    const expected = await previousRootLeak(file, roots);
    assert.equal(await rootLeak(file, roots), expected, `inline ${label}`);
    assert.equal(await rootLeak(file, roots, undefined, pool), expected, `pool ${label}`);
    assert.equal(await nativeBuildRootLeak(file, roots), expected, `exported ${label}`);
    return expected;
  };
  for (const boundary of [1, 4, 6]) for (const [name, value] of spellings) for (const [where, at] of [
    ['across the edge', boundary * SCAN_WINDOW - Math.floor(value.length / 2)],
    ['ending at the edge', boundary * SCAN_WINDOW - value.length],
    ['starting at the edge', boundary * SCAN_WINDOW],
    ['across the overlap start', boundary * SCAN_WINDOW - overlap - Math.floor(value.length / 2)],
  ] as const) {
    if (at + value.length > size) continue;
    const bytes = Buffer.alloc(size); value.copy(bytes, at);
    await fs.writeFile(file, bytes);
    assert.equal(await verdicts(`${name} ${where} of window ${boundary}`), true, `${name} ${where} of window ${boundary}`);
  }
  // Noisy content: many candidates, a root in the last window only, then none.
  const noisy = noise(size, 7);
  await fs.writeFile(file, noisy);
  assert.equal(await verdicts('noise'), false);
  spellings[3][1].copy(noisy, size - 200);
  await fs.writeFile(file, noisy);
  assert.equal(await verdicts('noise with a root at the end'), true);
  await fs.writeFile(file, Buffer.alloc(0));
  assert.equal(await verdicts('empty'), false);
});

test('a worker search stops on cancellation and on a read error, leaving no worker running', async t => {
  const root = await scratch(t);
  const file = path.join(root, 'large.dll'), roots = ['C:/Users/Build-Author/checkouts/engine'];
  await fs.writeFile(file, noise(8 * SCAN_WINDOW, 11));
  const pool = new RootScanPool(2); onTeardown(t, () => pool.close());
  const cancelled = new AbortController(); setTimeout(() => cancelled.abort(new Error('stop native scan')), 20);
  await assert.rejects(rootLeak(file, roots, cancelled.signal, pool), /stop native scan/);
  assert.equal(pool.workers, 0, 'cancellation ends the workers');
  const already = new AbortController(); already.abort(new Error('stop before start'));
  await assert.rejects(rootLeak(file, roots, already.signal, pool), /stop before start/);
  const size = (await fs.stat(file)).size;
  await assert.rejects(pool.scan(1 << 28, size, roots), /EBADF|bad file descriptor/i, 'a read error fails the scan');
  assert.equal(await rootLeak(file, roots, undefined, pool), await previousRootLeak(file, roots), 'the pool starts again after a failure');
});

test('a reviewed supplier hash still allows its marker-scan path, never a root', async t => {
  const root = await scratch(t);
  const file = path.join(root, 'libcef.dll'), relative = 'runtime/libcef.dll';
  await fs.writeFile(file, 'C:\\Users\\supplier-builder\\chromium\\src\\base.cc');
  const hash = await digest(file);
  assert.equal(await portableFileLeaks(file, relative, hash, [], undefined, undefined, {}), true, 'an unreviewed path blocks');
  assert.equal(await portableFileLeaks(file, relative, hash, [], undefined, undefined, { [relative]: hash }), false, 'the reviewed hash allows it');
  assert.equal(await portableFileLeaks(file, relative, hash, ['C:/Users/supplier-builder'], undefined, undefined, { [relative]: hash }), true, 'a root blocks reviewed bytes');
});

test('a reviewed supplier record admits only the exact bytes and the exact scan it recorded', async t => {
  const root = await scratch(t), relative = 'runtime/avformat-63.dll', roots = ['C:/Users/supplier-builder'];
  const file = path.join(root, 'avformat-63.dll');
  // One path as a supplier ships it (an SFTP default), plus a PEM header literal of its key parser.
  const bytes = 'C:/ProgramData/ssh/ssh_config\0-----BEGIN RSA PRIVATE KEY-----\0';
  await fs.writeFile(file, bytes);
  const hash = await digest(file), scan = await scanDeliveryFile(file, relative, true, undefined, true, []);
  assert.equal(scan.paths.length, 1, 'the bytes hold one path finding');
  const record: ReviewedSupplierFile = { sha256: hash, archive: 'supplier zip', member: 'bin/avformat-63.dll', findings: summarizePathFindings(scan.paths), credentials: scan.credentials, reason: 'test record' };
  const leaks = (records: Record<string, ReviewedSupplierFile>, from = roots) => portableFileLeaks(file, relative, hash, from, undefined, undefined, {}, records);
  assert.equal(await leaks({}), true, 'no record: the path blocks');
  assert.equal(await leaks({ [relative]: record }), false, 'the recorded bytes and findings pass');
  assert.equal(await leaks({ [relative]: { ...record, findings: { ...record.findings, count: 2 } } }), true, 'another finding count blocks');
  assert.equal(await leaks({ [relative]: { ...record, findings: { ...record.findings, sha256: '0'.repeat(64) } } }), true, 'another finding digest blocks');
  assert.deepEqual(scan.credentials.map(match => [match.offset, match.encoding]), [[bytes.indexOf('-----BEGIN'), 'latin1']], 'the scan names where the credential-format literal stands');
  assert.equal(await leaks({ [relative]: { ...record, credentials: [] } }), true, 'a credential-format literal the record lacks blocks');
  assert.equal(await leaks({ [relative]: { ...record, credentials: [{ ...record.credentials[0], offset: record.credentials[0].offset + 1 }] } }), true, 'a literal at another place blocks');
  assert.equal(await leaks({ [relative]: { ...record, credentials: [{ ...record.credentials[0], sha256: '0'.repeat(64) }] } }), true, 'another literal blocks');
  assert.equal(await leaks({ [relative]: { ...record, sha256: '0'.repeat(64) } }), true, 'other bytes do not inherit the record');
  await fs.appendFile(file, 'D:/Users/supplier-builder/src/x.c');
  assert.equal(await portableFileLeaks(file, relative, await digest(file), roots, undefined, undefined, {}, { [relative]: record }), true, 'changed bytes do not inherit the record');
  // A record made from bytes that also hold a protected root still blocks: the hash and the findings match, the root does not pass.
  const rooted = path.join(root, 'rooted.dll'), withRoot = `${bytes}${roots[0]}/src/x.c\0`;
  await fs.writeFile(rooted, withRoot);
  const rootedScan = await scanDeliveryFile(rooted, relative, true, undefined, true, roots), rootedHash = await digest(rooted);
  const rootedRecord: ReviewedSupplierFile = { ...record, sha256: rootedHash, findings: summarizePathFindings(rootedScan.paths), credentials: rootedScan.credentials };
  assert.equal(await portableFileLeaks(rooted, relative, rootedHash, roots, undefined, undefined, {}, { [relative]: rootedRecord }), true, 'a protected root blocks whatever the record says');
  assert.ok(!Object.hasOwn(REVIEWED_RUNTIME_PATH_HASHES, 'runtime/avcodec-63.dll'), 'no FFmpeg file keeps a whole-file exception');
});

test('the verification key a receipt records is the SHA-256 of fixed JSON: the verifier, the roots in their order, the reviewed hashes and the supplier records sorted by path', () => {
  // The text is written by hand and the hash was computed outside Node (Python hashlib over its UTF-8 bytes). The inputs
  // pin the format: roots out of alphabetical order, one with backslashes and a non-ASCII letter, and reviewed and supplier
  // tables given out of path order.
  const text = String.raw`{"verifier":7,"roots":["D:/Dependencies/third_party","C:\\Users\\Exämple\\checkouts"],"reviewed":[["runtime/dxil.dll","22"],["runtime/libcef.dll","11"]],"suppliers":[["runtime/alpha.dll",{"sha256":"aa","archive":"zip one","member":"bin/alpha.dll","findings":{"count":2,"sha256":"bb"},"credentials":[{"offset":5,"encoding":"latin1","sha256":"cc"}],"reason":"first"}],["runtime/omega.dll",{"sha256":"dd","archive":"zip two","member":"bin/omega.dll","findings":{"count":1,"sha256":"ee"},"credentials":[],"reason":"second"}]]}`;
  const expected = '1dc1009065324454a56699a1c8f1a38014c44688072c2b72d673e49ec45bc555';
  assert.equal(createHash('sha256').update(text, 'utf8').digest('hex'), expected, 'the written text is the one that was hashed');
  const suppliers = {
    'runtime/omega.dll': { sha256: 'dd', archive: 'zip two', member: 'bin/omega.dll', findings: { count: 1, sha256: 'ee' }, credentials: [], reason: 'second' },
    'runtime/alpha.dll': { sha256: 'aa', archive: 'zip one', member: 'bin/alpha.dll', findings: { count: 2, sha256: 'bb' }, credentials: [{ offset: 5, encoding: 'latin1' as const, sha256: 'cc' }], reason: 'first' },
  };
  assert.equal(portableVerificationKey(['D:/Dependencies/third_party', 'C:\\Users\\Exämple\\checkouts'], suppliers, { 'runtime/libcef.dll': '11', 'runtime/dxil.dll': '22' }, 7), expected);
});

test('verification skips only files verified with the same path, bytes, roots, reviewed hashes and verifier', async t => {
  const root = await scratch(t);
  const runtime = path.join(root, 'r-second'), rootA = 'C:/Users/Build-Author/checkouts/engine', rootB = 'D:/Dependencies/third_party';
  await fs.mkdir(runtime);
  await fs.writeFile(path.join(runtime, 'app-host.exe'), 'host bytes v2');
  // Percent-encoded, so only the root search can find it: the marker scan sees no drive path.
  await fs.writeFile(path.join(runtime, 'dxcompiler.dll'), `supplier ${encodeURIComponent(rootB)}%2Fshader.cc`);
  const files = await portableNativeFiles(runtime), key = (roots: string[], verifier = PORTABLE_VERIFIER, reviewed: Readonly<Record<string, string>> = REVIEWED_RUNTIME_PATH_HASHES, suppliers = REVIEWED_SUPPLIER_FILES) =>
    portableVerificationKey(roots, suppliers, reviewed, verifier);
  const other = { ...REVIEWED_SUPPLIER_FILES['runtime/avfilter-12.dll'], credentials: [{ offset: 1, encoding: 'latin1' as const, sha256: '0'.repeat(64) }] };
  assert.notEqual(key([rootA, rootB]), key([rootA, rootB], PORTABLE_VERIFIER, REVIEWED_RUNTIME_PATH_HASHES, { ...REVIEWED_SUPPLIER_FILES, 'runtime/avfilter-12.dll': other }), 'a receipt that differs only in one supplier record has another key');
  const caught = /runtime\/dxcompiler.dll: absolute author\/build path/;
  await assert.rejects(verifyPortableNativeRuntime(runtime, [rootA, rootB]), caught, 'no record: scanned');
  for (const [label, record] of [
    ['other roots', { check: key([rootA]), files }],
    ['previous verifier version', { check: key([rootA, rootB], PORTABLE_VERIFIER - 1), files }],
    ['newer verifier version', { check: key([rootA, rootB], PORTABLE_VERIFIER + 1), files }],
    ['another reviewed table', { check: key([rootA, rootB], PORTABLE_VERIFIER, {}), files }],
    ['another supplier record', { check: key([rootA, rootB], PORTABLE_VERIFIER, REVIEWED_RUNTIME_PATH_HASHES, { ...REVIEWED_SUPPLIER_FILES, 'runtime/avfilter-12.dll': other }), files }],
    ['no recorded key', { check: null, files }],
    ['other bytes at the path', { check: key([rootA, rootB]), files: files.map(([relative, hash]): [string, string] => [relative, relative === 'dxcompiler.dll' ? '0'.repeat(64) : hash]) }],
    ['the bytes at another path', { check: key([rootA, rootB]), files: files.map(([relative, hash]): [string, string] => [relative === 'dxcompiler.dll' ? 'vulkan-1.dll' : relative, hash]) }],
  ] as const) await assert.rejects(verifyPortableNativeRuntime(runtime, [rootA, rootB], undefined, record), caught, label);
  // Clean supplier bytes: with an equal record only the changed host executable is scanned.
  await fs.writeFile(path.join(runtime, 'dxcompiler.dll'), 'supplier bytes');
  const clean = await portableNativeFiles(runtime), hostless = clean.filter(([relative]) => relative !== 'app-host.exe');
  assert.deepEqual(await verifyPortableNativeRuntime(runtime, [rootA, rootB]), { scanned: 2, reused: 0 });
  assert.deepEqual(await verifyPortableNativeRuntime(runtime, [rootA, rootB], undefined, { check: key([rootA, rootB]), files: [...hostless, ['app-host.exe', '0'.repeat(64)]] }), { scanned: 1, reused: 1 });
  // A reused file is still re-hashed: bytes that change after planning fail as before.
  await fs.writeFile(path.join(runtime, 'app-host.exe'), Buffer.from(`host ${rootA}/main.cc`, 'utf16le'));
  await assert.rejects(verifyPortableNativeRuntime(runtime, [rootA, rootB], undefined, { check: key([rootA, rootB]), files: clean }), /app-host.exe: absolute author\/build path/, 'a changed executable is scanned');
});

// A supplier record admits only the exact literals it lists; a differently spelled or extra literal, a changed staged path and a protected root reject, and a file with more literals than the inventory keeps fails closed.
test('a supplier record rejects an unlisted literal spelling, a changed staged path, and a literal list past the inventory bound', async t => {
  const root = await scratch(t), relative = 'runtime/avformat-63.dll', roots = ['C:/Users/supplier-builder'];
  const listed = Buffer.from('C:/ProgramData/ssh/ssh_config\0-----BEGIN RSA PRIVATE KEY-----\0', 'latin1');
  const file = path.join(root, 'avformat-63.dll');
  await fs.writeFile(file, listed);
  const hash = await digest(file), scan = await scanDeliveryFile(file, relative, true, undefined, true, []);
  const record: ReviewedSupplierFile = { sha256: hash, archive: 'supplier zip', member: 'bin/avformat-63.dll', findings: summarizePathFindings(scan.paths), credentials: scan.credentials, reason: 'test record' };
  // The literal's place, encoding and digest are stated here, not read back from the scanner under test.
  const header = '-----BEGIN RSA PRIVATE KEY-----', expected = { offset: 'C:/ProgramData/ssh/ssh_config\0'.length, encoding: 'latin1', sha256: createHash('sha256').update(header, 'latin1').digest('hex') };
  assert.equal(listed.indexOf(header, 0, 'latin1'), expected.offset);
  assert.deepEqual(scan.credentials, [expected], 'the scanner reports the one listed literal where it stands');
  const leaks = (name: string, at = relative) => portableFileLeaks(path.join(root, name), at, hash, roots, undefined, undefined, {}, { [relative]: record });
  assert.equal(await leaks('avformat-63.dll'), false, 'the listed bytes at the recorded path pass');
  assert.equal(await leaks('avformat-63.dll', 'runtime/other-63.dll'), true, 'the same bytes at another staged path do not inherit the record');
  // The same header spelled in UTF-16 stands at another place with another digest: it is not the literal the record lists.
  const other = path.join(root, 'utf16.dll');
  await fs.writeFile(other, Buffer.from('-----BEGIN RSA PRIVATE KEY-----', 'utf16le'));
  const otherHash = await digest(other);
  assert.equal(await portableFileLeaks(other, relative, otherHash, roots, undefined, undefined, {}, { [relative]: { ...record, sha256: otherHash } }), true, 'a literal the record does not list blocks even when the hash is recorded');
  // Both gates judge a supplier file by supplierScanMatches (the delivery gate in delivery-gates.ts, the managed activation gate through portableFileLeaks): an extra literal, a protected root or a build-tool marker rejects the file even when its own hash is the recorded one.
  for (const [label, extra] of [['an extra literal', '\0-----BEGIN EC PRIVATE KEY-----'], ['a protected root', '\0C:/Users/supplier-builder/src/main.cc'], ['a build-tool marker', '\0xrbuild']] as const) {
    const mutated = path.join(root, 'mutated.dll');
    await fs.writeFile(mutated, Buffer.concat([listed, Buffer.from(extra, 'latin1')]));
    const mutatedHash = await digest(mutated), named = { ...record, sha256: mutatedHash };
    assert.equal(supplierScanMatches(named, await scanDeliveryFile(mutated, relative, true, undefined, true, roots)), false, `the delivery gate's predicate rejects ${label}`);
    assert.equal(await portableFileLeaks(mutated, relative, mutatedHash, roots, undefined, undefined, {}, { [relative]: named }), true, `the managed gate rejects ${label}`);
  }
  const many = path.join(root, 'many.dll');
  await fs.writeFile(many, Buffer.from(Array.from({ length: 80 }, () => '-----BEGIN RSA PRIVATE KEY-----').join('\0'), 'latin1'));
  const manyHash = await digest(many), manyScan = await scanDeliveryFile(many, relative, true, undefined, true, []);
  assert.equal(manyScan.credentials.length, 64, 'the inventory keeps at most 64 matches');
  const manyRecord: ReviewedSupplierFile = { ...record, sha256: manyHash, findings: summarizePathFindings(manyScan.paths), credentials: manyScan.credentials };
  assert.equal(await portableFileLeaks(many, relative, manyHash, roots, undefined, undefined, {}, { [relative]: manyRecord }), true, 'a record made from a truncated inventory cannot admit the file');
});

// Intent (XR2-979 review): the delivery gate itself, on a staged disposable tree, admits the reviewed avfilter bytes at their own path and nothing beside them.
// The gate reads the reviewed table directly, so an extra match or a changed byte also changes the hash and is refused as unreviewed; the recorded-hash predicate is pinned above.
test('the delivery gate admits the reviewed supplier file at its staged path, and not a copy elsewhere, with an extra match or under a protected root', async t => {
  const cached = path.join(REPO, '.cache', 'native-deps', 'ffmpeg', 'bin', 'avfilter-12.dll');
  const bytes = await fs.readFile(cached).catch(() => null);
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== REVIEWED_SUPPLIER_FILES['runtime/avfilter-12.dll'].sha256) return t.skip('the reviewed FFmpeg bytes are not in the cache');
  const root = await temporaryDirectory(t, { prefix: 'delivery-supplier' });
  await fs.mkdir(path.join(root, 'runtime'));
  const stage = async (name: string, content: Buffer) => { await fs.writeFile(path.join(root, 'runtime', name), content); return { [`runtime/${name}`]: createHash('sha256').update(content).digest('hex') }; };
  const { deliveryFindings } = await import('../src/delivery-gates.ts');
  const { createVendorReviewContext } = await import('../src/vendor-path-reviews.ts');
  const declared = await stage('avfilter-12.dll', bytes);
  assert.deepEqual(await deliveryFindings(root, declared), [], 'the reviewed bytes at the reviewed path pass');
  const inventoried = (await scanDeliveryFile(cached, 'runtime/avfilter-12.dll', true, undefined, true, [])).paths[0].value;
  const context = await createVendorReviewContext(root, declared, [], [inventoried]);
  const protectedFindings = await deliveryFindings(root, declared, 'package', undefined, context);
  assert.ok(protectedFindings.some(finding => /protected author path|no longer matches/.test(finding.reason)), `an already-inventoried path that is protected is refused: ${JSON.stringify(protectedFindings)}`);
  await fs.rm(path.join(root, 'runtime', 'avfilter-12.dll'));
  assert.ok((await deliveryFindings(root, await stage('other-12.dll', bytes))).some(finding => finding.path === 'runtime/other-12.dll'), 'the same bytes at another staged path are refused');
  await fs.rm(path.join(root, 'runtime', 'other-12.dll'));
  assert.ok((await deliveryFindings(root, await stage('avfilter-12.dll', Buffer.concat([bytes, Buffer.from('\0-----BEGIN EC PRIVATE KEY-----', 'latin1')])))).length > 0, 'an extra match is refused');
});
