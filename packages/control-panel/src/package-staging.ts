// Resolve and stage the delivery closure, independently of the output format.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { handPackageSupport } from './hand-package-support.ts';
import { checkPortableHandContext, resolvePrerequisites, type DeliveryUse } from './delivery-prerequisites.ts';
import { meshChoice } from './hand-mesh-state.ts';
import { resolveMeshPackage, verifyMeshPackage } from './hand-mesh-package.ts';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { handPolicyDocument } from './hand-policy-document.ts';
import type { PackagerBuildOptions } from './packagers.ts';
import { appContent, hostContent, pluginContent, portableHostConfig, iconContent, debugContent, portableDebugConfig, assertDebugAssets, assertPackageDestination, copyContent, verifyContent, RUNTIME_MANIFEST } from './package-content.ts';

/** Pure admission check, also used before URL/setup work. Product defaults live outside the graph. */
export function packagerHandUse(options: PackagerBuildOptions): DeliveryUse {
  const hand = !!options.runtimeDir && (options.handPolicy === 'native' || options.handPolicy === undefined && (options.selection.inputs ?? [options.selection.input]).some(id => !['', 'none', 'mouse', 'keyboard'].includes(id)));
  const selectedMesh = meshChoice(options.mesh?.choice);
  const use: DeliveryUse = { hand, mesh: hand && !!selectedMesh.selected && selectedMesh.enabled !== false,
    context: options.deliveryContext ?? (options.embed === false ? 'online' : 'embedded'), settings: {} };
  if (use.hand && options.mesh) {
    const support = handPackageSupport(options.mesh.choice, options.handCorrection, options.mesh.catalog.selected.flatMap(p => p.meta.handMesh ? [{ owner: p.key, id: p.meta.handMesh.id, declaration: p.meta.handMesh }] : []));
    if (support.reason) throw new Error(support.reason);
  }
  checkPortableHandContext(use, options.mesh?.choice, options.handCorrection);
  return use;
}

/** Legacy publication preparation; publication adapters are not package targets. */
export async function stagePackagerInputs(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  const closure = await resolvePackagerInputs(options, staticProjectRoot);
  const staged = await stageResolvedInputs(closure, folder, false);
  for (const plugin of closure.plugins) await fs.writeFile(path.join(staged.pluginDirs![plugin.name], RUNTIME_MANIFEST), JSON.stringify({ version: 1, files: plugin.content.files.map(file => file.relative) }), { flag: 'wx' });
  const { stagedTree: _tree, ...legacy } = staged;
  return legacy;
}

export async function resolvePackagerInputs(input: PackagerBuildOptions, staticProjectRoot = false) {
  const options = { ...input, selection: structuredClone(input.selection), config: input.config && structuredClone(input.config),
    handProfile: input.handProfile && structuredClone(input.handProfile), handCorrection: structuredClone(input.handCorrection),
    pluginPayloads: input.pluginPayloads && structuredClone(input.pluginPayloads),
    mesh: input.mesh && { ...input.mesh, choice: structuredClone(input.mesh.choice) } };
  options.signal?.throwIfAborted();
  const hosted = !!options.runtimeDir;
  const use = packagerHandUse(options);
  const profile = options.handProfile ?? options.selection.handProfile;
  const snapshot = profile ? handProfile(profile) : undefined;
  if (!hosted && (options.plugins.length || Object.keys(options.pluginDirs ?? {}).length || options.config || options.debug || options.mesh)) throw new Error('WebXR package inputs must not contain host runtime state');
  const mesh = hosted && options.mesh && options.handPolicy === 'native' ? await resolveMeshPackage(options.mesh, options.runtimeDir) : null;
  const debug = options.debug;
  const config = hosted ? portableHostConfig({ ...options, config: options.config && { ...options.config, ...(debug ? { debug: portableDebugConfig(debug.config) } : {}) } }) : undefined;
  const libraries = debug ? await debugContent(debug.cardsDir, debug.chartsDir) : null;
  const app = await appContent(options.app, staticProjectRoot), runtime = hosted ? await hostContent(options.runtimeDir) : null;
  if (mesh && runtime && config) {
    config.handMesh = { version: 1, manifest: 'hand-mesh/mesh.json' };
    runtime.files.push(...mesh.supervisor.files, ...mesh.content.files.map(file => ({ ...file, relative: `hand-mesh/${file.relative}` } )));
  }
  if (!libraries) assertDebugAssets(app, config?.debug);
  else if (app.files.some(file => /^(?:xrb|app)-debug\//i.test(file.relative))) throw new Error('App output collides with reserved debug files');
  const owners = options.plugins.flatMap(name => {
    const context = options.pluginPayloads?.[name];
    if (!context) return [];
    const settings = options.config?.plugins[name];
    return [{ key: context.owner ?? `workspace:${name}`, ...context, bin: options.pluginDirs?.[name] ?? path.join(options.runtimeDir, 'plugins', name),
      settings: settings && typeof settings === 'object' && !Array.isArray(settings) ? settings as Record<string, unknown> : {} }];
  });
  const prerequisites = await resolvePrerequisites(owners, use, undefined, options.signal);
  const plugins = await Promise.all(options.plugins.map(async name => {
    const key = options.pluginPayloads?.[name]?.owner ?? `workspace:${name}`;
    const content = prerequisites.declaredOwners.has(key) ? prerequisites.plans.get(key) ?? { root: options.pluginDirs?.[name] ?? '', files: [] }
      : await pluginContent(options.pluginDirs?.[name] ?? path.join(options.runtimeDir, 'plugins', name), options.pluginPayloads?.[name], options.log);
    if (!content.files.some(file => /\.dll$/i.test(file.relative))) throw new Error(`Prerequisite ${key}: selected provider has no declared DLL`);
    return { name, content };
  }));
  // Normalize only metadata generated by the build finalizer, never arbitrary app code or strings.
  const index = await fs.readFile(path.join(app.root, 'index.html'), 'utf8');
  const generatedIcon = /<link\b[^>]*\bdata-xrb-app-icon\b[^>]*>/i.test(index) && app.files.some(file => file.relative === 'xrb-app-icon.png');
  if (generatedIcon) {
    if (app.files.some(file => file.relative === 'app-icon.png')) throw new Error('app/app-icon.png: generated icon destination collision');
    app.files = app.files.map(file => file.relative === 'xrb-app-icon.png' ? { ...file, relative: 'app-icon.png', source: path.join(app.root, file.relative) } : file);
  }
  const iconHash = options.icon ? await iconContent(options.icon) : null;
  const sources = [options.app, ...(hosted ? [options.runtimeDir] : []), ...plugins.flatMap(plugin => [plugin.content.root, ...plugin.content.files.flatMap(file => file.source ? [file.source] : [])]), ...(options.icon ? [options.icon] : []), ...(mesh ? [mesh.sourceRoot, mesh.content.root, ...mesh.content.files.map(file => file.source!)] : []), ...(libraries ? [libraries.cards.root, libraries.charts.root, ...libraries.cards.files.flatMap(file=>file.source?[file.source]:[])] : [])];
  for (const [key, value] of Object.entries(options.identity)) if (/secret|password|token|credential|signing|certificate|private.?key/i.test(key) || typeof value !== 'string' || value.length > 4096 || /^(?:[a-zA-Z]:[\\/]|[\\/]|file:)/i.test(value)) throw new Error('Package identity contains private or machine-local state');
  await assertPackageDestination(options.out, sources); await assertPackageDestination(options.workDir, sources);
  return { options, hosted, snapshot, config, app, runtime, plugins, libraries, iconHash, sources, generatedIcon, mesh, prerequisites, use, document: index };
}

export async function stageResolvedInputs(closure: Awaited<ReturnType<typeof resolvePackagerInputs>>, folder: string, neutral = true): Promise<PackagerBuildOptions> {
  const { options, hosted, snapshot, config, app, runtime, plugins, libraries, iconHash, sources, generatedIcon } = closure;
  // Normalize only generated overlay paths; app and library source bytes stay untouched.
  const baseConfig = config && options.embed === false ? { ...config, url: options.launchUrl } : config;
  const stagedConfig = neutral && baseConfig?.debug ? { ...baseConfig, debug: { ...baseConfig.debug, module: './app-debug/cards.mjs', charts: './app-debug/charts/index.js' } } : baseConfig;
  const debugRoot = stagedConfig?.debug?.module === './app-debug/cards.mjs' ? 'app-debug' : 'xrb-debug';
  await assertPackageDestination(folder, sources);
  await fs.mkdir(path.dirname(folder), { recursive: true }); await fs.mkdir(folder);
  const configBytes = JSON.stringify(stagedConfig ?? {}, null, 2) + '\n';
  await fs.writeFile(path.join(folder, 'config.json'), configBytes, { flag: 'wx' });
  const stagedApp = { ...app, files: app.files.map(file => {
    let relative = !neutral && file.relative === 'app-icon.png' && file.source?.endsWith('xrb-app-icon.png') ? 'xrb-app-icon.png' : file.relative;
    if (neutral && config?.debug) relative = relative.replace(/^xrb-debug\//, 'app-debug/');
    return relative === file.relative ? file : { ...file, relative, source: file.source ?? path.join(app.root, file.relative) };
  }) };
  await copyContent(stagedApp, path.join(folder, 'app'));
  if (libraries) {
    await copyContent(libraries.cards, path.join(folder, 'app', debugRoot));
    await copyContent(libraries.charts, path.join(folder, 'app', debugRoot, 'charts'));
  }
  const index = path.join(folder, 'app', 'index.html');
  let document = closure.document;
  if (neutral) document = document.replace(/<link\b[^>]*\bdata-xrb-app-icon\b[^>]*>/gi, tag => {
    if (generatedIcon) tag = tag.replace(/(["'])\.\/xrb-app-icon\.png(\?[^"']*)?\1/i, (_match, quote, query = '') => `${quote}./app-icon.png${query}${quote}`);
    return tag.replace(/\bdata-xrb-app-icon\b/gi, 'data-app-icon');
  }).replace(/<meta\b[^>]*>/gi, tag => tag.replace(/(\bname=["'])xrb-app-card(["'])/gi, '$1app-card$2').replace(/\bdata-xrb-description\b/gi, 'data-app-description'));
  if (options.handPolicy) document = handPolicyDocument(document, options.handPolicy, snapshot, true, true);
  await fs.writeFile(index, document);
  assertDebugAssets(await appContent(path.join(folder, 'app')), stagedConfig?.debug);
  if (runtime) await copyContent(runtime, path.join(folder, 'runtime'));
  if (closure.mesh) await fs.writeFile(path.join(folder, 'runtime/hand-mesh/mesh.json'), closure.mesh.manifest, { flag: 'wx' });
  const pluginDirs: Record<string, string> = {};
  for (const plugin of plugins) {
    const target = path.join(folder, 'plugins', plugin.name);
    await copyContent(plugin.content, target);
    pluginDirs[plugin.name] = target;
  }
  let icon: string | undefined;
  if (options.icon) {
    icon = path.join(folder, 'app-icon.png'); await fs.copyFile(options.icon, icon, constants.COPYFILE_EXCL);
    if (await iconContent(options.icon) !== iconHash || await iconContent(icon) !== iconHash) throw new Error('Package icon changed during input staging');
  }
  await closure.prerequisites.verify();
  await Promise.all([...(closure.mesh ? [verifyMeshPackage(closure.mesh)] : []), verifyContent(app), ...(runtime ? [verifyContent(runtime)] : []), ...plugins.map(plugin => verifyContent(plugin.content)), ...(libraries ? [verifyContent(libraries.cards), verifyContent(libraries.charts)] : [])]);
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const files = Object.freeze(Object.fromEntries([
    ['config.json', hash(configBytes)], ...stagedApp.files.map(file => [`app/${file.relative}`, file.relative === 'index.html' ? hash(document) : file.hash]),
    ...(libraries ? [...libraries.cards.files.map(file => [`app/${debugRoot}/${file.relative}`, file.hash]), ...libraries.charts.files.map(file => [`app/${debugRoot}/charts/${file.relative}`, file.hash])] : []),
    ...(runtime?.files.map(file => [`runtime/${file.relative}`, file.hash]) ?? []),
    ...(closure.mesh ? [['runtime/hand-mesh/mesh.json', hash(closure.mesh.manifest)]] : []),
    ...plugins.flatMap(plugin => plugin.content.files.map(file => [`plugins/${plugin.name}/${file.relative}`, file.hash])),
    ...(icon ? [['app-icon.png', iconHash!]] : []),
  ]));
  return { stagedTree: Object.freeze({ root: folder, fingerprint: '', files }), app: path.join(folder, 'app'), runtimeDir: hosted ? path.join(folder, 'runtime') : '',
    ...(hosted ? { pluginDirs } : {}), plugins: [...options.plugins], selection: { input: options.selection.input, ...(options.selection.inputs ? { inputs: [...options.selection.inputs] } : {}), display: options.selection.display, platform: options.selection.platform },
    handPolicy: options.handPolicy, handProfile: snapshot, projectName: options.projectName, identity: { ...options.identity }, config: stagedConfig, embed: options.embed !== false, launchUrl: options.launchUrl,
    icon, iconColor: options.iconColor, out: options.out, workDir: options.workDir, log: options.log };
}
