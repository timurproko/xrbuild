import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { reviewFixture } from './vendor-review.fixture.ts';
import { generateVendorPathReviews } from '../src/vendor-path-review-generator.ts';
import { createVendorReviewContext, checkedVendorReviewContext } from '../src/vendor-path-reviews.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { digest } from '../src/package-content.ts';

async function fixture(t: TestContext, id = 'supplier.1.2.3') {
  const f = await reviewFixture(t, 'R:/publisher/build/source.cpp\0');
  const dep = { id, kind: 'file', dest: 'supplier/library.dll' };
  await f.write('owner/deps.json', { sources: [dep] });
  f.review.dependency = id; f.manifest.files[0].from = `dependency:${id}`;
  const input = { dependency: id, dependencyPath: 'library.dll', path: 'library.dll' };
  const generate = (files = [input]) => generateVendorPathReviews({ ...f.context, files, reason: 'Reviewed supplier build metadata' });
  return { ...f, dep, input, generate };
}

test('file dependency candidates and resolver use the exact destination pin and dotted identity', async t => {
  const f = await fixture(t), generated = await f.generate();
  assert.equal(generated.declaration!.files[0].sha256, f.hash);
  assert.equal(generated.audit.files[0].occurrences.length, 1);
  f.manifest.vendorPathExceptions = generated.declaration;
  const plan = await f.read(), root = path.join(f.root, 'staged'), target = 'runtime/library.dll';
  await f.write(`staged/${target}`, await fs.readFile(f.source));
  const declared = { [target]: f.hash };
  const context = await createVendorReviewContext(root, declared, [{ content: plan, destinations: { 'library.dll': target } }], []);
  await verifyDelivery(root, declared, () => {}, 'package', undefined, context);
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': '0'.repeat(64) });
  await assert.rejects(checkedVendorReviewContext(root, declared, context), /pins/);
});

test('IDs follow exact declaration lookup, not a review-only regex or filesystem interpretation', async t => {
  const f = await fixture(t);
  for (const id of ['supplier.1.2.3', '_supplier', '-supplier', 'a'.repeat(129), '@scope/supplier', '../supplier', 'supplier with space']) {
    await f.write('owner/deps.json', [{ ...f.dep, id }]);
    const generated = await f.generate([{ ...f.input, dependency: id }]);
    f.manifest.vendorPathExceptions = generated.declaration; f.manifest.files[0].from = `dependency:${id}`;
    assert.equal((await f.read()).files[0].source, f.source, id);
  }
  await f.write('owner/deps.json', [f.dep]);
  await assert.rejects(f.generate([{ ...f.input, dependency: '../missing' }]), /unique/);
  await f.write('owner/deps.json', [f.dep, f.dep]);
  await assert.rejects(f.generate(), /unique/);
  f.manifest.files[0].from = `dependency:${f.dep.id}`;
  await assert.rejects(f.read(), /unique/);
});

test('file pins cannot be replaced by child keys or an archive stamp', async t => {
  const f = await fixture(t);
  for (const pins of [{}, { 'supplier/library.dll/library.dll': f.hash }, { [`archive:${f.dep.id}`]: f.hash }]) {
    await f.write('owner/deps.lock.json', pins);
    await assert.rejects(f.generate(), /independent/);
    await assert.rejects(f.read(), /pin/);
  }
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': '0'.repeat(64), [`archive:${f.dep.id}`]: f.hash });
  await assert.rejects(f.read(), /pin/, 'an unrelated archive key never disables a file pin check');
});

test('file projections never enumerate siblings and refuse other basenames, children and directories', async t => {
  const f = await fixture(t);
  await f.write('dependencies/supplier/other.dll', await fs.readFile(f.source));
  delete f.manifest.vendorPathExceptions;
  f.manifest.files[0].include = ['**/*'];
  assert.deepEqual((await f.read()).files.map(file => file.relative), ['library.dll']);
  for (const dependencyPath of ['other.dll', 'library.dll/child.dll', 'supplier/library.dll']) {
    await assert.rejects(f.generate([{ ...f.input, dependencyPath }]), /exact declared file/);
    f.manifest.files[0].include = [dependencyPath];
    await assert.rejects(f.read(), /missing declared/);
  }
  f.manifest.files[0].include = ['library.dll'];
  await fs.unlink(f.source); await fs.mkdir(f.source); await fs.writeFile(path.join(f.source, 'nested.dll'), 'supplier');
  await assert.rejects(f.generate(), /regular|unlinked/);
  await assert.rejects(f.read(), /regular|unlinked/);
});

test('explicit file mapping and another dependency cannot borrow matching bytes', async t => {
  const f = await fixture(t), generated = await f.generate();
  f.manifest.vendorPathExceptions = generated.declaration;
  generated.declaration!.files[0].dependencyPath = 'other.dll';
  await assert.rejects(f.read(), /mapping/);
  generated.declaration!.files[0].dependencyPath = 'library.dll';
  generated.declaration!.files[0].dependency = 'other';
  await f.write('dependencies/other/library.dll', await fs.readFile(f.source));
  await f.write('owner/deps.json', [f.dep, { id: 'other', kind: 'file', dest: 'other/library.dll' }]);
  await f.write('owner/deps.lock.json', { 'supplier/library.dll': f.hash, 'other/library.dll': f.hash });
  await assert.rejects(f.read(), /Unused|non-dependency/);
});

test('file-kind generation cannot bless author identity, credentials, keys, branding or sensitive names', async t => {
  const f = await fixture(t);
  for (const text of [`${f.root.replaceAll('\\', '/')}/author/private.cpp`, `opaque[]${path.basename(f.root)}!?opaque`, 'password=actual-secret-value', '-----BEGIN PRIVATE KEY-----', 'XRBuild tooling']) {
    await fs.writeFile(f.source, `R:/publisher/build/source.cpp\0${text}\0`);
    await f.write('owner/deps.lock.json', { 'supplier/library.dll': await digest(f.source) });
    await assert.rejects(f.generate(), /Protected finding/);
  }
  for (const name of ['private.key', '.hidden.dll', 'keys/library.dll']) await assert.rejects(f.generate([{ ...f.input, path: name }]), /sensitive|forbidden/);
});

test('one supplier pin can issue separate exact review records for multiple destinations', async t => {
  const f = await fixture(t);
  const generated = await f.generate([f.input, { ...f.input, path: 'engine/library.dll' }]);
  f.manifest.vendorPathExceptions = generated.declaration;
  f.manifest.files.push({ ...f.manifest.files[0], to: 'engine' });
  const plan = await f.read(), root = path.join(f.root, 'staged'), declared: Record<string, string> = {}, destinations: Record<string, string> = {};
  for (const file of plan.files) {
    const target = `runtime/${file.relative}`;
    await f.write(`staged/${target}`, await fs.readFile(f.source)); declared[target] = f.hash; destinations[file.relative] = target;
  }
  const context = await createVendorReviewContext(root, declared, [{ content: plan, destinations }], []);
  await verifyDelivery(root, declared, () => {}, 'package', undefined, context);
  await f.write('staged/runtime/engine/library.dll', 'changed second copy');
  await assert.rejects(verifyDelivery(root, declared, () => {}, 'package', undefined, context), /content changed|exact finding/);
});
