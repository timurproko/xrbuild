// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

// Audited core bytes, not a plugin declaration or path-prefix waiver. Marker occurrences are internal selectors/classes/events only.
export const AUDITED_SETUP_RESOURCES = Object.freeze({
  'setup.mjs': ['57df9cfd1fb63677a1019916507161c9196b5c255c5c72d959d02653574c7ecf', 58, '9034c7e7216c579b24c2694c42ebfba6240dfcf5fbb46baf30dc5d5e27d71a9c'],
  'design-system.css': ['ef0f4bb48c262cb536d0be27dddc8876f1b7b311876d180d43d3cc8aa9f9737e', 890, '302a69537b66f265684bc7d06df3d7501e26d76c0739af162abd9440747be47b'],
  'style.css': ['2af923f30e2f886f26ea2557776669cd8b480a173890c39e4ab128fed4566757', 42, 'ded9dfa4d0c36a3c7f2d54010ec28bec7eac45c5acefb3620d16c1c8be746f2c'],
  'hands.css': ['a951c23e5476b702216371ff1892ac5fc07f20e667ae879a2b3f26eea28d9424', 46, '438bad464f22eb0b941fb0e591a0b0adaf38064b49b893662c7a53d35bfde2f4'],
  'index.html': ['9b16bb96170e355b2a1bc01acb08fd9196a50d3e385c840727b57ce0ab56639c', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
} as const);
Object.values(AUDITED_SETUP_RESOURCES).forEach(Object.freeze);
const bundles = new WeakSet<object>();
const contexts = new WeakMap<object, { root: string; bundle: Awaited<ReturnType<typeof buildPrerequisiteResources>> }>();
export const SETUP_RESOURCE_PREFIX = 'runtime/prerequisites/';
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
  for (const name of ['design-system.css', 'style.css', 'hands.css']) files[name] = (await read(path.join(ui, name))).replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  files['index.html'] = '<!doctype html><meta charset="utf-8"><title>Install prerequisites</title><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="hands.css">';
  const verify = async () => { for (const [file, hash] of inputs) if (await digest(file, signal) !== hash) throw new Error('Core prerequisite view changed during delivery'); };
  await verify();
  for (const [name, text] of Object.entries(files)) {
    const expected = AUDITED_SETUP_RESOURCES[name as keyof typeof AUDITED_SETUP_RESOURCES];
    const markers = [...text.matchAll(/(?:xr[ -]?build|@xr-build|xrb[-_])/gi)].map(m => [m.index, m[0]]);
    if (!expected || resourceHash(text) !== expected[0] || markers.length !== expected[1] || resourceHash(JSON.stringify(markers)) !== expected[2])
      throw new Error('Core prerequisite resource changed: review exact bytes and non-visible identifiers before delivery');
  }
  const result = Object.freeze({ files: Object.freeze(files), hashes: Object.freeze(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, resourceHash(bytes)]))), verify });
  bundles.add(result); return result;
}

/** Internal authority: neither this token nor source paths are serialized into target options. */
export async function bindPrerequisiteResources(bundle: Awaited<ReturnType<typeof buildPrerequisiteResources>>, root: string, inventory: Readonly<Record<string, string>>) {
  if (!bundles.has(bundle)) throw new Error('Unproven core prerequisite resources');
  await bundle.verify();
  for (const [name, hash] of Object.entries(bundle.hashes)) if (inventory[SETUP_RESOURCE_PREFIX + name] !== hash) throw new Error('Prerequisite resource mapping changed');
  const context = Object.freeze({}); contexts.set(context, { root: await plainPath(root), bundle }); return context;
}
export async function checkedPrerequisiteResources(root: string, inventory: Readonly<Record<string, string>>, context?: object): Promise<ReadonlySet<string>> {
  if (!context) return new Set();
  const record = contexts.get(context);
  if (!record || record.root !== path.resolve(root)) throw new Error('Invalid core prerequisite resource authority');
  await record.bundle.verify();
  const paths = new Set<string>();
  for (const [name, hash] of Object.entries(record.bundle.hashes)) {
    const relative = SETUP_RESOURCE_PREFIX + name;
    if (inventory[relative] !== hash || await digest(path.join(root, relative)) !== hash) throw new Error('Core prerequisite resource hash or destination changed');
    paths.add(relative);
  }
  return paths;
}
