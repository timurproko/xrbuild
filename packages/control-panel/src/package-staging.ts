// Resolve and stage the delivery closure, independently of the output format.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { handPackageSupport, portableCorrectionWarning } from './hand-package-support.ts';
import { deliveryHash, resolvePrerequisites, type DeliveryOwner, type DeliveryUse } from './delivery-prerequisites.ts';
import { legacyDeliveryDecision, logDeliveryDecisions, portableClosureSummary } from './delivery-report.ts';
import type { DeliveryDecision } from './delivery-prerequisites.ts';
import { meshChoice } from './hand-mesh-state.ts';
import { meshDeliveryOwner, resolveMeshPackage, verifyMeshPackage } from './hand-mesh-package.ts';
import { handProfile, prependDocumentHead } from '@app/runtime/core';
import { voiceServedPath } from './voice-model-store.ts';
import { assertPrerequisiteHost } from './prerequisite-support.ts';
import { SETUP_RESOURCE_PREFIX } from './prerequisite-resources.ts';
import { frozenHostConfig } from './host-package-config.ts';
import { publishedMeshAdmission } from './published-mesh-admission.ts';
import { resolveTargetMachinePaths, recheckTargetMachinePaths, reportTargetMachinePaths } from './target-machine-paths.ts';
import { handPolicyDocument } from './hand-policy-document.ts';
import { aiDocument, appSettingsDocument, CLOSE_BUTTON_PARAMETER, renderingDocument, shellDocument } from '@app/runtime';
import { controllerMappingDocument } from './controller-mapping-document.ts';
import type { PackagerBuildOptions } from './packagers.ts';
import { appContent, hostContent, pluginContent, portableHostConfig, iconContent, debugContent, portableDebugConfig, assertDebugAssets, assertPackageDestination, contentSize, copyContent, verifyContent, digest, plainPath, RUNTIME_MANIFEST } from './package-content.ts';
import { progressReport, timedCheck, type ProgressSink } from './progress-report.ts';
import { writeStoredZip, STORED_ZIP_FORMAT } from './zip-writer.ts';
import { stageControllerModels } from './controller-models.ts';
import { stageEnvironmentAssets } from './environment-assets.ts';

/** The archived mesh runtime's fixed name beside `hand-mesh/mesh.json`. */
export const MESH_ARCHIVE_FILE = 'runtime.zip';

/**
 * Writes the mesh runtime as one reproducible stored archive into folder and returns the manifest with its `archive`
 * block. The archive members are exactly the manifest's `files`, each checked against its hash while written.
 */
async function stageMeshArchive(mesh: { manifest: string; content: { root: string; files: { relative: string; hash: string; source?: string }[] } }, folder: string, log: (line: string) => void, signal?: AbortSignal) {
  await fs.mkdir(folder, { recursive: true });
  const members = mesh.content.files.map(file => ({ name: file.relative, source: file.source ?? path.join(mesh.content.root, file.relative), hash: file.hash }));
  let bytes = 0;
  for (const member of members) bytes += (await fs.stat(member.source)).size;
  const archiving = progressReport({ log, phase: 'stage', activity: 'archiving mesh runtime', files: members.length, bytes });
  const archived = await writeStoredZip(members, path.join(folder, MESH_ARCHIVE_FILE), 'Mesh runtime', { signal, progress: archiving, reserved: [MESH_ARCHIVE_FILE, 'mesh.json'] });
  archiving.finish();
  log(`mesh: runtime archive ${MESH_ARCHIVE_FILE}: ${archived.members.toLocaleString('en-US')} files, ${archived.size.toLocaleString('en-US')} bytes, sha256 ${archived.sha256}`);
  const manifest = JSON.parse(mesh.manifest);
  manifest.archive = { format: STORED_ZIP_FORMAT, file: MESH_ARCHIVE_FILE, sha256: archived.sha256, size: archived.size };
  return { manifest: JSON.stringify(manifest, null, 2) + '\n', sha256: archived.sha256 };
}

async function providerDeclarationStamp(bin: string, sourceRoot = path.dirname(bin)) {
  const paths = [path.join(bin, RUNTIME_MANIFEST), ...['xrb-runtime.cmake', 'deps.json', 'deps.lock.json'].map(name => path.join(sourceRoot, name))];
  const hashes = [];
  for (const file of paths) {
    const exists = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    hashes.push(exists ? await digest(await plainPath(file)) : null);
  }
  return deliveryHash(hashes);
}

/** Pure admission check, also used before URL/setup work. Product defaults live outside the graph. */
export function packagerHandUse(options: PackagerBuildOptions): DeliveryUse {
  const hand = !!options.runtimeDir && (options.handPolicy === 'native' || options.handPolicy === undefined && (options.selection.inputs ?? [options.selection.input]).some(id => !['', 'none', 'mouse', 'keyboard'].includes(id)));
  const selectedMesh = meshChoice(hand ? options.mesh?.choice : undefined);
  const use: DeliveryUse = { hand, mesh: hand && !!selectedMesh.selected && selectedMesh.enabled !== false,
    context: options.deliveryContext ?? (options.embed === false || options.content === 'published' ? 'online' : 'embedded'), settings: {}, correctionWarning: hand ? portableCorrectionWarning(options.handCorrection) : null };
  if (use.hand && options.mesh) {
    const support = handPackageSupport(options.mesh.choice, options.mesh.catalog.selected.flatMap(p => p.meta.handMesh ? [{ owner: p.key, id: p.meta.handMesh.id, declaration: p.meta.handMesh }] : []));
    if (support.reason) throw new Error(support.reason);
  }
  return use;
}

/** The plugins whose delivery declarations this package resolves, each with the settings the app runs it with. */
export function deliveryOwners(options: PackagerBuildOptions): DeliveryOwner[] {
  return options.plugins.flatMap(name => {
    const context = options.pluginPayloads?.[name];
    if (!context) return [];
    const settings = options.config?.plugins[name];
    return [{ key: context.owner ?? `workspace:${name}`, ...context, consumer: `provider:${name}`, bin: options.pluginDirs?.[name] ?? path.join(options.runtimeDir!, 'plugins', name),
      settings: settings && typeof settings === 'object' && !Array.isArray(settings) ? settings as Record<string, unknown> : {} }];
  });
}

/**
 * What Build checks and prepares before resolving: the delivery owners, and the selected mesh layer when the package
 * uses one. The mesh layer only owns plugin dependencies here; its runtime is prepared by its own mesh runtime setup.
 */
export function packageDeliveryNeeds(options: PackagerBuildOptions): { owners: DeliveryOwner[]; use: DeliveryUse; mesh?: DeliveryOwner } {
  const use = packagerHandUse(options), mesh = use.mesh && options.mesh ? meshDeliveryOwner(options.mesh) : undefined;
  return { owners: deliveryOwners(options), use, ...(mesh ? { mesh } : {}) };
}

/** Legacy publication preparation; publication adapters are not package targets. */
export async function stagePackagerInputs(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  const closure = await resolvePackagerInputs(options, staticProjectRoot, folder);
  const staged = await stageResolvedInputs(closure, folder, false);
  for (const plugin of closure.plugins) await fs.writeFile(path.join(staged.pluginDirs![plugin.name], RUNTIME_MANIFEST), JSON.stringify({ version: 1, files: plugin.content.files.map(file => file.relative) }), { flag: 'wx' });
  const { stagedTree: _tree, ...legacy } = staged;
  return legacy;
}

export async function resolvePackagerInputs(input: PackagerBuildOptions, staticProjectRoot = false, staging?: string) {
  const options = { ...input, plugins: [...input.plugins], pluginDirs: input.pluginDirs && { ...input.pluginDirs }, identity: { ...input.identity }, selection: structuredClone(input.selection), config: input.config && structuredClone(input.config),
    handProfile: input.handProfile && structuredClone(input.handProfile), handCorrection: structuredClone(input.handCorrection),
    handSelection: input.handSelection && { ...input.handSelection }, publication: input.publication && { ...input.publication },
    pluginPayloads: input.pluginPayloads && structuredClone(input.pluginPayloads),
    appSettings: input.embed !== false && input.content !== 'published' && input.appSettings ? { ...input.appSettings } : undefined,
    mesh: input.mesh && { ...input.mesh, catalog: structuredClone(input.mesh.catalog), choice: structuredClone(input.mesh.choice) } };
  options.signal?.throwIfAborted();
  // Embed off: the package opens the published page, whose stamp holds the settings of its last publication. The package's
  // own Close button choice travels in that address instead (a launch parameter wins over the page), so a choice changed
  // since publishing is neither lost nor kept against the user's wish. The frozen configuration's address follows it.
  if (options.embed === false && typeof options.closeButton === 'boolean' && typeof options.launchUrl === 'string') {
    const original = options.launchUrl, addressed = closeButtonAddress(original, options.closeButton);
    options.launchUrl = addressed;
    if (options.config?.url === original) options.config = { ...options.config, url: addressed };
  }
  const hosted = !!options.runtimeDir;
  const use = packagerHandUse(options);
  if (use.hand && options.handSelection && (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(options.handSelection.presetId) || !/^[a-f0-9]{64}$/.test(options.handSelection.revision))) throw new Error('Invalid portable hand preset identity or revision');
  if (use.correctionWarning) options.log(`warning: ${use.correctionWarning}`);
  const profile = options.handProfile ?? options.config?.handProfile ?? options.selection.handProfile;
  const snapshot = profile ? handProfile(profile) : use.mesh && options.embed === false ? handProfile() : undefined;
  if (!hosted && (options.plugins.length || Object.keys(options.pluginDirs ?? {}).length || options.config || options.debug || options.mesh)) throw new Error('WebXR package inputs must not contain host runtime state');
  const debug = options.debug;
  const targetMachinePaths = await resolveTargetMachinePaths(options, staging);
  const config = hosted ? portableHostConfig({ ...options, handProfile: snapshot, targetMachinePaths, config: options.config && { ...options.config, ...(debug ? { debug: portableDebugConfig(debug.config) } : {}) } }) : undefined;
  if (config && use.mesh && options.embed === false) {
    const admission = publishedMeshAdmission(options.launchUrl, options.publication);
    if (options.config?.url !== undefined && options.config.url !== admission.url
      || options.config?.handMeshAdmission !== undefined && JSON.stringify(options.config.handMeshAdmission) !== JSON.stringify(admission)) throw new Error('Published hand mesh admission disagrees with frozen configuration');
    config.handMeshAdmission = admission;
    options.launchUrl = admission.url;
  }
  reportTargetMachinePaths(targetMachinePaths, options.log);
  const libraries = debug ? await debugContent(debug.cardsDir, debug.chartsDir) : null;
  const app = await appContent(options.app, staticProjectRoot), runtime = hosted ? await hostContent(options.runtimeDir) : null;
  const voice = options.embed !== false && options.content !== 'published' ? options.voice : undefined;
  if (voice) {
    if (app.files.some(file => /^voice-assets(?:\/|$)/i.test(file.relative))) throw new Error('App output collides with reserved voice assets');
    const models = voice.files.map(file => ({ relative: `voice-assets/${voiceServedPath(file)}`, hash: file.sha256, source: path.join(voice.root, ...file.path.split('/')) }));
    const names = ['NOTICE.txt', 'GEMMA-TERMS.md', 'GEMMA-PROHIBITED-USE.md', 'APACHE-2.0.txt', 'ONNXRUNTIME-MIT.txt', 'SILERO-MIT.txt'];
    const notices = await Promise.all(names.map(async name => ({ relative: `voice-assets/licenses/${name}`, source: path.join(voice.notices, name), hash: await digest(path.join(voice.notices, name)) })));
    app.files.push(...models, ...notices);
  }
  if (!libraries) assertDebugAssets(app, config?.debug);
  else if (app.files.some(file => /^(?:xrb|app)-debug\//i.test(file.relative))) throw new Error('App output collides with reserved debug files');
  const owners = deliveryOwners(options);
  // Payload hashing has no total before the declared patterns are matched: its lines count files and bytes alone.
  const payloads = progressReport({ log: options.log, phase: 'resolve', activity: 'checking payloads' });
  let counted = 0;
  const payloadSink: ProgressSink = { add(bytes, item) { counted++; payloads.add(bytes, item); } };
  const mesh = hosted && options.mesh && use.mesh ? await resolveMeshPackage(options.mesh, options.runtimeDir, { owners, use, signal: options.signal, log: options.log, payloads: payloadSink }) : null;
  if (mesh?.resources) await assertPrerequisiteHost(options.runtimeDir, mesh.resources.hashes);
  const prerequisites = mesh?.prerequisites ?? await resolvePrerequisites(owners, use, undefined, options.signal, payloadSink);
  if (counted) payloads.finish();
  if (mesh && runtime && config) {
    config.handMesh = { version: 1, manifest: 'hand-mesh/mesh.json', ...(mesh.prerequisite ? { prerequisite: { version: 1, id: mesh.prerequisite.id, view: 'prerequisites/index.html' } } : {}) };
    runtime.files.push(...mesh.supervisor.files, ...options.meshArchive ? [] : mesh.content.files.map(file => ({ ...file, relative: `hand-mesh/${file.relative}` })));
  }
  const plugins = await Promise.all(options.plugins.map(async name => {
    const key = options.pluginPayloads?.[name]?.owner ?? `workspace:${name}`;
    const root = options.pluginDirs?.[name] ?? path.join(options.runtimeDir, 'plugins', name), context = options.pluginPayloads?.[name];
    const graph = prerequisites.declaredOwners.has(key), stamp = graph ? null : await providerDeclarationStamp(root, context?.sourceRoot);
    const content = graph ? prerequisites.plans.get(key) ?? { root, files: [] } : await pluginContent(root, context, options.log);
    if (!content.files.some(file => /\.dll$/i.test(file.relative))) throw new Error(`Prerequisite ${key}: selected provider has no declared DLL`);
    const check = async () => {
      if (graph) return;
      if (await providerDeclarationStamp(root, context?.sourceRoot) !== stamp) throw new Error(`Prerequisite ${key}: provider declaration changed during staging`);
      if (deliveryHash((await pluginContent(root, context)).files) !== deliveryHash(content.files)) throw new Error(`Prerequisite ${key}: provider payload membership or bytes changed during staging`);
    };
    await check();
    return { name, content, verify: check };
  }));
  // Normalize only metadata generated by the build finalizer, never arbitrary app code or strings.
  const index = await fs.readFile(path.join(app.root, 'index.html'), 'utf8');
  const generatedIcon = /<link\b[^>]*\bdata-xrb-app-icon\b[^>]*>/i.test(index) && app.files.some(file => file.relative === 'xrb-app-icon.png');
  if (generatedIcon) {
    if (app.files.some(file => file.relative === 'app-icon.png')) throw new Error('app/app-icon.png: generated icon destination collision');
    app.files = app.files.map(file => file.relative === 'xrb-app-icon.png' ? { ...file, relative: 'app-icon.png', source: path.join(app.root, file.relative) } : file);
  }
  const decisions: DeliveryDecision[] = [...prerequisites.decisions];
  if (use.context === 'online') decisions.push({ id: 'app-content', label: 'Published app content', status: 'external', reason: 'Embed off - app content is opened from its published address, not bundled', files: 0, bytes: 0, check: 'Selected published HTTPS route', guidance: 'App content requires network access' });
  else decisions.push(await legacyDeliveryDecision('app-content', 'App content', 'Local app content selected for staging', app, undefined, options.signal));
  for (const plugin of plugins) {
    const key = options.pluginPayloads?.[plugin.name]?.owner ?? `workspace:${plugin.name}`;
    if (!prerequisites.declaredOwners.has(key)) decisions.push(await legacyDeliveryDecision(`${key}/runtime`, plugin.name, 'Selected provider through compatible inventory', plugin.content, undefined, options.signal));
  }
  if (mesh && !mesh.prerequisites) decisions.push(await legacyDeliveryDecision('mesh/runtime', 'CPU mesh runtime and notices', 'Selected supported CPU mesh', mesh.content, mesh.generation, options.signal));
  if (mesh?.resources) decisions.push({ id: 'mesh/prerequisite-view', label: 'Prerequisite dialog', status: 'included', reason: 'Shared checked setup view and resources',
    files: Object.keys(mesh.resources.files).length, bytes: Object.values(mesh.resources.files).reduce((sum, text) => sum + Buffer.byteLength(text), 0) });
  if (!use.hand) decisions.push({ id: 'hand', label: 'Hands', status: 'excluded', reason: 'No Hand input', files: 0, bytes: null });
  else if (!mesh) decisions.push({ id: 'mesh', label: 'Mesh', status: 'excluded', reason: 'Mesh None or off', files: 0, bytes: null });
  if (use.correctionWarning) decisions.push({ id: 'correction', label: 'Correction', status: 'excluded', reason: use.correctionWarning, files: 0, bytes: null });
  decisions.push({ id: 'unselected-plugins', label: 'Unselected plugins', status: 'excluded', reason: 'Not used by this app - not inventoried', files: 0, bytes: null });
  logDeliveryDecisions(decisions, options.log);
  const iconHash = options.icon ? await iconContent(options.icon) : null;
  const sources = [options.app, ...(voice ? [voice.root, voice.notices] : []), ...(hosted ? [options.runtimeDir] : []), ...plugins.flatMap(plugin => [plugin.content.root, ...plugin.content.files.flatMap(file => file.source ? [file.source] : [])]), ...(options.icon ? [options.icon] : []), ...(mesh ? [mesh.sourceRoot, mesh.content.root, ...mesh.content.files.map(file => file.source!)] : []), ...(libraries ? [libraries.cards.root, libraries.charts.root, ...libraries.cards.files.flatMap(file=>file.source?[file.source]:[])] : [])];
  for (const [key, value] of Object.entries(options.identity)) if (/secret|password|token|credential|signing|certificate|private.?key/i.test(key) || typeof value !== 'string' || value.length > 4096 || /^(?:[a-zA-Z]:[\\/]|[\\/]|file:)/i.test(value)) throw new Error('Package identity contains private or machine-local state');
  await assertPackageDestination(options.out, sources); await assertPackageDestination(options.workDir, sources);
  const meshArchive = !!mesh && !!runtime && !!options.meshArchive;
  return { options, hosted, snapshot, config, targetMachinePaths, app, runtime, plugins, libraries, iconHash, sources, generatedIcon, mesh, meshArchive, prerequisites, decisions, use, document: index };
}

export async function stageResolvedInputs(closure: Awaited<ReturnType<typeof resolvePackagerInputs>>, folder: string, neutral = true): Promise<PackagerBuildOptions> {
  const { options, hosted, snapshot, config, app, runtime, plugins, libraries, iconHash, sources, generatedIcon } = closure;
  await recheckTargetMachinePaths(closure.targetMachinePaths);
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
  // The closure's totals are known before anything is copied: say them first, then count the copy against them.
  const copies = [stagedApp, ...(libraries ? [libraries.cards, libraries.charts] : []), ...(runtime ? [runtime] : []), ...plugins.map(plugin => plugin.content)];
  const sizes = await Promise.all(copies.map(contentSize));
  const totals = { files: sizes.reduce((sum, size) => sum + size.files, 0), bytes: sizes.reduce((sum, size) => sum + size.bytes, 0) };
  options.log(`closure: ${totals.files.toLocaleString('en-US')} files, ${totals.bytes.toLocaleString('en-US')} bytes to copy`);
  const copying = progressReport({ log: options.log, phase: 'stage', activity: 'copying', ...totals });
  await copyContent(stagedApp, path.join(folder, 'app'), options.signal, copying);
  if (libraries) {
    await copyContent(libraries.cards, path.join(folder, 'app', debugRoot), options.signal, copying);
    await copyContent(libraries.charts, path.join(folder, 'app', debugRoot, 'charts'), options.signal, copying);
  }
  const index = path.join(folder, 'app', 'index.html');
  let document = closure.document;
  if (neutral) document = document.replace(/<link\b[^>]*\bdata-xrb-app-icon\b[^>]*>/gi, tag => {
    if (generatedIcon) tag = tag.replace(/(["'])\.\/xrb-app-icon\.png(\?[^"']*)?\1/i, (_match, quote, query = '') => `${quote}./app-icon.png${query}${quote}`);
    return tag.replace(/\bdata-xrb-app-icon\b/gi, 'data-app-icon');
  }).replace(/<meta\b[^>]*>/gi, tag => tag.replace(/(\bname=["'])xrb-app-card(["'])/gi, '$1app-card$2').replace(/\bdata-xrb-description\b/gi, 'data-app-description'));
  if (options.handPolicy) document = handPolicyDocument(document, options.handPolicy, snapshot, true, true, options.headsetInputs);
  if (options.controllerMapping) document = controllerMappingDocument(document, options.controllerMapping);
  if (options.rendering) document = renderingDocument(document, options.rendering);
  if (typeof options.closeButton === 'boolean') document = shellDocument(document, { closeButton: options.closeButton });
  if (options.ai) document = aiDocument(document, options.ai);
  document = appSettingsDocument(document, options.appSettings);
  if (options.voice && options.embed !== false && options.content !== 'published') document = prependDocumentHead(document, '<meta name="app-voice-assets" content="./voice-assets/">');
  await fs.writeFile(index, document);
  if (options.voice && options.embed !== false && options.content !== 'published') {
    const debugFiles = libraries ? [...libraries.cards.files.map(file => ({ ...file, relative: `${debugRoot}/${file.relative}` })),
      ...libraries.charts.files.map(file => ({ ...file, relative: `${debugRoot}/charts/${file.relative}` }))] : [];
    assertDebugAssets({ root: path.join(folder, 'app'), files: [...stagedApp.files, ...debugFiles] }, stagedConfig?.debug);
  } else assertDebugAssets(await appContent(path.join(folder, 'app')), stagedConfig?.debug);
  // Realistic controller models ship only in headset builds that draw them: the vendored files, licence, notice and manifest.
  const controllerModels = options.headsetInputs?.controllers && options.headsetInputs.controllerModels === 'realistic'
    ? await stageControllerModels(path.join(folder, 'app')) : [];
  const environment = options.headsetInputs?.mode === 'vr' && options.headsetInputs.testEnvironment && options.headsetInputs.testEnvironment !== 'color' ? await stageEnvironmentAssets(path.join(folder, 'app'), { presets: [options.headsetInputs.testEnvironment] }) : [];
  if (controllerModels.length) options.log(`controller models: ${controllerModels.length} files, ${controllerModels.reduce((sum, f) => sum + f.size, 0).toLocaleString('en-US')} bytes`);
  if (runtime) await copyContent(runtime, path.join(folder, 'runtime'), options.signal, copying);
  let meshManifest = closure.mesh?.manifest, meshArchive: { sha256: string } | undefined;
  if (closure.mesh && closure.meshArchive) {
    const archived = await stageMeshArchive(closure.mesh, path.join(folder, 'runtime', 'hand-mesh'), options.log, options.signal);
    meshManifest = archived.manifest; meshArchive = archived;
  }
  if (closure.mesh) await fs.writeFile(path.join(folder, 'runtime/hand-mesh/mesh.json'), meshManifest!, { flag: 'wx' });
  if (closure.mesh?.resources) {
    await fs.mkdir(path.join(folder, SETUP_RESOURCE_PREFIX), { recursive: true });
    for (const [name, bytes] of Object.entries(closure.mesh.resources.files)) await fs.writeFile(path.join(folder, SETUP_RESOURCE_PREFIX, name), bytes, { flag: 'wx' });
  }
  const pluginDirs: Record<string, string> = {};
  for (const plugin of plugins) {
    const target = path.join(folder, 'plugins', plugin.name);
    await copyContent(plugin.content, target, options.signal, copying);
    pluginDirs[plugin.name] = target;
  }
  copying.finish();
  let icon: string | undefined;
  if (options.icon) {
    icon = path.join(folder, 'app-icon.png'); await fs.copyFile(options.icon, icon, constants.COPYFILE_EXCL);
    if (await iconContent(options.icon) !== iconHash || await iconContent(icon) !== iconHash) throw new Error('Package icon changed during input staging');
  }
  await recheckTargetMachinePaths(closure.targetMachinePaths);
  await timedCheck(options.log, 'prerequisites', () => closure.prerequisites.verify());
  for (const plugin of plugins) await timedCheck(options.log, `plugin ${plugin.name}`, () => plugin.verify());
  const checking = progressReport({ log: options.log, phase: 'stage', activity: 'checking copies', ...totals });
  await Promise.all([...(closure.mesh ? [verifyMeshPackage(closure.mesh, options.log, closure.prerequisites)] : []), verifyContent(app, options.signal, checking), ...(runtime ? [verifyContent(runtime, options.signal, checking)] : []), ...plugins.map(plugin => verifyContent(plugin.content, options.signal, checking)), ...(libraries ? [verifyContent(libraries.cards, options.signal, checking), verifyContent(libraries.charts, options.signal, checking)] : [])]);
  checking.finish();
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const inventory: Record<string, string> = Object.fromEntries([
    ['config.json', hash(configBytes)], ...stagedApp.files.map(file => [`app/${file.relative}`, file.relative === 'index.html' ? hash(document) : file.hash]),
    ...(libraries ? [...libraries.cards.files.map(file => [`app/${debugRoot}/${file.relative}`, file.hash]), ...libraries.charts.files.map(file => [`app/${debugRoot}/charts/${file.relative}`, file.hash])] : []),
    ...(runtime?.files.map(file => [`runtime/${file.relative}`, file.hash]) ?? []),
    ...(closure.mesh ? [['runtime/hand-mesh/mesh.json', hash(meshManifest!)]] : []),
    ...(meshArchive ? [[`runtime/hand-mesh/${MESH_ARCHIVE_FILE}`, meshArchive.sha256]] : []),
    ...Object.entries(closure.mesh?.resources?.hashes ?? {}).map(([name, hash]) => [SETUP_RESOURCE_PREFIX + name, hash]),
    ...plugins.flatMap(plugin => plugin.content.files.map(file => [`plugins/${plugin.name}/${file.relative}`, file.hash])),
    ...(icon ? [['app-icon.png', iconHash!]] : []),
    ...controllerModels.map(file => [`app/${file.path}`, file.sha256]),
    ...environment.map(file => [`app/${file.path}`, file.sha256]),
  ]);
  if (neutral) {
    const summary = await portableClosureSummary(folder, inventory, closure.decisions, closure.use, options.signal, options.handSelection);
    const relative = hosted ? 'runtime/closure-summary.json' : 'closure-summary.json';
    if (Object.hasOwn(inventory, relative)) throw new Error('Reserved closure summary destination');
    const bytes = JSON.stringify(summary, null, 2) + '\n';
    await fs.writeFile(path.join(folder, relative), bytes, { flag: 'wx' });
    inventory[relative] = hash(bytes);
    options.log(`closure: ${summary.totals.payloadFiles} payload files, ${summary.totals.payloadBytes} measured bytes (summary excluded); archive, installed and peak disk measurements unavailable before target`);
  }
  const files = Object.freeze(inventory);
  return { stagedTree: Object.freeze({ root: folder, fingerprint: '', files }), app: path.join(folder, 'app'), runtimeDir: hosted ? path.join(folder, 'runtime') : '',
    ...(hosted ? { pluginDirs } : {}), plugins: [...options.plugins], selection: { input: options.selection.input, ...(options.selection.inputs ? { inputs: [...options.selection.inputs] } : {}), display: options.selection.display, platform: options.selection.platform },
    handPolicy: options.handPolicy, handProfile: snapshot, ...(options.headsetInputs ? { headsetInputs: { ...options.headsetInputs } } : {}), ...(options.rendering ? { rendering: { ...options.rendering } } : {}), ...(typeof options.closeButton === 'boolean' ? { closeButton: options.closeButton } : {}), ...(options.ai ? { ai: { ...options.ai } } : {}), ...(options.controllerMapping ? { controllerMapping: structuredClone(options.controllerMapping) } : {}), projectName: options.projectName, identity: { ...options.identity }, config: stagedConfig && frozenHostConfig(stagedConfig), ...(options.content === 'published' ? { content: 'published' as const } : { embed: options.embed !== false }), launchUrl: options.launchUrl,
    icon, iconColor: options.iconColor, out: options.out, workDir: options.workDir, log: options.log };
}

/** A published address with the package's Close button choice as its launch parameter; an unparsable address stays as it is. */
export function closeButtonAddress(address: string, enabled: boolean): string {
  try { const url = new URL(address); url.searchParams.set(CLOSE_BUTTON_PARAMETER, enabled ? '1' : '0'); return url.href; } catch { return address; }
}
