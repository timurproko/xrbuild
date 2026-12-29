import type { Job } from '../../jobs.ts';
import type { Project } from '../../projects.ts';
import type { PackageList } from '../../packages.ts';
import type { PackagerSetupStatus } from '../../packagers.ts';
import type { AdmittedRunSettings, RunSettingsReceipt } from '../../run-operation-snapshot.ts';

export interface RunAdmission { receipt?: RunSettingsReceipt; settings?: AdmittedRunSettings }

export interface PackagingRoutePort {
  packages: Pick<PackageList, 'list' | 'delete'>;
  openFolder(channel: string): Promise<string>;
}

export interface PackagingProjectPort {
  packageBuild(project: Project, body: { version?: string; confirm?: string[] } & RunAdmission): Promise<Job>;
  packageSetup(project: Project, acceptTerms: boolean, step?: string): Promise<Job>;
  packageSetupStatus(project: Project): Promise<PackagerSetupStatus>;
  sourceExport(project: Project, body: RunAdmission): Promise<Job>;
  renderIcon(project: Project): Job;
}

