import type { EventBus } from './events.ts';

export interface JobPort { id: number; kind: string; state: string; projectId: string | null; }
export interface JobsPort { active(): JobPort[]; }
export type ActivitySource = 'hands' | 'panel';
export type ActivityLevel = 'info' | 'warn' | 'err';
export interface ActivityEntry { id: number; time: number; source: ActivitySource; level: ActivityLevel; text: string; }
export interface ActivityPort {
  readonly log: {
    append(line: { source: ActivitySource; level?: ActivityLevel; text: string }): ActivityEntry | null;
    list(): ActivityEntry[];
    clear(): void;
  };
}
export interface EventsPort { readonly events: EventBus; }
export interface ProjectsPort { readonly root: string; }
export interface RunnerPort { readonly runner: { readonly busy: boolean; readonly projectId: string | null }; }
export interface RegistryPort {
  packagers(): unknown;
  publishers(): unknown;
  nativeProviders(): unknown;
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
