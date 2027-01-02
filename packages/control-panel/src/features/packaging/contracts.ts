import type { Job, JobContext } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PackageList } from '../../packages.ts';
import type { PackageDataFolder } from '../../package-data-folder.ts';
import type { PackageStorage } from '../../package-storage.ts';
import type { IdentityField, PackagerDiscovery } from '../../packagers.ts';
import type { PackagerSetupStatus } from '../../../ui/shared/models/package-setup.ts';
import type { FieldError } from '../../projects.ts';
import type { AdmittedRunSettings, RunSettingsReceipt } from '../../run-operation-snapshot.ts';
import type { ResolvedControllerMapping } from '../../controller-mappings-state.ts';
import type { XrInputs } from '../../hand-policy-document.ts';
import type { HandProviderKey } from '../../hand-providers.ts';
import type { MeshChoice } from '../../hand-mesh-state.ts';
import type { CorrectionChoice } from '../../hand-correction-state.ts';
import type { RunSettings } from '../../run-settings-api.ts';
import type { PackagerBuildOptions, RoleSelection } from '../../packagers.ts';
import type { AppAiConfig } from '@app/runtime';
import type { JobStage } from '../../job-staging.ts';
import type { MeshPackageInput } from '../../hand-mesh-package.ts';

export interface RunAdmission { receipt?: RunSettingsReceipt; settings?: AdmittedRunSettings }

export interface Packaging {
  available: boolean;
  platform: string;
  channel: string;
  packager: string | null;
  setupSupported?: boolean;
  fields: IdentityField[];
  packageId?: string;
  fullscreen?: boolean;
  publishedOnly?: boolean;
  errors: FieldError[];
  reason: string | null;
}

export interface PackagingRoutePort {
  packages: Pick<PackageList, 'list' | 'delete'>;
  openFolder(channel: string): Promise<string>;
  /** The folder the Domain field's Open folder button shows, and whether it exists. */
  dataFolder(storage: PackageStorage): Promise<PackageDataFolder>;
  /** Opens that folder in the shell when it exists; a missing one opens nothing. */
  openDataFolder(storage: PackageStorage): Promise<PackageDataFolder>;
}

export interface PackagingDeliveryAdmission { settings: AdmittedRunSettings; controllers: ResolvedControllerMapping | null }
export interface PackagingDeliverySelection extends RoleSelection {
  input: string;
  inputs: string[];
  handPolicy: 'off' | 'native' | 'webxr';
  handSource: HandProviderKey | null;
  handPresetId: string;
  handPresetName: string;
  handRevision: string;
  handPostprocessing: MeshChoice;
  handCorrection?: CorrectionChoice;
  headsetInputs?: XrInputs;
}
export interface PackagingDeliveryInputs {
  m: Manifest;
  selection: PackagingDeliverySelection;
  plugins: string[];
  config?: RoleSelection & { plugins: Record<string, unknown> };
  packaging: Packaging;
  controllers: ResolvedControllerMapping | null;
}
export interface PackagingDeliveryPort {
  runSettings: Pick<RunSettings, 'capture' | 'recheck'>;
  registry: PackagerDiscovery;
  admittedSelection(settings: AdmittedRunSettings): PackagingDeliverySelection;
  manifestOf(project: Project): Manifest;
  appControllerMapping(manifest: Manifest): Promise<ResolvedControllerMapping | null>;
  requirePlatform(platform: string): Promise<void>;
  runtimeConfig(manifest: Manifest, selection: PackagingDeliverySelection): Promise<RoleSelection & { plugins: Record<string, unknown> }>;
}
export interface PackageBuildRequest extends RunAdmission { version?: string; confirm?: string[]; testEnvironment?: import('@app/runtime/core').EnvironmentPresetId }
export interface PreparedPackageBuild { title: string; work(context: JobContext): Promise<unknown> }

export interface PackagingBuildPort {
  delivery: PackagingDeliveryPort;
  jobs: Pick<import('../../jobs.ts').JobRunner, 'active'>;
  packages: Pick<PackageList, 'versionsOf' | 'list' | 'delete'>;
  repo: string;
  workspace: string;
  projects: string;
  servicesChanging(): boolean;
  preparingRebuild(): boolean;
  servicesRefusal(message: string): Error;
  checkHandPackageSupport(settings: AdmittedRunSettings): Promise<void>;
  packagePublication(manifest: Manifest, platform: string, content?: 'published'): Promise<import('../../package-embed.ts').PackagePublication>;
  preparationNeeded(request: { action: 'package'; native: boolean }): Promise<boolean>;
  prepareProject(project: Project): Promise<Project>;
  editableManifest(project: Project): Manifest;
  entryOf(project: Project, manifest: Manifest): string;
  hostFreshness(): Promise<{ exists: boolean; outdated: boolean; newestSource?: string | null; hostProblem?: string | null; runtimeDir: string }>;
  pluginDirs(): Promise<Record<string, string>>;
  ensureBrowserBuild(project: Project, manifest: Manifest, context: JobContext): Promise<void>;
  effectiveEntry(project: Project): Promise<string>;
  prepareForPackage(context: JobContext, native: boolean): Promise<unknown>;
  prepareDelivery(context: JobContext, options: PackagerBuildOptions): Promise<unknown>;
  deliveryDebug(settings: AdmittedRunSettings): Promise<PackagerBuildOptions['debug']>;
  voicePackageInput?(manifest: Manifest): Promise<PackagerBuildOptions['voice']>;
  readAppDataFolder(): Promise<string>;
  relayStamp(projectId: string, target: AppAiConfig['platform']): Promise<{ note: string; config: AppAiConfig | null }>;
  withStage<T>(kind: 'package', line: (text: string) => void, use: (stage: JobStage) => Promise<T>): Promise<T>;
  updateManifest(projectId: string, update: (manifest: Manifest) => Manifest): Promise<void>;
  deliveryLines(admission: PackagingDeliveryAdmission): string[];
  withPluginServices<T>(work: () => Promise<T>): Promise<T>;
  startPackageJob(projectId: string, title: string, work: (context: JobContext) => Promise<unknown>): Job;
}

export interface PackagingIconPort {
  repo: string;
  appIconFile: string;
  prepareProject(project: Project): Promise<Project>;
  manifestOf(project: Project): Manifest | null;
  editableManifest(project: Project): Manifest;
  writableRoot(project: Project): string;
  assertWritable(project: Project, output: string, initial?: boolean): void;
  entryOf(project: Project, manifest: Manifest): string;
  ensureBrowserBuild(project: Project, manifest: Manifest, context: JobContext): Promise<void>;
  hostFreshness(): Promise<{ exists: boolean; hostProblem?: string | null; runtimeDir: string }>;
  updateManifestIcon(projectId: string, icon: string): Promise<void>;
  startIconJob(projectId: string, title: string, work: (context: JobContext) => Promise<unknown>): Job;
}

export interface PackagingSourceExportPort {
  delivery: PackagingDeliveryPort;
  repo: string;
  workspace: string;
  projects: string;
  refuseIfBusy(projectId: string): void;
  withPluginServices<T>(work: () => Promise<T>): Promise<T>;
  prepareProject(project: Project): Promise<Project>;
  editableManifest(project: Project): Manifest;
  startSourceJob(projectId: string, title: string, work: (context: JobContext) => Promise<unknown>): Job;
  checkEffectiveManifest(project: Project): Promise<void>;
  checkHandPackageSupport(settings: AdmittedRunSettings): Promise<void>;
  deliveryLines(admission: PackagingDeliveryAdmission): string[];
  deliveryDebug(settings: AdmittedRunSettings): Promise<PackagerBuildOptions['debug']>;
  hostFreshness(): Promise<{ exists: boolean; outdated: boolean; newestSource?: string | null; hostProblem?: string | null; runtimeDir: string }>;
  pluginDirs(): Promise<Record<string, string>>;
  ensureBrowserBuild(project: Project, manifest: Manifest, context: JobContext): Promise<void>;
  effectiveEntry(project: Project): Promise<string>;
  entryOf(project: Project, manifest: Manifest): string;
  meshPackageInput(choice: unknown): Promise<MeshPackageInput | undefined>;
  prepareNative(context: JobContext, native: PackagerBuildOptions): Promise<unknown>;
  withStage<T>(kind: 'source', line: (text: string) => void, use: (stage: JobStage) => Promise<T>): Promise<T>;
  openInShell(folder: string): void;
}

export interface PackagingSetupPort {
  registry: PackagerDiscovery;
  deliveryManifest(project: Project): Promise<Manifest>;
  editableManifest(project: Project): Manifest;
  setupStatus(project: Project, manifest: Manifest): Promise<PackagerSetupStatus>;
  startJob(projectId: string, title: string, work: (context: JobContext) => Promise<unknown>): Job;
  checkEffectiveManifest(project: Project): Promise<void>;
}

export interface PackagingProjectPort {
  packageBuild(project: Project, body: { version?: string; confirm?: string[] } & RunAdmission): Promise<Job>;
  packageSetup(project: Project, acceptTerms: boolean, step?: string): Promise<Job>;
  packageSetupStatus(project: Project): Promise<PackagerSetupStatus>;
  sourceExport(project: Project, body: RunAdmission): Promise<Job>;
  renderIcon(project: Project): Job;
}
