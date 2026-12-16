// Supply the exact neutral runtime as an ordinary local package, never as a Vite source alias.
import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildInventory } from './embedded-inputs.ts';
import { containedPath } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';

export const RUNTIME_PACKAGE = '.app-runtime';
/** The runtime's source directory relative to any core root, including fixture cores. */
export const APP_RUNTIME_SOURCE = 'packages/runtime';
/** The vendoring boundary: which runtime package files (posix, relative to packages/runtime) an app copy holds. */
export const isRuntimeFile = (name: string) => name === 'package.json' || name === 'README.md' || name.startsWith('src/');
/** Checkout test helpers are published for core consumers, never in the app-only copy. */
export function appRuntimeBytes(name: string, bytes: Buffer): Buffer {
  if (name !== 'package.json') return bytes;
  const pkg = JSON.parse(bytes.toString('utf8'));
  if (!pkg.exports || typeof pkg.exports !== 'object' || Array.isArray(pkg.exports) || !Object.hasOwn(pkg.exports, './testing')) return bytes;
  delete pkg.exports['./testing'];
  return Buffer.from(JSON.stringify(pkg, null, 2) + '\n');
}
export async function runtimeDeclaration(core: string) {
  return JSON.parse(await fs.readFile(await containedPath(core, `${APP_RUNTIME_SOURCE}/package.json`), 'utf8'));
}
export async function assertAppRuntime(core: string, destination: string): Promise<void> {
  const source = await containedPath(core, APP_RUNTIME_SOURCE);
  const expected = await buildInventory(source, true, ['test']);
  const files = expected.files.filter(isRuntimeFile);
  const manifest = appRuntimeBytes('package.json', await fs.readFile(await containedPath(source, 'package.json')));
  expected.hashes['package.json'] = createHash('sha256').update(manifest).digest('hex');
  const actual = await buildInventory(destination, true);
  if (JSON.stringify(actual.files) !== JSON.stringify(files) || files.some(file => actual.hashes[file] !== expected.hashes[file])) throw new Error('Managed app runtime is missing or changed; refresh the working generation');
}
export async function copyAppRuntime(core: string, owner: string, destination: string, beforeCopy: (files: string[]) => void = () => {}): Promise<string[]> {
  const source = await containedPath(core, APP_RUNTIME_SOURCE);
  const tree = await buildInventory(source, true, ['test']);
  // The package's files allowlist is also the vendoring boundary.
  const files = tree.files.filter(isRuntimeFile);
  assertWritablePath(core, owner, destination);
  beforeCopy(files);
  await fs.mkdir(destination); // Exclusive: never replace user-authored dependencies.
  for (const relative of files) {
    const from = await containedPath(source, relative), to = path.join(destination, relative);
    assertWritablePath(core, owner, to);
    await fs.mkdir(path.dirname(to), { recursive: true });
    if (relative === 'package.json') await fs.writeFile(to, appRuntimeBytes(relative, await fs.readFile(from)), { flag: 'wx' });
    else await fs.copyFile(from, to, constants.COPYFILE_EXCL);
  }
  if ((await buildInventory(source, true, ['test'])).fingerprint !== tree.fingerprint) throw new Error('App runtime changed while copying; retry');
  return files;
}
