// Supply the exact neutral runtime as an ordinary local package, never as a Vite source alias.
import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { buildInventory } from './embedded-inputs.ts';
import { containedPath } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';

export const RUNTIME_PACKAGE = '.app-runtime';
/** The vendoring boundary: which runtime package files (posix, relative to packages/runtime) an app copy holds. */
export const isRuntimeFile = (name: string) => name === 'package.json' || name === 'README.md' || name.startsWith('src/');
export async function runtimeDeclaration(core: string) {
  return JSON.parse(await fs.readFile(await containedPath(core, 'packages/runtime/package.json'), 'utf8'));
}
export async function assertAppRuntime(core: string, destination: string): Promise<void> {
  const source = await containedPath(core, 'packages/runtime');
  const expected = await buildInventory(source, true, ['test']);
  const files = expected.files.filter(isRuntimeFile);
  const actual = await buildInventory(destination, true);
  if (JSON.stringify(actual.files) !== JSON.stringify(files) || files.some(file => actual.hashes[file] !== expected.hashes[file])) throw new Error('Managed app runtime is missing or changed; refresh the working generation');
}
export async function copyAppRuntime(core: string, owner: string, destination: string, beforeCopy: (files: string[]) => void = () => {}): Promise<string[]> {
  const source = await containedPath(core, 'packages/runtime');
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
    await fs.copyFile(from, to, constants.COPYFILE_EXCL);
  }
  if ((await buildInventory(source, true, ['test'])).fingerprint !== tree.fingerprint) throw new Error('App runtime changed while copying; retry');
  return files;
}
