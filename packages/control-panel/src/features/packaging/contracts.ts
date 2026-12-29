import type { Job, JobContext } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PackageList } from '../../packages.ts';
import type { IdentityField, PackagerDiscovery, PackagerSetupStatus } from '../../packagers.ts';
import type { FieldError } from '../../projects.ts';
import type { AdmittedRunSettings, RunSettingsReceipt } from '../../run-operation-snapshot.ts';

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

