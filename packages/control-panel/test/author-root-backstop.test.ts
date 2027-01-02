import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { authorRootBackstop, authorRootFingerprints } from '../src/author-root-backstop.ts';
import { containsProtectedAuthorPath, createVendorReviewContext, summarizePathFindings } from '../src/vendor-path-reviews.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { deliveryFindings } from '../src/delivery-gates.ts';
import { generateVendorPathReviews } from '../src/vendor-path-review-generator.ts';
import { reviewFixture } from './vendor-review.fixture.ts';
import { surfacePackageFixturePaths } from './native-package-paths.fixture.ts';
import { authorPathMatrix, AUTHOR_MATRIX_SIZE, WINDOWS_DIRECTORY_PUNCTUATION, percentBytes } from './vendor-author-matrix.fixture.ts';

async function verifier(t: TestContext) {
  const f = await reviewFixture(t), root = path.join(f.root, 'staged'), target = 'runtime/library.dll';
  return async (bytes: Buffer, label: string) => {
    const hash = createHash('sha256').update(bytes).digest('hex');
    await Promise.all([f.write('dependencies/supplier/library.dll', bytes), f.write(`staged/${target}`, bytes), f.write('owner/deps.lock.json', { 'supplier/library.dll': hash })]);
    f.review.sha256 = hash;
    f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths);
    const plan = await f.read(), declared = { [target]: hash };
    const context = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': target } }], ['Q:/Author Workspace']);
    const findings = await deliveryFindings(root, declared, 'package', undefined, context);
    assert.ok(findings.some(f => /protected author path/.test(f.reason)), `gate: ${label}`);
    await assert.rejects(generateVendorPathReviews({ ...f.context,
      files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }],
      reason: 'Supplier build metadata', protectedRoots: ['Q:/Author Workspace'],
    }), /Protected finding/, `generator: ${label}`);
    const checked = await scanDeliveryFile(f.source, 'library.dll', true, undefined, true, ['Q:/Author Workspace']);
    assert.equal(checked.protectedAuthorBytes, true, `raw-byte backstop: ${label}`);
  };
}

test('generated legal-Windows-punctuation matrix blocks every gate and generator case independently', async t => {
  const check = await verifier(t);
  let count = 0;
  for (const row of authorPathMatrix()) {
    assert.equal(containsProtectedAuthorPath(row.text, ['Q:/Author Workspace']), true, `whole candidate: ${row.label}`);
    await check(row.bytes, row.label); count++;
  }
  assert.equal(count, AUTHOR_MATRIX_SIZE);
  t.diagnostic(`${WINDOWS_DIRECTORY_PUNCTUATION.length} legal punctuation/space characters x 3 separators x 4 traversal forms x 6 encodings = ${count} cases; each refused by gate, generator and raw backstop`);
});

test('whole POSIX candidates retain every legal character, including controls, quotes and literal backslashes', () => {
  for (let code = 1; code <= 127; code++) {
    const char = String.fromCharCode(code); if (char === '/') continue;
    const candidate = `/home/Publisher${char}build/../author workspace/private/source.cpp`;
    assert.equal(containsProtectedAuthorPath(candidate, ['/home/author workspace']), true, `POSIX character ${code}`);
  }
  for (const literal of ['%2f', '%2e%2e', '%5c']) {
    assert.equal(containsProtectedAuthorPath(`/home/Publisher${literal}build/../author workspace/private.cpp`, ['/home/author workspace']), true, 'literal percent sequences are legal names too');
    assert.equal(containsProtectedAuthorPath(`Q:/Publisher${literal}build/../Author Workspace/private.cpp`, ['Q:/Author Workspace']), true, 'literal Windows percent names are retained');
  }
});

test('raw deny fingerprints match identity bytes with no parseable path in every representation', () => {
  const roots = ['Q:/Author Workspace', 'Q:/Users/Unique Author/runtime/bin'];
  const fingerprints = authorRootFingerprints(roots);
  assert.ok(fingerprints.includes('Q:/Users/Unique Author/runtime/bin'));
  assert.ok(fingerprints.includes('runtime/bin'));
  assert.ok(fingerprints.includes('Unique Author'), 'generic trailing directories do not erase identity');
  assert.equal(fingerprints.includes('bin'), false, 'a generic folder alone is not distinctive');
  for (const [root, identity] of [['Q:/Author Workspace', 'AUTHOR WORKSPACE'], ['Q:/Équipe Ω', 'ÉQUIPE Ω']] as const) {
    const filter = authorRootBackstop([root]);
    for (const value of [`opaque[]${identity}!?opaque`, `opaque[]${percentBytes(identity)}!?opaque`]) {
      assert.equal(containsProtectedAuthorPath(value, [root]), false, 'no path parser can supply this backstop');
      for (const encoding of ['utf8', 'utf16le'] as const) for (const alignment of [0, 1]) {
        const bytes = Buffer.concat([Buffer.alloc(alignment), Buffer.from(value, encoding)]);
        assert.equal(filter.test(bytes), true, `${root}: ${encoding}@${alignment}`);
      }
    }
    const encodedUtf16 = [...Buffer.from(identity, 'utf16le')].map(b => `%${b.toString(16).padStart(2, '0')}`).join('');
    assert.equal(filter.test(Buffer.from(encodedUtf16)), true, 'fully percent-encoded UTF-16 bytes');
  }
  assert.equal(authorRootBackstop(['Q:/Author Workspace']).test(Buffer.from('unrelated supplier runtime')), false);
});

test('non-path identity hits remain blocking at gate and generator, including across chunk boundaries', async t => {
  const check = await verifier(t);
  for (const encoding of ['utf8', 'utf16le'] as const) for (const alignment of [0, 1]) for (const encoded of [false, true]) {
    const text = encoded ? percentBytes('aUtHoR wOrKsPaCe') : 'aUtHoR wOrKsPaCe';
    const bytes = Buffer.alloc(1049000);
    Buffer.from('R:/publisher/build/source.cpp\0').copy(bytes, 100);
    // Deliberately no absolute author path: the independent raw-byte layer must decide this case.
    Buffer.from(`opaque[]${text}!?opaque\0`, encoding).copy(bytes, 1048558 + alignment);
    await check(bytes, `${encoding}@${alignment} encoded=${encoded}`);
  }
});

test('package input folder names are generic while their protected staging identities still block', () => {
  for (const leaf of ['input', 'inputs']) {
    const stage = `C:/Users/author/workspace/build/package-inputs/p-8c39/${leaf}`;
    assert.deepEqual(authorRootFingerprints([stage]), [stage, `p-8c39/${leaf}`, 'p-8c39']);
    const filter = authorRootBackstop([stage]);
    assert.equal(filter.test(Buffer.from('model_inputs; input_shapes; supplier input', 'utf8')), false);
    for (const value of [stage, `p-8c39/${leaf}`, 'p-8c39']) {
      assert.equal(filter.test(Buffer.from(value, 'utf8')), true);
      assert.equal(filter.test(Buffer.from(value, 'utf16le')), true);
    }
  }
});

test('a generic folder at a filesystem root does not become a bare fingerprint', () => {
  for (const leaf of ['input', 'inputs', 'output', 'dist']) for (const prefix of ['Q:', '']) {
    const root = `${prefix}/${leaf}`;
    assert.deepEqual(authorRootFingerprints([root]), [root]);
    const filter = authorRootBackstop([root]);
    assert.equal(filter.test(Buffer.from(`supplier model_${leaf}`, 'utf8')), false);
    assert.equal(filter.test(Buffer.from(root, 'utf8')), true);
  }
});

test('a build-configuration or output folder name is not an author fingerprint; the folders above it still are', () => {
  const host = 'C:/Users/author/workspace/build/native/h-1234abcd/b-p1/Release', app = 'C:/Users/author/workspace/projects/core/demo-app/dist';
  assert.deepEqual(authorRootFingerprints([host]), [host, 'b-p1/Release', 'b-p1']);
  assert.deepEqual(authorRootFingerprints([app]), [app, 'demo-app/dist', 'demo-app']);
  // Supplier binaries name their own build configuration and output folders everywhere.
  const supplier = Buffer.from('E:\\_work\\onnxruntime\\build\\Windows\\Release\\Release\\onnxruntime.pdb\0D:\\a\\opencv\\dist\\x64\\vc17\0', 'latin1');
  assert.equal(authorRootBackstop([host, app]).test(supplier), false);
  assert.equal(authorRootBackstop([host, app]).test(Buffer.from('C:\\x\\h-1234abcd\\b-p1\\Release\\app-host.pdb', 'latin1')), true);
  assert.equal(authorRootBackstop([host, app]).test(Buffer.from('/srv/demo-app/index.html', 'latin1')), true);
});

test('native package fixture roots do not collide with supplier strings', () => {
  const root = 'Q:/Build/prerequisite-fixture-7a8c';
  const { app, sourceRoot, generation, userRoot } = surfacePackageFixturePaths(root);
  const roots = [root, app, sourceRoot, generation, userRoot];
  const filter = authorRootBackstop(roots);
  for (const word of ['app', 'layer', 'g1']) {
    assert.equal(filter.test(Buffer.from(`supplier_${word}\0`)), false, word);
  }
  for (const authorPath of roots) {
    assert.equal(filter.test(Buffer.from(`${authorPath}/private-source.cpp\0`, 'utf16le')), true, authorPath);
  }
});
