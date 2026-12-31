// Reusable resolve -> stage -> verify producer. No archive or target-specific mutation here.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { buildInventory, inputHash } from './embedded-inputs.ts';
import { assertPackageDestination, copyContent, digest, plainPath } from './package-content.ts';
import { prepareDeliveryWithReviews } from './build-pipeline.ts';
import { createVendorReviewContext, type VendorReviewBinding } from './vendor-path-reviews.ts';
import { bindTargetMachinePaths } from './target-machine-paths.ts';
import { verifyDelivery } from './delivery-gates.ts';
import { writeSourceStart } from './source-start.ts';
import { controllerMappingDocument } from './controller-mapping-document.ts';
import { renderingDocument } from '@app/runtime';
import { controllerRayOn } from '@app/runtime/core';
import { handPolicyDocument } from './hand-policy-document.ts';
import { sourceInputs, assertSourceEntries } from './source-inputs.ts';
import { planSourcePayload, packagePayloadPaths, sourceAppName } from './source-payload.ts';
import type { PackagerBuildOptions } from './packagers.ts';

export interface StagedSourceTree {
  readonly root: string;
  readonly files: Readonly<Record<string, string>>;
  readonly fingerprint: string;
  /** The app's file name (sourceAppName): its launchers, and the archive a source export writes. */
  readonly name: string;
}
export interface SourceDeliveryOptions {
  sourceDir: string;
  signal?: AbortSignal;
  /** Owning source workspace: local packages and the lockfile must stay inside it. */
  dependencyRoot: string;
  /** Resolved native delivery options, absent for browser-only exports. */
  native?: PackagerBuildOptions;
  handPolicy?: PackagerBuildOptions['handPolicy'];
  handProfile?: PackagerBuildOptions['handProfile'];
  headsetInputs?: PackagerBuildOptions['headsetInputs'];
  rendering?: PackagerBuildOptions['rendering'];
  controllerMapping?: PackagerBuildOptions['controllerMapping'];
  /** The app's title (the Desktop package title, else its name); the export's file name follows it. Default: app.json name. */
  title?: string;
  /** Optional target destinations checked against every resolved source package. */
  outputFolders?: readonly string[];
  log(message: string): void;
}
const groups = ['dependencies', 'devDependencies', 'optionalDependencies'] as const;
const slash = (value: string) => value.split(path.sep).join('/');
const inside = (root: string, file: string) => { const rel = path.relative(root, file); return !rel || !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`); };
const readJson = async (file: string) => JSON.parse(await fs.readFile(await plainPath(file), 'utf8'));

/** Produces an exclusive, verified, immutable-by-contract second input for delivery targets.
 * Source paths, package-manager state and native resolve options never occur in the returned API.
 * A caller must keep root read-only and check fingerprint after consuming it.
 */
export async function prepareSourceDelivery(options: SourceDeliveryOptions, folder: string): Promise<Readonly<StagedSourceTree>> {
  const signal = options.signal ?? options.native?.signal;
  signal?.throwIfAborted();
  const source = path.resolve(options.sourceDir), owner = path.resolve(options.dependencyRoot);
  if (!inside(owner, source)) throw new Error('App source must belong to its dependency workspace');
  await plainPath(owner); await plainPath(source);
  await assertPackageDestination(folder, [source]);
  options.log('pipeline: resolve source');
  let lockRoot = source;
  while (!await fs.access(path.join(lockRoot, 'pnpm-lock.yaml')).then(() => true, () => false)) {
    if (lockRoot === owner || !inside(owner, path.dirname(lockRoot))) throw new Error('Source export needs a committed pnpm lockfile; install dependencies first');
    lockRoot = path.dirname(lockRoot);
  }
  const lockFile = path.join(lockRoot, 'pnpm-lock.yaml'), lockHash = await digest(lockFile);
  const lock: any = parse(await fs.readFile(lockFile, 'utf8'), { uniqueKeys: true });
  if (String(lock.lockfileVersion) !== '9.0' && String(lock.lockfileVersion) !== '9') throw new Error('Source export requires a pnpm 9 lockfile');
  const rootPackage = await readJson(path.join(lockRoot, 'package.json'));
  if (rootPackage.pnpm || rootPackage.workspaces) throw new Error('Custom workspace package-manager configuration requires migration');
  for (const name of ['.npmrc', '.pnpmfile.cjs', 'pnpmfile.cjs']) if (await fs.lstat(path.join(lockRoot, name)).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; })) throw new Error(`${name}: custom package-manager configuration is not portable`);
  const manager = rootPackage.packageManager;
  if (typeof manager !== 'string' || !/^pnpm@9\.\d+\.\d+(?:\+sha\d+\.[a-zA-Z0-9]+)?$/.test(manager)) throw new Error('Source export requires an exact pnpm 9 packageManager');
  // Only canonical lock metadata is portable. Hooks, patches, catalogs and overrides need explicit migration.
  if (Object.keys(lock).some(key => !['lockfileVersion', 'settings', 'importers', 'packages', 'snapshots'].includes(key))) throw new Error('Custom lockfile configuration is not portable');
  const packages: Array<{ from: string; to: string; pkg: any; importer: any; exclusions: string[]; inventory: Awaited<ReturnType<typeof buildInventory>> }> = [];
  const bySource = new Map<string, string>(), importers: Record<string, any> = {};
  const inputsReader = sourceInputs(source, owner);
  const add = async (from: string, to: string, lockedVersion?: string, packageName = ''): Promise<string> => {
    const previous = bySource.get(from); if (previous) return previous;
    if (!inside(owner, from)) throw new Error('Local source dependency escapes its owning workspace');
    await plainPath(from);
    await inputsReader.registerPackage(from, packageName, lockedVersion);
    const pkg = await inputsReader.readJson(path.join(from, 'package.json'));
    const key = slash(path.relative(lockRoot, from)) || '.';
    let original = lock.importers?.[key];
    if (!original && lockedVersion?.startsWith('file:')) {
      const snapshot = lock.snapshots?.[`${pkg.name}@${lockedVersion}`];
      if (!snapshot) throw new Error(`${key}: missing locked local package snapshot`);
      original = {};
      // A file dependency installs production dependencies, not its author's development tools.
      delete pkg.devDependencies;
      for (const group of ['dependencies', 'optionalDependencies']) for (const [name, specifier] of Object.entries(group === 'dependencies' ? { ...pkg.peerDependencies, ...pkg.dependencies } : pkg[group] ?? {})) {
        const version = snapshot[group]?.[name] ?? snapshot.optionalDependencies?.[name];
        if (!version) throw new Error(`${key}: missing locked local dependency ${name}`);
        (original[group] ??= {})[name] = { specifier, version };
      }
    }
    if (!original) throw new Error(`${key}: missing frozen lockfile importer`);
    const importer = structuredClone(original);
    if (Object.keys(importer).some(key => !groups.includes(key as typeof groups[number]))) throw new Error(`${key}: unsupported lockfile importer configuration`);
    bySource.set(from, to);
    const local: string[] = [];
    for (const group of groups) for (const [name, value] of Object.entries(pkg[group] ?? {})) {
      const specifier = String(value), entry = importer[group]?.[name];
      if (!entry || entry.specifier !== specifier) throw new Error(`${key}: lockfile is stale for ${name}`);
      if (/^(?:workspace:|file:|link:)/.test(specifier)) {
        const version = String(entry.version);
        const reference = version.startsWith('link:') ? version.slice(5) : specifier.startsWith('file:') ? specifier.slice(5) : '';
        if (!reference || /[?#]/.test(reference)) throw new Error(`${name}: unsupported local dependency`);
        const dependency = path.resolve(from, reference);
        // Keep a nested selected package in its parent's payload so its own workspace-installed
        // dependencies remain available when a parent entry points directly into that subtree.
        const nested = to !== '.' && dependency !== from && inside(from, dependency);
        const destination = nested ? `${to}/${slash(path.relative(from, dependency))}` : name === '@app/runtime' ? 'vendor/runtime' : `vendor/package-${packages.length}-${bySource.size}`;
        const target = await add(dependency, destination, version, name);
        const relative = slash(path.posix.relative(to, target)) || '.';
        pkg[group][name] = `workspace:*`;
        entry.specifier = 'workspace:*'; entry.version = `link:${relative}`;
      } else if (/^(?:[a-z]+:|[./\\]|[a-zA-Z]:)/i.test(specifier) || /^(?:file:|link:)/.test(String(entry.version))) throw new Error(`${name}: only registry and local workspace dependencies are portable`);
    }
    const specs = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies, ...pkg.optionalDependencies };
    for (const group of groups) for (const [name, entry] of Object.entries(importer[group] ?? {})) if (specs[name] !== (entry as any).specifier) throw new Error(`${key}: lockfile is stale for ${name}`);
    if (from === source) {
      const manifest = await fs.readFile(path.join(from, 'app.json'), 'utf8').then(JSON.parse, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return {}; throw error; });
      const entry = manifest.entry ?? 'dist';
      if (typeof entry === 'string' && entry !== '.') local.push(entry);
    }
    // No ambient install hooks/configuration or exports of unrelated generated state.
    if (pkg.pnpm || pkg.workspaces) throw new Error(`${key}: custom package-manager configuration requires migration`);
    if (to === '.') pkg.packageManager = manager;
    const inventory = await inputsReader.inventory(from, local);
    packages.push({ from, to, pkg, importer, exclusions: local, inventory }); importers[to] = importer;
    return to;
  };
  await add(source, '.');
  if (!packages.some(item => item.pkg.name === '@app/runtime')) throw new Error('Migrate the app to a local @app/runtime dependency before exporting');
  const title = options.title ?? await readJson(path.join(source, 'app.json')).then(m => typeof m?.name === 'string' ? m.name : '', () => '');
  const name = sourceAppName(title);
  const payload = planSourcePayload(packages, name);
  for (const item of packages) await assertSourceEntries(item.pkg, packagePayloadPaths(payload.paths, item.to), item.from);
  // Prune unrelated workspace packages and their resolved registry closure, without re-resolving versions.
  const snapshots: Record<string, any> = {}, resolutions: Record<string, any> = {};
  const resolve = (name: string, version: unknown) => {
    if (typeof version !== 'string' || version.startsWith('link:')) return;
    const key = `${name}@${version}`;
    if (snapshots[key]) return;
    const snapshot = lock.snapshots?.[key], base = key.replace(/\(.*$/, '');
    if (!snapshot || !lock.packages?.[base]) throw new Error(`${key}: incomplete locked dependency closure`);
    snapshots[key] = snapshot; resolutions[base] = lock.packages[base];
    for (const group of ['dependencies', 'optionalDependencies']) for (const [dependency, value] of Object.entries(snapshot[group] ?? {})) resolve(dependency, value);
  };
  for (const importer of Object.values(importers)) for (const group of groups) for (const [name, entry] of Object.entries(importer[group] ?? {})) resolve(name, (entry as any).version);
  const inputs = [...packages.map(item => item.from), ...(options.native ? [options.native.app, options.native.runtimeDir, ...Object.values(options.native.pluginDirs ?? {})].filter(Boolean) : [])];
  for (const destination of [folder, ...options.outputFolders ?? []]) await assertPackageDestination(destination, inputs);
  options.log('pipeline: stage source');
  await fs.mkdir(path.dirname(folder), { recursive: true }); await fs.mkdir(folder);
  const declared: Record<string, string> = {};
  const write = async (name: string, content: string) => {
    await fs.mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await fs.writeFile(path.join(folder, name), content, { flag: 'wx' }); declared[name] = inputHash(content);
  };
  for (const file of payload.copies) {
    signal?.throwIfAborted();
    const target = path.join(folder, file.relative);
    await fs.mkdir(path.dirname(target), { recursive: true }); await inputsReader.copy(file.source, target, signal);
    if (await digest(target) !== file.hash) throw new Error(`${file.relative}: source changed during staging`);
    declared[file.relative] = file.hash;
  }
  for (const item of packages) await write(item.to === '.' ? 'package.json' : `${item.to}/package.json`, JSON.stringify(item.pkg, null, 2) + '\n');
  await write('pnpm-workspace.yaml', stringify({ packages: packages.filter(item => item.to !== '.').map(item => item.to) }));
  await write('pnpm-lock.yaml', stringify({ lockfileVersion: '9.0', settings: lock.settings, importers, packages: resolutions, snapshots }));
  let nativeReviews: { bindings: VendorReviewBinding[]; roots: string[]; targetMachinePaths: object } | undefined;
  if (options.native) {
    const generation = await fs.mkdtemp(path.join(path.dirname(folder), 'native-'));
    const { staged, reviews, targetMachinePaths } = await prepareDeliveryWithReviews({ ...options.native, embed: true, launchUrl: undefined, deliveryContext: 'desktop-export' }, path.join(generation, 'inputs'));
    const mapping = new Map<string, string>();
    for (const name of Object.keys(staged.stagedTree!.files)) {
      signal?.throwIfAborted();
      const debugAsset = name.startsWith('app/app-debug/');
      if (name.startsWith('app/') && !debugAsset || name === 'app-icon.png') continue;
      const relative = debugAsset ? `public/${name.slice(4)}` : name === 'config.json' ? name : name.replace(/^runtime\//, 'native/').replace(/^plugins\//, 'native/plugins/');
      await copyContent({ root: staged.stagedTree!.root, files: [{ relative, hash: staged.stagedTree!.files[name], source: path.join(staged.stagedTree!.root, name) }] }, folder, signal);
      declared[relative] = staged.stagedTree!.files[name]; mapping.set(name, relative);
    }
    nativeReviews = { targetMachinePaths, bindings: reviews.bindings.map(binding => ({ content: binding.content,
      destinations: Object.fromEntries(Object.entries(binding.destinations).map(([original, stagedPath]) => {
        const finalPath = mapping.get(stagedPath);
        if (!finalPath) throw new Error('Reviewed native payload was omitted from source export');
        return [original, finalPath];
      })) })), roots: [...reviews.roots, source, owner, ...packages.map(item => item.from)] };
  }
  const policy = options.handPolicy ?? options.native?.handPolicy, controllers = options.controllerMapping ?? options.native?.controllerMapping;
  if (policy || controllers || options.rendering) {
    const index = path.join(folder, 'index.html');
    let document = await fs.readFile(index, 'utf8');
    if (policy) document = handPolicyDocument(document, policy, options.handProfile ?? options.native?.handProfile ?? options.native?.selection.handProfile, true, true,
      // an exported source tree carries no controller models, so its rebuilds draw the simple ray where the controller has one
      options.headsetInputs && { ...options.headsetInputs, controllerModels: controllerRayOn(options.headsetInputs.controllerModels, options.headsetInputs.controllerRay) ? 'simple' : 'off' });
    if (controllers) document = controllerMappingDocument(document, controllers);
    if (options.rendering) document = renderingDocument(document, options.rendering);
    await fs.writeFile(index, document); declared['index.html'] = inputHash(document);
  }
  for (const item of packages) {
    if ((await inputsReader.inventory(item.from, item.exclusions)).fingerprint !== item.inventory.fingerprint) throw new Error('App sources changed during staging; retry');
  }
  if (await digest(lockFile) !== lockHash) throw new Error('Lockfile changed during staging; retry');
  const nativeRequired = !!options.native && (options.native.handPolicy === 'native' || options.native.selection.display !== 'desktop' || !!options.native.selection.platform || (options.native.selection.inputs ?? [options.native.selection.input]).some(input => !['', 'none', 'mouse', 'keyboard'].includes(input)));
  Object.assign(declared, await writeSourceStart(folder, nativeRequired, !!options.native, name));
  // Audit the paths actually materialized, not a pre-transform inventory or a second filter.
  for (const item of packages) await assertSourceEntries(item.pkg, packagePayloadPaths(Object.keys(declared), item.to), item.from);
  return verifySourceTree(folder, name, declared, options.log, signal, nativeReviews);
}

async function verifySourceTree(root: string, name: string, declared: Record<string, string>, log: (message: string) => void, signal?: AbortSignal, reviews?: { bindings: VendorReviewBinding[]; roots: string[]; targetMachinePaths: object }): Promise<Readonly<StagedSourceTree>> {
  log('pipeline: verify source');
  const files = Object.freeze({ ...declared });
  const context = reviews ? await createVendorReviewContext(root, files, reviews.bindings, reviews.roots, signal) : undefined;
  const targetContext = reviews ? await bindTargetMachinePaths(root, files, reviews.targetMachinePaths, reviews.roots) : undefined;
  return Object.freeze({ root, name, files, fingerprint: await verifyDelivery(root, files, log, 'source', signal, context, undefined, targetContext) });
}
