// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

// Audited core bytes, not a plugin declaration or path-prefix waiver. Marker occurrences are internal selectors/classes/events only.
export const AUDITED_SETUP_RESOURCES = Object.freeze({
  'setup.mjs': ['78a6c538aa751a46941e05318b367e4f0755208ef2d384862cc21443a2ae83ae', 59, 'c6aefc152810c895096d6dc9cdb44c00eed0588541713f7c77dd6082a7498b18'],
  'design-system.css': ['4bb5864858718622bb0d60a904c2906490cf3036ee18ff6ce7aac656f006f397', 910, 'c7892084f31179dc5720a4cbd139f94b9623cab9ce9f1af404f176003f76c186'],
  'style.css': ['a2a3b7c86e5c1576b300b1d99cf47f3cb84654d64292ad21507823b35ecca377', 43, 'b8001a9470f20b47537a7bc43578190bf39aab0fdcd83653b6bdb47d3258ef08'],
  'hands.css': ['d8b6484c2d2b5bdaef4869b76f7e13b9b3d9d527b366b6bb902953199abb8d20', 46, '36b7d4820c4b0e8a25250e1c78b1cc9cddb3713096e077dc75a0d7c62e830eab'],
  'host.css': ['7c0e72e0cb59c11331f6d706dc57ff4a5b5d619dc5b8f0013dd5f7fef595a5ab', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  'index.html': ['d2e37d16a947ee837daeb42a157bafbcae67108daef51ffd826dce20d51044fd', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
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
  // Owner-approved package-host backdrop only. The shared card/cascade stays unchanged;
  // a separate inventoried stylesheet also preserves the native no-inline-style CSP.
  files['host.css'] = 'dialog::backdrop{background:var(--bg)}';
  files['index.html'] = '<!doctype html><meta charset="utf-8"><title>Install prerequisites</title><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="hands.css"><link rel="stylesheet" href="host.css">';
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
