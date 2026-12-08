import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspectZip } from '../src/artifact-zip.ts';
import { writeStoredZip, STORED_ZIP_MAX_MEMBERS, type StoredMember } from '../src/zip-writer.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
// Shared with native/packaged-mesh-tests: the host must unpack exactly what this writer produces.
export const FIXTURE = path.join(here, '../../../native/packaged-mesh-tests/fixtures/runtime.zip');
export const FIXTURE_FILES: Record<string, string> = { 'worker.txt': 'worker bytes\n', 'pkg/a/__init__.py': '', 'pkg/b/__init__.py': '', 'pkg/b/data.bin': 'zz'.repeat(300), 'Z-upper.txt': 'upper' };
const sha = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');

async function scratch(t: { after(fn: () => Promise<void>): void }, name: string) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), name));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  return root;
}
async function sources(root: string, files: Record<string, string>, order = Object.keys(files)) {
  const members: StoredMember[] = [];
  for (const name of order) {
    const source = path.join(root, ...name.split('/'));
    await fs.mkdir(path.dirname(source), { recursive: true }); await fs.writeFile(source, files[name]);
    members.push({ name, source, hash: sha(files[name]) });
  }
  return members;
}

test('stored archives are reproducible and readable as standard ZIP', async t => {
  const root = await scratch(t, 'zip-stored-');
  const first = await sources(path.join(root, 'a'), FIXTURE_FILES);
  const secondOrder = Object.keys(FIXTURE_FILES).reverse();
  const second = await sources(path.join(root, 'b'), FIXTURE_FILES, secondOrder);
  for (const member of second) await fs.utimes(member.source, new Date(2031, 4, 5), new Date(2031, 4, 5));
  const one = await writeStoredZip(first, path.join(root, 'one.zip'), 'mesh runtime');
  const two = await writeStoredZip(second.reverse(), path.join(root, 'two.zip'), 'mesh runtime');
  assert.equal(one.sha256, two.sha256);
  assert.deepEqual(await fs.readFile(path.join(root, 'one.zip')), await fs.readFile(path.join(root, 'two.zip')));
  assert.equal(one.size, (await fs.stat(path.join(root, 'one.zip'))).size);
  assert.equal(one.sha256, sha(await fs.readFile(path.join(root, 'one.zip'))));
  const read: Record<string, string> = {}, names: string[] = [];
  await inspectZip(path.join(root, 'one.zip'), async (name, bytes) => { const parts: Buffer[] = []; for await (const c of bytes) parts.push(c); read[name] = Buffer.concat(parts).toString('utf8'); names.push(name); });
  assert.deepEqual(read, FIXTURE_FILES);
  assert.deepEqual(names, [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))));
  const bytes = await fs.readFile(path.join(root, 'one.zip'));
  assert.equal(bytes.readUInt16LE(8), 0, 'first member is stored');
  assert.equal(bytes.readUInt16LE(6), 0x0800, 'only the UTF-8 flag');
  assert.equal(bytes.readUInt16LE(10), 0); assert.equal(bytes.readUInt16LE(12), 33, 'fixed 1980-01-01 time');
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50, 'nothing follows the end record');
});

test('the writer reproduces the archive fixture shared with the native host tests', async t => {
  const root = await scratch(t, 'zip-fixture-');
  const written = path.join(root, 'runtime.zip');
  await writeStoredZip(await sources(root, FIXTURE_FILES), written, 'mesh runtime');
  if (process.env.XRB_UPDATE_FIXTURES === '1') await fs.copyFile(written, FIXTURE);
  assert.deepEqual(await fs.readFile(written), await fs.readFile(FIXTURE), 'run with XRB_UPDATE_FIXTURES=1 to refresh after a reviewed format change');
});

test('stored archives refuse changed bytes, unsafe names and the classic limits with clear messages', async t => {
  const root = await scratch(t, 'zip-refuse-');
  const [member] = await sources(root, { 'a.txt': 'a' });
  await assert.rejects(writeStoredZip([{ ...member, hash: sha('b') }], path.join(root, 'x.zip'), 'mesh runtime'), /a\.txt changed while it was archived/);
  await assert.rejects(fs.stat(path.join(root, 'x.zip')), /ENOENT/, 'a failed archive is removed');
  for (const name of ['../a', '/a', 'a\\b', 'c:a', 'a//b', './a'])
    await assert.rejects(writeStoredZip([{ ...member, name }], path.join(root, 'y.zip'), 'mesh runtime'), /unsafe archive member name/);
  await assert.rejects(writeStoredZip([member, { ...member, name: 'A.TXT' }], path.join(root, 'y.zip'), 'mesh runtime'), /duplicate archive member/);
  for (const name of ['runtime.zip', 'Mesh.JSON'])
    await assert.rejects(writeStoredZip([{ ...member, name }], path.join(root, 'y.zip'), 'mesh runtime', { reserved: ['runtime.zip', 'mesh.json'] }), /cannot be named .*reserved beside the archive/);
  const many = Array.from({ length: STORED_ZIP_MAX_MEMBERS + 1 }, (_, i) => ({ ...member, name: `f${i}` }));
  await assert.rejects(writeStoredZip(many, path.join(root, 'y.zip'), 'mesh runtime'), /mesh runtime has 32,769 files; an archived runtime holds at most 32,768 .*65,535 members/);
  await assert.rejects(writeStoredZip([member], path.join(root, 'y.zip'), 'mesh runtime', { limitBytes: 64 }), /must stay below 4 GiB \(the classic ZIP limit\)/);
  await assert.rejects(fs.stat(path.join(root, 'y.zip')), /ENOENT/, 'limits refuse before writing');
  await fs.writeFile(path.join(root, 'exists.zip'), '');
  await assert.rejects(writeStoredZip([member], path.join(root, 'exists.zip'), 'mesh runtime'), /EEXIST/);
});
