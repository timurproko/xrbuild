import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { digest } from '../src/package-content.ts';
import { readPluginPayload } from '../src/plugin-payload.ts';
import { createVendorReviewContext, summarizePathFindings } from '../src/vendor-path-reviews.ts';
import { generateVendorPathReviews, vendorPathReviewCli, reviewInputsFromCatalog } from '../src/vendor-path-review-generator.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { reviewFixture } from './vendor-review.fixture.ts';
import { peFixture } from './pe.fixture.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, resolveMeshRuntime, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { AUTHOR_DOT_SEGMENT_ALIASES, AUTHOR_PATH_ENCODINGS, authorAliasPE } from './vendor-author-path.fixture.ts';

test('generator handles 640 exact findings across eight files with compact records and complete review audit', async t => {
  const f = await reviewFixture(t), inputs = [], pins: Record<string, string> = {};
  for (let i = 0; i < 8; i++) {
    const dependencyPath = `library${i}.dll`, relative = `runtime/${dependencyPath}`;
    const bytes = Buffer.concat([peFixture(), Buffer.from(Array.from({ length: 80 }, (_, n) => `R:/publisher/build/unit${n}.cpp\0`).join(''))]);
    const file = await f.write(`dependencies/supplier/${dependencyPath}`, bytes);
    pins[`supplier/${dependencyPath}`] = await digest(file);
    inputs.push({ dependency: 'supplier', dependencyPath, path: dependencyPath });
    await f.write(`staged/${relative}`, bytes);
  }
  await f.write('owner/deps.lock.json', pins);
  const generated = await generateVendorPathReviews({ ...f.context, files: inputs, reason: 'Reviewed supplier build-path inventory' });
  assert.ok(generated.declaration);
  assert.equal(generated.declaration.files.length, 8);
  assert.equal(generated.declaration.files.reduce((n, f) => n + f.findings.count, 0), 640);
  assert.ok(Buffer.byteLength(JSON.stringify(generated.declaration)) < 4096);
  for (const audit of generated.audit.files) assert.deepEqual(audit.review.findings, summarizePathFindings(audit.occurrences));
  assert.equal(generated.audit.status, 'candidate-requires-repository-review');
  const manifest = { version: 2, files: [{ from: 'dependency:supplier', include: inputs.map(f => f.path), redistributable: true }], vendorPathExceptions: generated.declaration };
  const plan = await readPluginPayload(path.join(f.root, 'owner/bin'), manifest, f.context);
  const declared = Object.fromEntries(plan.files.map(f => [`runtime/${f.relative}`, f.hash]));
  const token = await createVendorReviewContext(path.join(f.root, 'staged'), declared, [{ content: plan, destinations: Object.fromEntries(plan.files.map(f => [f.relative, `runtime/${f.relative}`])) }], []);
  await verifyDelivery(path.join(f.root, 'staged'), declared, () => {}, 'package', undefined, token);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.root, 'owner/deps.lock.json'), 'utf8')), pins);
});

test('generator refuses non-pinned, author, secret and marker findings rather than blessing them', async t => {
  const f = await reviewFixture(t, 'R:/publisher/build/source.cpp\0');
  const options = { ...f.context, files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }], reason: 'Supplier build metadata' };
  await f.write('owner/deps.lock.json', {}); await assert.rejects(generateVendorPathReviews(options), /independent/);
  for (const content of [`${f.root.replaceAll('\\', '/')}/author/private.cpp\0`, 'R:/publisher/build/source.cpp\0XRBuild', 'R:/publisher/build/source.cpp\0-----BEGIN PRIVATE KEY-----', 'R:/publisher/build/source.cpp\0password=secret-value']) {
    await fs.writeFile(f.source, content); await f.write('owner/deps.lock.json', { 'supplier/library.dll': await digest(f.source) });
    await assert.rejects(generateVendorPathReviews({ ...options, protectedRoots: [f.root] }), /Protected finding/);
  }
  await assert.rejects(generateVendorPathReviews({ ...options, files: [{ ...options.files[0], dependencyPath: '../outside.dll' }] }), /forbidden/);
});

test('generator refuses dot-segment author aliases in slash, escaped, encoded and UTF-16 forms', async t => {
  for (const text of AUTHOR_DOT_SEGMENT_ALIASES) for (const { encoding, offset } of AUTHOR_PATH_ENCODINGS) {
    const f = await reviewFixture(t, authorAliasPE(text, encoding, offset));
    await assert.rejects(generateVendorPathReviews({ ...f.context,
      files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }],
      reason: 'Supplier build metadata', protectedRoots: ['Q:/Author Workspace'],
    }), /Protected finding/, `${encoding}@${offset}: ${text}`);
  }
  const upstream = await reviewFixture(t, authorAliasPE('R:/Publisher/../Supplier/source.cpp', 'latin1', 3001));
  const candidate = await generateVendorPathReviews({ ...upstream.context,
    files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }],
    reason: 'Supplier build metadata', protectedRoots: ['Q:/Author Workspace'],
  });
  assert.ok(candidate.declaration, 'unrelated supplier dot segments remain reviewable');
});

test('explicit generator CLI writes new candidate/audit files only and never overwrites inputs', async t => {
  const f = await reviewFixture(t, 'R:/publisher/build/source.cpp\0');
  const mapping = await f.write('mapping.json', { version: 1, files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }] });
  const out = path.join(f.root, 'candidate.json'), audit = path.join(f.root, 'audit.json');
  const args = ['--owner', f.context.sourceRoot, '--dependencies', f.context.dependencyRoot, '--files', mapping, '--reason', 'Supplier build metadata', '--out', out, '--audit', audit];
  await vendorPathReviewCli(args);
  assert.equal(JSON.parse(await fs.readFile(out, 'utf8')).files[0].findings.count, 1);
  assert.equal(JSON.parse(await fs.readFile(audit, 'utf8')).files[0].occurrences[0].value, 'R:/publisher/build/source.cpp');
  const original = await fs.readFile(out, 'utf8');
  await assert.rejects(vendorPathReviewCli(args), /EEXIST/);
  assert.equal(await fs.readFile(out, 'utf8'), original);
  const cli = path.join(import.meta.dirname, '../src/vendor-path-review-generator.ts');
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr); assert.match(help.stdout, /--files/);
  const run = spawnSync(process.execPath, [cli, ...args.map(v => v === out ? path.join(f.root, 'cli.json') : v === audit ? path.join(f.root, 'cli-audit.json') : v)], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr); assert.match(run.stdout, /Repository review is required/);
});

test('coarse catalogues select only packaged path-only inputs and never replace pins or exact rescanning', async t => {
  const f = await reviewFixture(t, 'R:/publisher/build/source.cpp\0');
  const row = { path: 'library.dll', sha256: f.hash, packaged: true, findings: ['absolute author path'] };
  const catalogue = { version: 1, generation: 'cpu1', coreRevision: 'a'.repeat(40), scope: 'Selected files', files: [row, { ...row, path: 'omitted.exe', packaged: false, findings: ['build-tool marker'] }] };
  assert.deepEqual(reviewInputsFromCatalog(catalogue, 'supplier', 'cpu'), [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'cpu/library.dll', sha256: f.hash }]);
  assert.throws(() => reviewInputsFromCatalog({ ...catalogue, files: [{ ...row, findings: ['build-tool marker'] }] }, 'supplier'), /prohibited/);
  assert.throws(() => reviewInputsFromCatalog({ ...catalogue, files: [{ ...row, sha256: undefined }] }, 'supplier'), /SHA-256/);
  await assert.rejects(generateVendorPathReviews({ ...f.context, files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll', sha256: '0'.repeat(64) }], reason: 'Supplier build metadata' }), /catalogue hash/);
});

test('clean supplier files produce no stale reviews and cancellation cannot produce approval', async t => {
  const f = await reviewFixture(t, 'neutral supplier data');
  const options = { ...f.context, files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }], reason: 'Supplier build metadata' };
  assert.equal((await generateVendorPathReviews(options)).declaration, null);
  const abort = new AbortController(); abort.abort();
  await assert.rejects(generateVendorPathReviews({ ...options, signal: abort.signal }), /abort/i);
});

for (const kind of ['dir', 'file']) test(`prepared runtime copies require both verified receipt and independent supplier ${kind} pins/mapping`, async t => {
  const f = await reviewFixture(t, 'R:/publisher/build/source.cpp\0');
  await f.write('owner/deps.json', [{ id: 'supplier', kind, dest: kind === 'file' ? 'supplier/library.dll' : 'supplier' }]);
  const generated = await generateVendorPathReviews({ ...f.context, files: [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }], reason: 'Supplier build metadata' });
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  const runtime = path.join(f.root, 'user/plugins/surface/cpu1'), owner = { owner: 'workspace:surface', sourceRoot: f.context.sourceRoot, declaration };
  await f.write('user/plugins/surface/cpu1/worker.exe', 'neutral worker');
  await f.write('user/plugins/surface/cpu1/LICENSE.txt', 'Supplier distribution notice');
  await f.write('user/plugins/surface/cpu1/library.dll', await fs.readFile(f.source));
  const payload = { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'LICENSE.txt', 'library.dll'], redistributable: true }], vendorPathExceptions: generated.declaration };
  await f.write('owner/xrb-mesh-payload.json', payload);
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt(owner, runtime));
  const checked = await resolveMeshRuntime(owner, { verify: true, userRoot: path.join(f.root, 'user') });
  const read = (proof?: object, root = runtime) => readPluginPayload(path.join(f.root, 'owner/bin'), payload, f.context, root, { verifiedRuntime: proof });
  await assert.rejects(read(), /non-dependency/);
  await assert.rejects(read({}), /provenance/);
  const plan = await read(checked.verification);
  assert.ok(plan.files.find(f => f.relative === 'library.dll')!.runtimeProof);
  const canonical = await read(checked.verification, checked.cwd);
  const alias = process.platform === 'win32' && /^[a-z]:/i.test(checked.cwd)
    ? (checked.cwd[0] === checked.cwd[0].toLowerCase() ? checked.cwd[0].toUpperCase() : checked.cwd[0].toLowerCase()) + checked.cwd.slice(1)
    : path.join(runtime, '.');
  assert.equal(await fs.realpath(alias), checked.cwd, 'the alias must identify the verified physical runtime');
  const aliased = await read(checked.verification, alias);
  const inventory = (value: typeof plan) => value.files.map(f => [f.relative, f.hash]);
  assert.deepEqual(inventory(plan), inventory(canonical), 'short-name and long-name roots retain exact membership and hashes');
  assert.deepEqual(inventory(aliased), inventory(canonical), 'drive spelling never changes receipt or supplier-pin requirements');
  const root = path.join(f.root, 'staged'), declared = Object.fromEntries(plan.files.map(f => [`runtime/${f.relative}`, f.hash]));
  for (const file of plan.files) await f.write(`staged/runtime/${file.relative}`, await fs.readFile(file.source!));
  const context = await createVendorReviewContext(root, declared, [{ content: plan, destinations: Object.fromEntries(plan.files.map(f => [f.relative, `runtime/${f.relative}`])) }], [runtime]);
  await verifyDelivery(root, declared, () => {}, 'package', undefined, context);
  const different = path.join(f.root, 'other-runtime'); await fs.cp(runtime, different, { recursive: true });
  await assert.rejects(read(checked.verification, different), /provenance/, 'equal bytes at another root do not inherit proof');
  const linked = path.join(f.root, 'runtime-link'); await fs.symlink(checked.cwd, linked, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(read(checked.verification, linked), /unlinked|provenance/, 'canonical identity never legitimizes a linked root');
  await f.write('owner/deps.lock.json', {});
  await assert.rejects(read(checked.verification), /pin/);
});
