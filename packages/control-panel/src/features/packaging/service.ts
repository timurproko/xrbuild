import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { defaultIcon } from '@xr-build/app-icon';
import { isAppVersion } from '@app/runtime/core';
import { buildDelivery } from '../../build-pipeline.ts';
import { packageOutput } from '../../packages.ts';
import { compareVersions, nextVersion, buildTargetOf, headsetInputsOf, selectionOf, type Manifest, type Project } from '../../projects.ts';
import { checkPublishedAddress, withoutObsoleteEmbed } from '../../package-embed.ts';
import { packagerFor, publishedOnly, targetOf, validSetupStatus, type BuildTarget, type IdentityField, type PackagerBuildOptions, type PackagerDiscovery, type PackagerSetupStatus } from '../../packagers.ts';
import { projectRunOperation, type AdmittedRunSettings, type RunOperation } from '../../run-operation-snapshot.ts';
import type { PortableRunValuesByPlatform } from '../../portable-run-values.ts';
import { resolveRunControllerMapping } from '../../controller-mappings-state.ts';
import { resolveHeadsetInput } from '../../hands-state.ts';
import { webxrHandProvider } from '../../hand-providers.ts';
import { resolvePluginCatalog, pluginOwnsPath } from '../../extension-catalog.ts';
import { meshPackageInput } from '../../hand-mesh-package.ts';
import { exportSource as createSourceExport } from '../../source-export.ts';
import { stampedControllerMapping } from '../../controller-mapping-document.ts';
import { renderDeliveryOptions } from '../../../ui/shared/models/render-settings.ts';
import { resolveRun } from '../../../ui/shared/models/run-resolver.ts';
import { isCursorScale, isCursorStyle, resolveAppSettings } from '@app/runtime';
import { meshChoice } from '../../hand-mesh-state.ts';
import { handProfile } from '@app/runtime/core';
import type { PackagingDeliveryAdmission, PackagingDeliveryInputs, PackagingDeliveryPort, PackagingSourceExportPort, PackageBuildRequest, Packaging, PackagingBuildPort, PackagingIconPort, PackagingSetupPort, PreparedPackageBuild } from './contracts.ts';
import type { Job } from '../../jobs.ts';
import { throwIfJobCancelled } from '../../jobs.ts';
import { HttpError } from '../../http.ts';
import { checkedDomain, checkedPackageStorage, checkedWindowsPackageTitle } from '../../package-storage.ts';
import { handPackageSupport } from '../../hand-package-support.ts';
import type { PluginCatalog } from '../../extension-catalog.ts';

const TARGET_LABEL: Record<BuildTarget, string> = { host: 'Desktop', webxr: 'WebXR' };
const packageSize = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
const BUILTIN_PROVIDERS = new Set(['desktop', 'none', 'mouse', 'keyboard', 'replay', 'simulated']);

type Identity = (manifest: Manifest, platform: string, fields: readonly IdentityField[], publishedOnlyPackager?: boolean) => Record<string, string>;

export const packageIdentityOf: Identity = (manifest, platform, fields, publishedOnlyPackager = false) => {
  const identity = Object.fromEntries(Object.entries(manifest.plugins?.[platform] ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !(publishedOnlyPackager && entry[0] === 'embed')));
  if (fields.some(field => field.key === 'title') && !identity.title) identity.title = manifest.name;
  if (fields.some(field => field.key === 'version') && !identity.version) identity.version = '0.1.0';
  const idField = fields.find(field => field.key === 'id' && field.deriveStyle);
  if (idField && (!identity.id || idField.followsTitle)) {
    const title = identity.title ?? manifest.name;
    if (idField.deriveStyle === 'filename') identity.id = `${idField.prefix ?? ''}${title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
    else {
      const name = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
      identity.id = `${idField.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
    }
  }
  return identity;
};

export function packagingOf(manifest: Manifest | null, registry: PackagerDiscovery, identityOf: Identity, metadataOnly = false): Packaging {
  const none = (platform: string, reason: string, channel = platform): Packaging => ({ available: false, platform, channel, packager: null, fields: [], errors: [], reason });
  if (!manifest) return none('', 'the manifest has errors');
  if (manifest.kind !== 'app') return none('', 'test projects are not packaged');
  const selectedPlatform = selectionOf(manifest).platform;
  const target = buildTargetOf(manifest);
  const found = selectedPlatform
    ? packagerFor(registry, selectedPlatform)
    : registry.found.find(item => item.packager.standalone && targetOf(item.packager) === target) ?? null;
  const platform = selectedPlatform || found?.packager.name || '';
  const channel = selectedPlatform || (target === 'host' && found?.packager.standalone ? 'desktop' : found?.packager.name ?? '');
  if (!found) return none(platform, selectedPlatform ? `no packager plugin for platform "${selectedPlatform}"` : 'the app has no standalone packager');
  if (targetOf(found.packager) !== target) return none(platform, `the "${platform}" packager builds for the ${TARGET_LABEL[targetOf(found.packager)]} target, the app is set to ${TARGET_LABEL[target]}`);
  const effectiveIdentity = identityOf(manifest, platform, found.packager.identityFields, publishedOnly(found.packager));
  const errors = metadataOnly ? [] : found.packager.validate(effectiveIdentity).map(error => ({ field: `plugins.${platform}.${error.field}`, message: error.message }));
  return { available: true, platform, channel, packager: found.packager.name, setupSupported: !!found.packager.setup,
    fields: found.packager.identityFields, ...(effectiveIdentity.id ? { packageId: effectiveIdentity.id } : {}), fullscreen: found.packager.fullscreen === true,
    ...(publishedOnly(found.packager) ? { publishedOnly: true } : {}), errors, reason: null };
}

export function withoutObsoleteContentChoices(manifest: Manifest, registry: PackagerDiscovery): Manifest {
  return withoutObsoleteEmbed(manifest, registry.found.filter(({ packager }) => publishedOnly(packager)).map(({ packager }) => packager.name));
}

export function packagingChoicesOf(manifest: Manifest | null, registry: PackagerDiscovery, identityOf: Identity, metadataOnly = false): Record<string, Packaging> {
  if (!manifest || manifest.kind !== 'app') return {};
  const choices: Array<[BuildTarget, string]> = [['host', ''], ['webxr', ''], ...registry.found
    .filter(({ packager }) => !packager.standalone)
    .map(({ packager }): [BuildTarget, string] => [targetOf(packager), packager.name])];
  return Object.fromEntries(choices.map(([target, platform]) => {
    const candidate: Manifest = { ...manifest };
    if (target === 'webxr') candidate.target = 'webxr'; else delete candidate.target;
    if (platform) candidate.platform = platform; else delete candidate.platform;
    return [`${target}:${platform}`, packagingOf(candidate, registry, identityOf, metadataOnly)];
  }));
}

export function admittedSelection(settings: AdmittedRunSettings) {
  const { selection, hands, revision } = settings, tracked = hands?.runtimeName ? [hands.runtimeName] : [];
  return { input: tracked[0] ?? 'none', inputs: [...selection.inputs.filter(input => input !== 'hand'), ...tracked], display: selection.display, platform: selection.platform,
    handPolicy: hands?.policy ?? 'off' as const, handSource: hands ? { ...hands.source } : null, handPresetId: hands?.presetId ?? 'default', handPresetName: hands?.presetName ?? 'Default',
    handRevision: hands ? hands.baseRevision ?? hands.libraryRevision : revision, handProfile: structuredClone(hands?.profile ?? handProfile()), handPostprocessing: structuredClone(hands?.postprocessing ?? meshChoice(undefined)), handCorrection: structuredClone(hands?.correction) };
}

export async function admitDelivery(port: PackagingDeliveryPort, project: Project, operation: RunOperation, input: { settings?: AdmittedRunSettings; receipt?: import('../../run-operation-snapshot.ts').RunSettingsReceipt }): Promise<PackagingDeliveryAdmission> {
  const settings = input.settings ?? await port.runSettings.capture(project, operation, input.receipt), own = port.manifestOf(project);
  const manifest = operation === 'publish' && settings.platform !== 'headset' ? own : projectRunOperation(own, settings);
  const saved = settings.platform === 'headset' ? (settings.intent as PortableRunValuesByPlatform['headset']).controllers : undefined;
  const controllers = saved && buildTargetOf(manifest) === 'webxr'
    ? resolveRunControllerMapping(saved, settings.choice.kind === 'preset' ? settings.choice : { id: 'custom', name: 'Custom' }, manifest)
    : await port.appControllerMapping(manifest);
  return { settings, controllers: structuredClone(controllers) };
}

export function deliverySelection(port: PackagingDeliveryPort, manifest: Manifest, settings: AdmittedRunSettings): PackagingDeliveryInputs['selection'] {
  const selection = port.admittedSelection(settings);
  if (settings.platform !== 'headset') return selection;
  const headsetInputs = headsetInputsOf(manifest), hands = resolveHeadsetInput(selectionOf(manifest).inputs ?? [], headsetInputs.hands, { providers: [webxrHandProvider()] });
  return { ...selection, input: hands.input, inputs: hands.inputs, platform: selectionOf(manifest).platform, handPolicy: hands.policy, headsetInputs };
}

export async function deliveryInputs(port: PackagingDeliveryPort, own: Manifest, admission: PackagingDeliveryAdmission): Promise<PackagingDeliveryInputs> {
  const { settings, controllers } = admission;
  await port.runSettings.recheck(settings);
  const manifest = projectRunOperation(own, settings), packaging = packagingOf(manifest, port.registry, packageIdentityOf);
  const packager = packaging.available ? packagerFor(port.registry, packaging.platform)?.packager : undefined;
  const headset = buildTargetOf(manifest) === 'webxr', selection = deliverySelection(port, manifest, settings);
  await port.requirePlatform(selection.platform);
  const plugins = headset ? [] : [...selection.inputs ?? [], selection.display, selection.platform].filter(name => !!name && !BUILTIN_PROVIDERS.has(name));
  const config = headset ? undefined : await port.runtimeConfig(manifest, selection);
  if (config && packager?.standalone) delete config.plugins[packaging.platform];
  if (config) {
    const chosen = settings.platform === 'desktop' ? (settings.intent as PortableRunValuesByPlatform['desktop']).general?.fullscreen : undefined;
    const fullscreen = chosen ?? (settings.fullscreen || manifest.plugins?.[packaging.platform]?.fullscreen === 'true');
    const runtime = resolveRun({ operation: 'host-runtime', backend: 'package', display: selection.display, run: { fullscreen, flat: settings.flat }, forcedFullscreen: packager?.fullscreen });
    const { managedMonitor: _screen, monitor: _index, ...desktop } = (config.plugins.desktop ?? {}) as Record<string, unknown>;
    if (selection.display === 'desktop') config.plugins.desktop = { ...desktop, fullscreen: runtime.desktopFullscreen };
    else if (config.plugins.desktop) config.plugins.desktop = desktop;
    Object.assign(config, runtime.config);
    if (isCursorStyle(manifest.cursor)) Object.assign(config, { cursor: manifest.cursor });
    if (isCursorScale(manifest.cursorScale)) Object.assign(config, { cursorScale: manifest.cursorScale });
  }
  return { m: manifest, selection, plugins, config, packaging, controllers };
}

export async function sourceExport(port: PackagingSourceExportPort, project: Project, body: { receipt?: import('../../run-operation-snapshot.ts').RunSettingsReceipt; settings?: AdmittedRunSettings } = {}): Promise<Job> {
  port.refuseIfBusy(project.id);
  return port.withPluginServices(async () => {
    const admission = await admitDelivery(port.delivery, project, 'export', body), { settings } = admission;
    project = await port.prepareProject(project);
    const own = port.editableManifest(project);
    if (own.kind !== 'app') throw new HttpError(409, 'Only apps can be exported');
    const { m, selection, plugins: runPlugins, config, controllers } = await deliveryInputs(port.delivery, own, admission);
    return port.startSourceJob(project.id, `Export source: ${m.name}`, async context => {
      await port.checkEffectiveManifest(project);
      await port.delivery.runSettings.recheck(settings);
      await port.checkHandPackageSupport(settings);
      for (const line of port.deliveryLines(admission)) context.line(line);
      context.line(`Platform: ${selection.platform || 'none (Desktop)'}`);
      const hosted = buildTargetOf(m) !== 'webxr' && (selection.handPolicy === 'native' || selection.display !== 'desktop' || !!selection.platform || (selection.inputs ?? [selection.input]).some(input => !['', 'none', 'mouse', 'keyboard'].includes(input)));
      let native: import('../../packagers.ts').PackagerBuildOptions | undefined;
      const out = path.join(port.workspace, 'builds', 'source'), workDir = path.join(port.workspace, 'build', 'source');
      if (hosted) {
        const fresh = await port.hostFreshness();
        if (!fresh.exists || fresh.outdated) throw new HttpError(409, 'Rebuild the host and selected providers before exporting native source');
        const built = await port.pluginDirs(), pluginNames = [...new Set(runPlugins)];
        if (pluginNames.some(name => !built[name])) throw new HttpError(409, 'A selected provider is not built; rebuild the host first');
        const pluginDirs = Object.fromEntries(pluginNames.map(name => [name, built[name]]));
        const catalog = await resolvePluginCatalog(port.workspace, port.repo), pluginPayloads: Record<string, { sourceRoot: string; dependencyRoot: string; owner: string }> = {};
        for (const name of pluginNames) {
          const owner = catalog.selected.find(plugin => pluginOwnsPath(plugin, built[name]));
          if (owner) pluginPayloads[name] = { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, owner: owner.key };
        }
        await port.ensureBrowserBuild(project, m, context);
        const entry = project.workingRoot ? await port.effectiveEntry(project) : port.entryOf(project, m);
        native = { debug: await port.deliveryDebug(settings), workspace: port.workspace, app: entry, runtimeDir: fresh.runtimeDir, plugins: pluginNames, pluginDirs, pluginPayloads, selection,
          handPolicy: selection.handPolicy, handCorrection: selection.handCorrection,
          handSelection: { presetId: selection.handPresetId, revision: selection.handRevision }, deliveryContext: 'desktop-export', config,
          mesh: selection.handPolicy === 'native' ? await meshPackageInput(port.repo, port.workspace, selection.handPostprocessing) : undefined,
          projectName: m.name, identity: {}, out, workDir, signal: context.signal, log: context.line };
      }
      if (native) await port.prepareNative(context, native);
      const packageInfo = packagingOf(m, port.delivery.registry, packageIdentityOf);
      const packageTitle = m.plugins?.[packageInfo.platform]?.title;
      const title = typeof packageTitle === 'string' && packageTitle.trim() ? packageTitle : m.name;
      const result = await port.withStage('source', context.line, stage => createSourceExport({ sourceDir: project.dir, dependencyRoot: project.workingRoot ?? port.projects, native, title,
        handPolicy: selection.handPolicy, handProfile: selection.handProfile, headsetInputs: selection.headsetInputs, ...renderDeliveryOptions(m),
        ...(controllers ? { controllerMapping: stampedControllerMapping(controllers) } : {}), log: context.line }, path.join(stage.root, 'inputs'), out, workDir));
      port.openInShell(out);
      return { zip: result.file, sizeBytes: result.sizeBytes };
    });
  });
}

export function renderIcon(port: PackagingIconPort, project: Project): Job {
  const initial = project.origin === 'bundled' ? port.manifestOf(project) : port.editableManifest(project);
  if (!initial) throw new HttpError(409, 'the project manifest is unavailable');
  if (project.origin !== 'bundled') port.assertWritable(project, path.resolve(project.dir, initial.icon ?? 'icon.png'), true);
  return port.startIconJob(project.id, `Icon render: ${initial.name}`, async context => {
    project = await port.prepareProject(project);
    const manifest = port.editableManifest(project), entry = port.entryOf(project, manifest);
    const rel = manifest.icon ?? 'icon.png', output = path.resolve(project.dir, rel);
    port.assertWritable(project, output);
    if (project.workingRoot) await port.ensureBrowserBuild(project, manifest, context);
    const fresh = await port.hostFreshness();
    if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
    port.assertWritable(project, output);
    await context.run(process.execPath, [port.appIconFile, 'render', '--app', entry, '--out', output, '--runtime', fresh.runtimeDir], { cwd: port.repo });
    if (!manifest.icon) await port.updateManifestIcon(project.id, rel);
  });
}

export async function packageBuild(port: PackagingBuildPort, project: Project, body: PackageBuildRequest): Promise<Job> {
  const waiting = port.jobs.active().some(job => job.kind === 'host-rebuild');
  if (!waiting && (port.servicesChanging() || port.preparingRebuild())) throw port.servicesRefusal('Plugin services are changing; retry after the update');
  const domainError = project.errors.find(error => error.field === 'domain');
  if (domainError) throw new HttpError(400, domainError.message);
  try { checkedDomain(project.manifest?.domain); }
  catch (error) { throw new HttpError(400, (error as Error).message); }
  const admission = await admitDelivery(port.delivery, project, 'build', body), { settings } = admission;
  const manifest = projectRunOperation(port.delivery.manifestOf(project), settings);
  // The Domain a package freezes is the admitted Desktop value, which may replace app.json's (already checked) one.
  try { checkedDomain(manifest.domain); }
  catch (error) { throw new HttpError(400, (error as Error).message); }
  await port.checkHandPackageSupport(settings);
  const prepare = () => port.withPluginServices(async () => preparePackageBuild(port, await port.prepareProject(project), body, admission));
  if (waiting) return port.startPackageJob(project.id, `Build package: ${manifest.name}`, async context => (await prepare()).work(context));
  const packageInfo = packagingOf(manifest, port.delivery.registry, packageIdentityOf), native = settings.target.startsWith('host:');
  try { await port.packagePublication(manifest, packageInfo.platform, packagerFor(port.delivery.registry, packageInfo.platform)?.packager.content); }
  catch (error) { throw new HttpError(409, (error as Error).message); }
  if (await port.preparationNeeded({ action: 'package', native })) {
    project = await port.prepareProject(project);
    return port.startPackageJob(project.id, `Build package: ${project.manifest?.name ?? project.id}`, async context => {
      await port.prepareForPackage(context, native);
      return (await prepare()).work(context);
    });
  }
  return port.withPluginServices(async () => {
    const recipe = await preparePackageBuild(port, await port.prepareProject(project), body, admission);
    return port.startPackageJob(project.id, recipe.title, recipe.work);
  });
}

export async function preparePackageBuild(port: PackagingBuildPort, project: Project, body: PackageBuildRequest, admission: PackagingDeliveryAdmission): Promise<PreparedPackageBuild> {
  const own = port.editableManifest(project), { settings } = admission;
  const { m, selection, plugins, config, packaging, controllers } = await deliveryInputs(port.delivery, own, admission);
  if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
  const packager = selectedPackager(m, port.delivery.registry, packageIdentityOf);
  const setup = await packageSetupStatus(m, port.delivery.registry, packageIdentityOf);
  if (setup.state !== 'ready') throw new HttpError(409, setup.reason ?? 'package tools are not ready: run Setup before building', { needsSetup: setup.state });
  const baseIdentity = packageIdentityOf(m, packaging.platform, packager.identityFields, publishedOnly(packager));
  const str = (key: string) => baseIdentity[key];
  const entry = port.entryOf(project, m);
  const version = body.version ?? str('version') ?? '0.1.0';
  let out: string;
  try { out = packageOutput(path.join(port.workspace, 'builds'), packaging.channel, version); }
  catch (error) { throw new HttpError(400, (error as Error).message); }
  const identity = { ...baseIdentity, version };
  if (config && packager.identityFields.some(field => field.key === 'id') && typeof str('id') === 'string') {
    try { checkedWindowsPackageTitle(str('title') ?? m.name, str('id')); }
    catch (error) { throw new HttpError(400, (error as Error).message); }
  }
  const identityErrors = packager.validate(identity).map(error => ({ field: `plugins.${packaging.platform}.${error.field}`, message: error.message }));
  if (identityErrors.length) throw new HttpError(400, identityErrors.map(error => error.message).join('; '), { errors: identityErrors });
  if (config && isAppVersion(version)) Object.assign(config, { appVersion: version });
  if (config && packager.identityFields.some(field => field.key === 'id')) {
    try { Object.assign(config, { packageStorage: checkedPackageStorage(m.domain, str('id')) }); }
    catch (error) { throw new HttpError(400, (error as Error).message); }
  } else if (config) Object.assign(config, { dataFolder: await port.readAppDataFolder() });
  const confirm = new Set(body.confirm ?? []);
  const existing = str('id') ? await port.packages.versionsOf(str('id')!, packaging.channel) : [];
  const taken = (value: string) => existing.some(item => compareVersions(item, value) === 0);
  const replaced = taken(version)
    ? (await port.packages.list()).filter(pkg => pkg.id === str('id') && pkg.channel === packaging.channel && pkg.version !== null && compareVersions(pkg.version, version) === 0)
    : [];
  if (taken(version) && (!confirm.has('replace-version') || !replaced.length)) {
    let suggested = nextVersion(version);
    while (taken(suggested)) suggested = nextVersion(suggested);
    throw new HttpError(409, `Version ${version} is already packaged. Delete it and build again?`,
      { needsConfirm: 'replace-version', version, suggested, packages: replaced.map(pkg => ({ file: pkg.file, sizeBytes: pkg.sizeBytes })) });
  }
  const headset = buildTargetOf(m) === 'webxr';
  const hostInputs = async () => {
    const fresh = await port.hostFreshness();
    if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
    if (fresh.outdated && !confirm.has('host'))
      throw new HttpError(409, `Host sources or plugins changed (${fresh.newestSource ?? 'source membership'}): the package would ship outdated artifacts. Rebuild the host first?`, { needsConfirm: 'host' });
    const built = await port.pluginDirs(), missing = plugins.filter(name => !built[name]);
    if (missing.length) throw new HttpError(409, `plugin ${missing.join(', ')} is not built in the workspace: rebuild the host first`);
    const pluginPayloads: Record<string, { sourceRoot: string; dependencyRoot: string; owner: string }> = {};
    const catalog = await resolvePluginCatalog(port.workspace, port.repo);
    for (const name of plugins) {
      const owner = catalog.selected.find(plugin => pluginOwnsPath(plugin, built[name]));
      if (owner) pluginPayloads[name] = { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, owner: owner.key };
    }
    return { runtimeDir: fresh.runtimeDir, pluginDirs: Object.fromEntries(plugins.map(name => [name, built[name]])) as Record<string, string>, pluginPayloads };
  };
  if (!headset && !port.jobs.active().some(job => job.kind === 'host-rebuild')) await hostInputs();
  const mesh = !headset && selection.handPolicy === 'native' ? await meshPackageInput(port.repo, port.workspace, selection.handPostprocessing) : undefined;
  let publication: Awaited<ReturnType<PackagingBuildPort['packagePublication']>>;
  try { publication = await port.packagePublication(m, packaging.platform, packager.content); }
  catch (error) { throw new HttpError(409, (error as Error).message); }
  const { embed, launchUrl } = publication;
  const debug = embed === false ? undefined : await port.deliveryDebug(settings);
  const selectedMesh = meshChoice(mesh?.choice);
  if (!embed && launchUrl && mesh && selectedMesh.selected && selectedMesh.enabled !== false) {
    try { await checkPublishedAddress(launchUrl); }
    catch (error) { throw new HttpError(409, (error as Error).message); }
  }
  const label = str('id') ?? m.name, platform = packaging.platform;
  return { title: `Build and package (${packager.name}): ${label} ${version}`, work: async context => {
    throwIfJobCancelled(context);
    await port.delivery.runSettings.recheck(settings);
    await packager.prepareBuild?.({ identity: Object.freeze({ ...identity }), log: line => context.line(line), signal: context.signal });
    throwIfJobCancelled(context);
    const { runtimeDir, pluginDirs, pluginPayloads } = headset ? { runtimeDir: '', pluginDirs: {} as Record<string, string>, pluginPayloads: {} } : await hostInputs();
    for (const pkg of replaced) {
      context.line(`Deleting the existing package of version ${version}: ${pkg.file} (${packageSize(pkg.sizeBytes)})`);
      try { await port.packages.delete(pkg.channel, pkg.file, pkg.folder); }
      catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        const reason = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'it is in use or locked by another program' : (error as Error).message;
        throw new Error(`Could not delete the existing package ${pkg.file}: ${reason}. Close what uses it, then build again.`);
      }
    }
    await port.ensureBrowserBuild(project, m, context);
    for (const line of port.deliveryLines(admission)) context.line(line);
    context.line(headset ? `${packager.name} package of ${project.id} ${version}: WebXR headset app (no host)`
      : `${packager.name} package of ${project.id} ${version}: ${selection.display} + ${(selection.inputs ?? []).join(', ')} + ${selection.platform}; plugins ${plugins.join(', ') || 'none'}`);
    let packageIcon = m.icon ? path.resolve(project.dir, m.icon) : undefined;
    if (!packageIcon && m.iconShape && m.iconShape !== 'sphere') {
      packageIcon = path.join(os.tmpdir(), 'xrb-icons', `default-${m.iconColor ?? 'blue'}-${m.iconShape}.png`);
      await fs.mkdir(path.dirname(packageIcon), { recursive: true });
      await fs.writeFile(packageIcon, defaultIcon(512, m.iconColor, m.iconShape));
    }
    const relay = await port.relayStamp(project.id, publication.content ? 'page' : headset ? 'headset' : selection.platform ? 'station' : 'desktop');
    if (relay.note) context.line(relay.note);
    const options: PackagerBuildOptions = {
      workspace: port.workspace, app: project.workingRoot ? await port.effectiveEntry(project) : entry, runtimeDir,
      ...(headset ? {} : { pluginDirs, pluginPayloads }), plugins, selection, handPolicy: selection.handPolicy, headsetInputs: selection.headsetInputs,
      ...(controllers ? { controllerMapping: stampedControllerMapping(controllers) } : {}), handCorrection: selection.handCorrection,
      handSelection: { presetId: selection.handPresetId, revision: selection.handRevision }, mesh, debug, projectName: m.name, identity, config, embed,
      ...(publication.content ? { content: publication.content } : {}), launchUrl, publication: publication.publication,
      appSettings: embed !== false && !publication.content && m.appSettings?.length ? resolveAppSettings(m.appSettings, m.appSettingValues) : undefined,
      icon: packageIcon, iconColor: m.iconColor, signal: context.signal, ...renderDeliveryOptions(m),
      ...(typeof m.closeButton === 'boolean' ? { closeButton: m.closeButton } : {}), ...(relay.config ? { ai: relay.config } : {}),
      out, workDir: path.join(port.workspace, 'build', packaging.channel), log: message => context.line(message),
    };
    if (packager.needs?.source) options.source = { sourceDir: project.dir, dependencyRoot: project.workingRoot ?? port.projects,
      native: !headset && (selection.handPolicy === 'native' || selection.display !== 'desktop' || !!selection.platform || (selection.inputs ?? [selection.input]).some(input => !['', 'none', 'mouse', 'keyboard'].includes(input))) ? { ...options } : undefined,
      handPolicy: selection.handPolicy, handProfile: selection.handProfile, headsetInputs: selection.headsetInputs, rendering: options.rendering, controllerMapping: options.controllerMapping, log: options.log };
    if (!headset) await port.prepareDelivery(context, options);
    const result = await port.withStage('package', context.line, stage => buildDelivery(packager, options, path.join(stage.root, 'inputs'), path.resolve(entry) === path.resolve(project.dir)))
      .catch(async error => { await fs.rmdir(out).catch(() => {}); throw error; });
    await port.updateManifest(project.id, current => ({ ...current, plugins: { ...current.plugins, [platform]: { ...current.plugins?.[platform], ...identity, lastPackaged: version, version: nextVersion(version) } } }));
    context.line(`package ${label} ${version}: ${result.file} (${(result.sizeBytes / 1e9).toFixed(2)} GB). Next version: ${nextVersion(version)}`);
    return { zip: result.file, sizeBytes: result.sizeBytes, version };
  } };
}

export async function checkHandPackageSupport(settings: Pick<AdmittedRunSettings, 'target' | 'hands'>, loadCatalog: () => Promise<PluginCatalog>): Promise<void> {
  if (!settings.target.startsWith('host:') || !settings.hands) return;
  const catalog = await loadCatalog();
  const support = handPackageSupport(settings.hands.postprocessing, catalog.selected.flatMap(plugin => plugin.meta.handMesh
    ? [{ owner: plugin.key, id: plugin.meta.handMesh.id, declaration: plugin.meta.handMesh }] : []));
  if (support.reason) throw new HttpError(409, support.reason);
}

export async function preparePackageSetup(port: PackagingSetupPort, project: import('../../projects.ts').Project, acceptTerms: boolean, step?: string): Promise<Job> {
  port.editableManifest(project);
  const manifest = await port.deliveryManifest(project), packager = selectedPackager(manifest, port.registry, packageIdentityOf);
  if (!packager.setup || !packager.setupStatus) throw new HttpError(409, 'this packager does not offer setup');
  const status = await port.setupStatus(project, manifest);
  // Only install an explicit missing step the packager marked installable, after its own license is accepted.
  if (step !== undefined) {
    const target = status.steps?.find(item => item.id === step);
    if (!target || !target.installable || target.state !== 'missing') throw new HttpError(409, 'this setup step cannot be installed now; refresh the checklist');
    if (target.termsUrl && !acceptTerms) throw new HttpError(409, 'accept the license before installing', { termsUrl: target.termsUrl });
    return port.startJob(project.id, `Install ${target.label} (${packager.name})`, async context => {
      // Cancel must reach each packager's downloads and installer processes.
      try { await packager.setup!({ log: context.line, acceptTerms, step, signal: context.signal }); }
      catch (error) { throwIfJobCancelled(context); throw error; }
      // Setup may alter plugin configuration, so the shared discovery gate can reject a nested status check here.
      const raw = await packager.setupStatus!();
      const after = validSetupStatus(raw) ? raw.steps?.find(item => item.id === step) : undefined;
      if (after?.state !== 'ready') throw new Error(`${target.label} is not ready after installing`);
      context.line(`${target.label} is ready.`);
      return { platform: packager.name, step };
    });
  }
  if (status.state !== 'setup-required') throw new HttpError(409, status.reason ?? `packager is ${status.state}; setup is not available`);
  if (status.termsUrl && !acceptTerms) throw new HttpError(409, 'acknowledge the packager terms before setup', { termsUrl: status.termsUrl });
  return port.startJob(project.id, `Set up package tools (${packager.name})`, async context => {
    await port.checkEffectiveManifest(project);
    await packager.setup!({ log: context.line, acceptTerms });
    const ready = await port.setupStatus(project, manifest);
    if (ready.state !== 'ready') throw new Error(ready.reason ?? 'packager prerequisites are not ready after setup');
    context.line('Package tools are ready. Build package is available.');
    return { platform: packager.name };
  });
}



export async function packageSetupStatus(manifest: Manifest, registry: PackagerDiscovery, identityOf: Identity): Promise<PackagerSetupStatus> {
  const packaging = packagingOf(manifest, registry, identityOf);
  if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
  const packager = packagerFor(registry, packaging.platform)!.packager;
  if (!packager.setupStatus) return { state: 'ready' };
  let status: unknown;
  try { status = await packager.setupStatus({ identity: Object.freeze(identityOf(manifest, packaging.platform, packager.identityFields, publishedOnly(packager))) }); }
  catch { return { state: 'unavailable', reason: 'Could not check packaging prerequisites. Try again later.' }; }
  if (!validSetupStatus(status)) return { state: 'unavailable', reason: 'Packager returned an invalid prerequisite status.' };
  const { state, reason, termsUrl, steps } = status;
  return { state, ...(reason !== undefined ? { reason } : {}), ...(termsUrl !== undefined ? { termsUrl } : {}),
    ...(steps ? { steps: steps.map(({ id, label, state: stepState, detail, installable, termsUrl: stepTerms }) => ({ id, label, state: stepState,
      ...(detail !== undefined ? { detail } : {}), ...(installable ? { installable } : {}), ...(stepTerms ? { termsUrl: stepTerms } : {}) })) } : {}) };
}

export function selectedPackager(manifest: Manifest, registry: PackagerDiscovery, identityOf: Identity) {
  const packaging = packagingOf(manifest, registry, identityOf);
  if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
  return packagerFor(registry, packaging.platform)!.packager;
}

export type { IdentityField };
