// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

import { holdsBuildToolName } from './delivery-scan.ts';

// What the first-run setup dialog may ship. The shared UI changes often, so no byte pin names these files: a resource is
// instead refused for any property the dialog must never have in a customer's package. The integrity chain below (bundle
// authority, inventory hashes, native digest check) is separate and does not read this list.
const CODE_LOADING = /(?<![\w$.])import\s*\(|(?:^|[;}])\s*import\s*(?:[\w$*{]|["'])|(?<![\w$])(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|Worker|SharedWorker|importScripts)(?![\w$])/;
const PANEL_TRANSPORT = /\/api\//;
const OUTSIDE_ADDRESS = /https?:\/\/|(?<![:\w/])\/\/[\w-]+\.[\w-]+/i;
const STYLE_FETCH = /\burl\(\s*(?!["']?data:)|@import/i;
/** Folders (and the two entry files) of the panel's `ui/` that the setup bundle may read, relative to it. */
const SETUP_INPUTS = ['design-system/', 'shared/', 'features/hands/', 'features/console/'];

/** Throws for a setup resource that names the build tool, reaches outside or, in the bundle, loads code or calls the panel. */
export function refuseUnsafeSetupResource(name: string, text: string) {
  const refuse = (why: string) => { throw new Error(`Core prerequisite resource ${name} refused: ${why}`); };
  if (holdsBuildToolName(text, false)) refuse('it names the build tool');
  if (OUTSIDE_ADDRESS.test(text)) refuse('it reaches an outside address');
  if (name.endsWith('.css') && STYLE_FETCH.test(text)) refuse('it fetches a stylesheet or file');
  if (!name.endsWith('.mjs')) return;
  if (CODE_LOADING.test(text)) refuse('it loads code or makes a network call');
  if (PANEL_TRANSPORT.test(text)) refuse('it calls the panel transport');
}
/** Throws for a bundle input (path relative to `ui/`, forward slashes) outside the setup's own folders. */
export function refuseSetupInputs(inputs: Iterable<string>) {
  for (const input of inputs) if (!SETUP_INPUTS.some(prefix => input.startsWith(prefix))) throw new Error(`Core prerequisite bundle input ${input} is outside the setup's own folders`);
}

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
  const bundled = await build({ entryPoints: [path.join(ui, 'features/console/packaged-setup.js')], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'chrome120',
    minify: true, legalComments: 'none', sourcemap: false, metafile: true, absWorkingDir: ui, plugins: [{ name: 'checked-core-view', setup(builder) {
      builder.onLoad({ filter: /\.js$/ }, async args => ({ contents: await read(args.path), loader: 'js' }));
    } }] });
  refuseSetupInputs(Object.keys(bundled.metafile.inputs).map(input => input.replace(/\\/g, '/')));
  const files: Record<string, string> = { 'setup.mjs': bundled.outputFiles![0].text };
  // These are the existing panel cascade, in its existing order. Only non-rendering comments are removed.
  const sources = { 'design-system.css': 'design-system/design-system.css', 'style.css': 'pages/style.css', 'hands.css': 'features/hands/hands.css' };
  for (const [name, source] of Object.entries(sources)) files[name] = (await read(path.join(ui, source))).replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  // Owner-approved package-host backdrop only. The shared card/cascade stays unchanged;
  // a separate inventoried stylesheet also preserves the native no-inline-style CSP.
  files['host.css'] = 'dialog::backdrop{background:var(--bg)}';
  files['index.html'] = '<!doctype html><meta charset="utf-8"><title>Install prerequisites</title><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="hands.css"><link rel="stylesheet" href="host.css">';
  const verify = async () => { for (const [file, hash] of inputs) if (await digest(file, signal) !== hash) throw new Error('Core prerequisite view changed during delivery'); };
  await verify();
  for (const [name, text] of Object.entries(files)) refuseUnsafeSetupResource(name, text);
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
