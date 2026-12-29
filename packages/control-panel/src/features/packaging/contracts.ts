import type { Job, JobContext } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PackageList } from '../../packages.ts';
import type { IdentityField, PackagerDiscovery, PackagerSetupStatus } from '../../packagers.ts';
import type { FieldError } from '../../projects.ts';
import type { AdmittedRunSettings, RunSettingsReceipt } from '../../run-operation-snapshot.ts';
import type { ResolvedControllerMapping } from '../../controller-mappings-state.ts';

export interface RunAdmission { receipt?: RunSettingsReceipt; settings?: AdmittedRunSettings }

export interface Packaging {
  available: boolean;
  platform: string;
  channel: string;
  packager: string | null;
  setupSupported?: boolean;
  fields: IdentityField[];
  fullscreen?: boolean;
  publishedOnly?: boolean;
  errors: FieldError[];
  reason: string | null;
}

export interface PackagingRoutePort {
  packages: Pick<PackageList, 'list' | 'delete'>;
  openFolder(channel: string): Promise<string>;
}

export interface PackagingDeliveryAdmission { settings: AdmittedRunSettings; controllers: ResolvedControllerMapping | null }
export interface PackageBuildRequest extends RunAdmission { version?: string; confirm?: string[] }
export interface PreparedPackageBuild { title: string; work(context: JobContext): Promise<unknown> }

export interface PackagingBuildPort {
  jobs: Pick<import('../../jobs.ts').JobRunner, 'active'>;
  servicesChanging(): boolean;
  preparingRebuild(): boolean;
  servicesRefusal(message: string): Error;
  admitDelivery(project: Project, body: PackageBuildRequest): Promise<PackagingDeliveryAdmission>;
  manifestFor(project: Project, settings: AdmittedRunSettings): Manifest;
  checkHandPackageSupport(settings: AdmittedRunSettings): Promise<void>;
  packagePublication(manifest: Manifest, platform: string): Promise<void>;
  packagingOf(manifest: Manifest): Packaging;
  preparationNeeded(request: { action: 'package'; native: boolean }): Promise<boolean>;
  prepareProject(project: Project): Promise<Project>;
  preparePackageBuild(project: Project, body: PackageBuildRequest, admission: PackagingDeliveryAdmission): Promise<PreparedPackageBuild>;
  prepareForPackage(context: JobContext, native: boolean): Promise<void>;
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

