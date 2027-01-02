// The packaging feature's ports: what Build, Export, the icon render and the setup read from and call on the panel.
// Each reads the panel when it is called, so a seam a test replaces on the panel is honoured.
import path from 'node:path';
import { readAppDataFolder } from '../../app-data-folder.ts';
import type { DebugTools } from '../../debug-tools.ts';
import { deliveryLines } from '../../delivery-lines.ts';
import { effectiveProjectOutput } from '../../embedded-project-output.ts';
import { resolvePluginCatalog } from '../../extension-catalog.ts';
import { meshPackageInput } from '../../hand-mesh-package.ts';
import { resolvedHostFreshness } from '../../host-build.ts';
import type { JobContext, JobRunner } from '../../jobs.ts';
import { assertWritablePath } from '../../project-access.ts';
import { packagePublication } from '../../package-embed.ts';
import { packageDeliveryNeeds } from '../../package-staging.ts';
import { requireVoiceFiles, voiceStoreRoot, type VoiceFile } from '../../voice-model-store.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { RebuildPreparationRequest } from '../rebuild/contracts.ts';
import type {
  PackagingBuildPort, PackagingDeliveryPort, PackagingIconPort, PackagingProjectPort, PackagingSetupPort, PackagingSourceExportPort,
} from './contracts.ts';
import { admittedSelection, checkHandPackageSupport } from './service.ts';

const DELIVERY_PREPARATIONS = ['delivery-runtimes', 'plugin-dependencies'];
const APP_ICON = path.join('packages', 'app-icon', 'src', 'cli.ts');

/** The panel members the packaging ports read. */
export interface PackagingHost {
  readonly repo: string;
  readonly workspace: string;
  readonly projects: string;
  readonly jobs: PackagingBuildPort['jobs'];
  readonly packages: PackagingBuildPort['packages'];
  readonly runSettings: PackagingDeliveryPort['runSettings'] & { deliveryManifest(project: Project): Promise<Manifest> };
  readonly packagers: PackagingDeliveryPort['registry'];
  readonly publishers: Parameters<typeof packagePublication>[2];
  readonly appAi: { relayStamp: PackagingBuildPort['relayStamp'] };
  readonly rebuild: { browserBuild: { checkEffectiveManifest(project: Project): Promise<void> } };
  readonly changingPlugins: boolean;
  readonly preparingRebuild: boolean;
  readonly debugTools: Pick<DebugTools, 'portableConfig'>;
  manifestOf(project: Project): Manifest;
  requiredVoiceFiles(manifest: Manifest): Promise<VoiceFile[]>;
  appControllerMapping: PackagingDeliveryPort['appControllerMapping'];
  requirePlatform(platform: string): Promise<void>;
  runtimeConfig: PackagingDeliveryPort['runtimeConfig'];
  refuseIfBusy(projectId: string): void;
  withPluginServices: PackagingSourceExportPort['withPluginServices'];
  prepareProject(project: Project): Promise<Project>;
  editableManifest(project: Project): Manifest;
  writableRoot(project: Project): string;
  entryOf(project: Project, manifest: Manifest): string;
  startJob(...args: Parameters<JobRunner['start']>): ReturnType<JobRunner['start']>;
  pluginDirs(): Promise<Record<string, string>>;
  ensureBrowserBuild(project: Project, manifest: Manifest, context: JobContext): Promise<void>;
  prepareFor(context: JobContext, request: RebuildPreparationRequest, only?: readonly string[]): Promise<unknown>;
  withStage: PackagingBuildPort['withStage'] & PackagingSourceExportPort['withStage'];
  openInShell(folder: string): void;
  servicesRefusal(message: string): Error;
  preparationNeeded(request: { action: 'package'; native: boolean }): Promise<boolean>;
  updateManifest: PackagingBuildPort['updateManifest'];
  packageBuild: PackagingProjectPort['packageBuild'];
  packageSetup: PackagingProjectPort['packageSetup'];
  packageSetupStatus(project: Project, manifest?: Manifest): ReturnType<PackagingProjectPort['packageSetupStatus']>;
  sourceExport: PackagingProjectPort['sourceExport'];
  renderIcon: PackagingProjectPort['renderIcon'];
}

/** Hand processing chosen for this delivery can be packaged; a web page never processes hands. */
const handSupportCheck = (host: PackagingHost): PackagingBuildPort['checkHandPackageSupport'] => settings => checkHandPackageSupport(settings, () => resolvePluginCatalog(host.workspace, host.repo));

/** The admitted Debug overlay with the files it needs offline; nothing when it is off or empty of layouts. */
const debugOverlay = (host: PackagingHost): PackagingBuildPort['deliveryDebug'] => async ({ debug }) => debug?.preset ? host.debugTools.portableConfig(debug, debug.preset) : undefined;

export function packagingDeliveryPort(host: PackagingHost): PackagingDeliveryPort {
  return {
    runSettings: host.runSettings,
    get registry() { return host.packagers; },
    admittedSelection,
    manifestOf: project => host.manifestOf(project),
    appControllerMapping: manifest => host.appControllerMapping(manifest),
    requirePlatform: platform => host.requirePlatform(platform),
    runtimeConfig: (manifest, selection) => host.runtimeConfig(manifest, selection),
  };
}

export function packagingSetupPort(host: PackagingHost): PackagingSetupPort {
  return {
    get registry() { return host.packagers; },
    deliveryManifest: project => host.runSettings.deliveryManifest(project),
    editableManifest: project => host.editableManifest(project),
    setupStatus: (project, manifest) => host.packageSetupStatus(project, manifest),
    startJob: (projectId, title, work) => host.startJob('packager-setup', projectId, title, work),
    checkEffectiveManifest: project => host.rebuild.browserBuild.checkEffectiveManifest(project),
  };
}

export function packagingSourcePort(host: PackagingHost): PackagingSourceExportPort {
  return {
    delivery: packagingDeliveryPort(host),
    repo: host.repo,
    workspace: host.workspace,
    projects: host.projects,
    refuseIfBusy: projectId => host.refuseIfBusy(projectId),
    withPluginServices: work => host.withPluginServices(work),
    prepareProject: project => host.prepareProject(project),
    editableManifest: project => host.editableManifest(project),
    startSourceJob: (projectId, title, work) => host.startJob('source-export', projectId, title, work),
    checkEffectiveManifest: project => host.rebuild.browserBuild.checkEffectiveManifest(project),
    checkHandPackageSupport: handSupportCheck(host),
    deliveryLines,
    deliveryDebug: debugOverlay(host),
    hostFreshness: () => resolvedHostFreshness(host.repo, host.workspace),
    pluginDirs: () => host.pluginDirs(),
    ensureBrowserBuild: (project, manifest, context) => host.ensureBrowserBuild(project, manifest, context),
    effectiveEntry: async project => (await effectiveProjectOutput(host.repo, host.workspace, project)).entry,
    entryOf: (project, manifest) => host.entryOf(project, manifest),
    meshPackageInput: choice => meshPackageInput(host.repo, host.workspace, choice),
    prepareNative: (context, native) => host.prepareFor(context, { action: 'package', delivery: packageDeliveryNeeds(native) }, DELIVERY_PREPARATIONS),
    withStage: (kind, line, use) => host.withStage(kind, line, use),
    openInShell: folder => host.openInShell(folder),
  };
}

export function packagingBuildPort(host: PackagingHost): PackagingBuildPort {
  return {
    delivery: packagingDeliveryPort(host),
    jobs: host.jobs,
    packages: host.packages,
    repo: host.repo,
    workspace: host.workspace,
    projects: host.projects,
    servicesChanging: () => host.changingPlugins,
    preparingRebuild: () => host.preparingRebuild,
    servicesRefusal: message => host.servicesRefusal(message),
    checkHandPackageSupport: handSupportCheck(host),
    packagePublication: (manifest, platform, content) => packagePublication(manifest, platform, host.publishers, content),
    preparationNeeded: request => host.preparationNeeded(request),
    prepareProject: project => host.prepareProject(project),
    editableManifest: project => host.editableManifest(project),
    entryOf: (project, manifest) => host.entryOf(project, manifest),
    hostFreshness: () => resolvedHostFreshness(host.repo, host.workspace),
    pluginDirs: () => host.pluginDirs(),
    ensureBrowserBuild: (project, manifest, context) => host.ensureBrowserBuild(project, manifest, context),
    effectiveEntry: async project => (await effectiveProjectOutput(host.repo, host.workspace, project)).entry,
    prepareForPackage: (context, native) => host.prepareFor(context, { action: 'package', native }),
    prepareDelivery: (context, options) => host.prepareFor(context, { action: 'package', delivery: packageDeliveryNeeds(options) }, DELIVERY_PREPARATIONS),
    voicePackageInput: async manifest => {
      const files = await host.requiredVoiceFiles(manifest);
      if (!files.length) return undefined;
      await requireVoiceFiles(host.repo, host.workspace, files, manifest.name);
      return { root: voiceStoreRoot(host.workspace), notices: path.join(host.repo, 'embedded/projects/core/voice-assistant/licenses'), files };
    },
    deliveryDebug: debugOverlay(host),
    readAppDataFolder: () => readAppDataFolder(host.workspace),
    relayStamp: (projectId, target) => host.appAi.relayStamp(projectId, target),
    withStage: (kind, line, use) => host.withStage(kind, line, use),
    updateManifest: (projectId, update) => host.updateManifest(projectId, update),
    deliveryLines,
    withPluginServices: work => host.withPluginServices(work),
    startPackageJob: (projectId, title, work) => host.startJob('package', projectId, title, work),
  };
}

export function packagingIconPort(host: PackagingHost): PackagingIconPort {
  return {
    repo: host.repo,
    appIconFile: APP_ICON,
    prepareProject: project => host.prepareProject(project),
    manifestOf: project => host.manifestOf(project),
    editableManifest: project => host.editableManifest(project),
    writableRoot: project => host.writableRoot(project),
    assertWritable: (project, output, initial) => assertWritablePath(host.repo, initial ? host.projects : host.writableRoot(project), output),
    entryOf: (project, manifest) => host.entryOf(project, manifest),
    ensureBrowserBuild: (project, manifest, context) => host.ensureBrowserBuild(project, manifest, context),
    hostFreshness: () => resolvedHostFreshness(host.repo, host.workspace),
    updateManifestIcon: (projectId, icon) => host.updateManifest(projectId, current => ({ ...current, icon })),
    startIconJob: (projectId, title, work) => host.startJob('icon-render', projectId, title, work),
  };
}

export function packagingProjectPort(host: PackagingHost): PackagingProjectPort {
  return {
    packageBuild: (project, body) => host.packageBuild(project, body),
    packageSetup: (project, acceptTerms, step) => host.packageSetup(project, acceptTerms, step),
    packageSetupStatus: project => host.packageSetupStatus(project),
    sourceExport: (project, body) => host.sourceExport(project, body),
    renderIcon: project => host.renderIcon(project),
  };
}
