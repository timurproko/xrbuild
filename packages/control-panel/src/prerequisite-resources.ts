// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

// Audited core bytes, not a plugin declaration or path-prefix waiver. Marker occurrences are internal selectors/classes/events only.
export const AUDITED_SETUP_RESOURCES = Object.freeze({
  'setup.mjs': ['50b2619c1976c26004a84633e53379a9a287e4e15709320a5091cb2124ef82e5', 59, 'd156e6abd31110928d355cf2621a21d778eeb307dc86679be434fca251783687'],
  'design-system.css': ['b0721f8d4b3066488ef1368c217e4f712fadd40b932bf132dbc1928d4db79017', 892, 'c817b42b6c5da31df2bc4859e4fbd335c14ab1ea36946226f5f93887ec64da31'],
  'style.css': ['2af923f30e2f886f26ea2557776669cd8b480a173890c39e4ab128fed4566757', 42, 'ded9dfa4d0c36a3c7f2d54010ec28bec7eac45c5acefb3620d16c1c8be746f2c'],
  'hands.css': ['b409e3854ca17c5d73ed97922553f508a17ab013d4f156c7b770e1896285e587', 46, '9c3182699b92dc2af76984e33e8184c294a1fd120fcf312eb24668281b8c5a47'],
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
