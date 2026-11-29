// Supply the exact neutral runtime as an ordinary local package, never as a Vite source alias.
import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { buildInventory } from './embedded-inputs.ts';
import { containedPath } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';

export const RUNTIME_PACKAGE = '.app-runtime';
export async function runtimeDeclaration(core: string) {
  return JSON.parse(await fs.readFile(await containedPath(core, 'packages/runtime/package.json'), 'utf8'));
}
export async function copyAppRuntime(core: string, owner: string, destination: string): Promise<string[]> {
  const source = await containedPath(core, 'packages/runtime');
  const tree = await buildInventory(source, true, ['test']);
  // The package's files allowlist is also the vendoring boundary.
  const files = tree.files.filter(name => name === 'package.json' || name === 'README.md' || name.startsWith('src/'));
  assertWritablePath(core, owner, destination);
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
