// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

export const resourceHash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export async function buildPrerequisiteResources(signal?: AbortSignal) {
  const ui = path.join(PANEL_DIR, 'ui'), inputs = new Map<string, string>();
  const read = async (file: string) => {
    signal?.throwIfAborted(); await plainPath(file);
    if (!file.startsWith(`${ui}${path.sep}`) || (await fs.stat(file)).size > 4 * 2 ** 20 || inputs.size > 512) throw new Error('Invalid core view resource input');
    const bytes = await fs.readFile(file); inputs.set(file, resourceHash(bytes)); return bytes.toString('utf8');
  };
  const bundled = await build({ entryPoints: [path.join(ui, 'packaged-setup.js')], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'chrome120',
    minify: true, legalComments: 'none', sourcemap: false, plugins: [{ name: 'checked-core-view', setup(builder) {
      builder.onLoad({ filter: /\.js$/ }, async args => ({ contents: await read(args.path), loader: 'js' }));
    } }] });
  const files: Record<string, string> = { 'setup.mjs': bundled.outputFiles![0].text };
  // These are the existing panel cascade, in its existing order. Only non-rendering comments are removed.
  for (const name of ['design-system.css', 'style.css', 'hands.css']) files[name] = (await read(path.join(ui, name))).replace(/\/\*[\s\S]*?\*\//g, '');
  files['index.html'] = '<!doctype html><meta charset="utf-8"><title>Install prerequisites</title><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="hands.css">';
  const verify = async () => { for (const [file, hash] of inputs) if (await digest(file, signal) !== hash) throw new Error('Core prerequisite view changed during delivery'); };
  await verify();
  return { files: Object.freeze(files), hashes: Object.freeze(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, resourceHash(bytes)]))), verify };
}
