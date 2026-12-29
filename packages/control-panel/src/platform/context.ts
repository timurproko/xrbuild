import type { ActivityLog } from '../activity-log.ts';
import type { JobRunner } from '../jobs.ts';
import type { EventBus } from './events.ts';
import type { HostRunner } from '../host-runner.ts';
import type { PackagerDiscovery } from '../packagers.ts';
import type { PublisherDiscovery } from '../publishers.ts';
import type { listProviders } from '../host-build.ts';

export interface JobsPort { active(): ReturnType<JobRunner['active']>; }
export interface ActivityPort { readonly log: ActivityLog; }
export interface EventsPort { readonly events: EventBus; }
export interface ProjectsPort { readonly root: string; }
export interface RunnerPort { readonly runner: HostRunner; }
export interface RegistryPort {
  packagers(): PackagerDiscovery;
  publishers(): PublisherDiscovery;
  nativeProviders(): typeof listProviders;
  pluginServices(): ReadonlyMap<string, unknown>;
}
export interface PathsPort { readonly repository: string; readonly workspace: string; readonly projects: string; }
export interface LogPort { write(line: string): void; }

export interface PanelContext {
  jobs: JobsPort;
  activity: ActivityPort;
  events: EventsPort;
  projects: ProjectsPort;
  runner: RunnerPort;
  registry: RegistryPort;
  paths: PathsPort;
  log: LogPort;
}
