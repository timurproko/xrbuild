import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { TestContext } from 'node:test';
import { digest } from '../src/package-content.ts';
import { readPluginPayload } from '../src/plugin-payload.ts';

export async function reviewFixture(t: TestContext, data: Buffer | string = 'supplier library') {
  const scratch = process.env.XRB_TEST_ROOT ?? os.tmpdir();
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'vendor-review-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (relative: string, value: any) => {
    const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file;
  };
  const source = await write('dependencies/supplier/library.dll', data), hash = await digest(source);
  await write('owner/deps.json', [{ id: 'supplier', kind: 'dir', dest: 'supplier' }]);
  await write('owner/deps.lock.json', { 'supplier/library.dll': hash });
  await fs.mkdir(path.join(root, 'owner/bin'), { recursive: true }); await fs.mkdir(path.join(root, 'staged'), { recursive: true });
  const context = { sourceRoot: path.join(root, 'owner'), dependencyRoot: path.join(root, 'dependencies') };
  const review = { dependency: 'supplier', path: 'library.dll', sha256: hash, findings: { count: 1, sha256: '1'.repeat(64) }, reason: 'Reviewed supplier build metadata; not an author path' };
  const manifest: any = { version: 2, files: [{ from: 'dependency:supplier', include: ['library.dll'], redistributable: true }], vendorPathExceptions: { version: 1, files: [review] } };
  const read = () => readPluginPayload(path.join(root, 'owner/bin'), manifest, context);
  return { root, source, hash, write, context, review, manifest, read };
}
