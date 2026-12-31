import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Job } from '../../jobs.ts';
import type { IdentityFieldsOf, TakenIdsOf } from '../../embedded-projects.ts';
import type { PackagerDiscovery } from '../../packagers.ts';
import type { Manifest, Project } from '../../projects.ts';

export interface ProjectManifestWriteBody {
  manifest?: Manifest;
  mtimeMs?: number;
  revision?: string;
  confirm?: string[];
}

export interface ProjectRouteResult { status: number; body: unknown }
export interface ProjectRouteTrace { projectLookup: number; projectResolved: number }

export interface ProjectRoutePort {
  /** A project's browser preview or Run, owned by the run feature: the launch core runs after the id and action are normalized here. */
  launchRun(project: Project, method: string, rest: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean>;
  list(discoveryPending: boolean): Promise<unknown>;
  detail(project: Project): Promise<unknown>;
  resolve(id: string, method: string, rest: string[], scoped?: boolean): Promise<Project>;
  refuseIfBusy(projectId: string): void;
  assertProjectIdle(project: Project): void;
  prepareProject(project: Project): Promise<Project>;
  openInShell(target: string): void;
  getPackagers(): PackagerDiscovery;
  projectCatalog(): Promise<Project[]>;
  copyProject(project: Project, folder: string, name?: string): Promise<string>;
  duplicateProject(project: Project, folder: string, name: string, taken: string[], fieldsOf: IdentityFieldsOf, takenIds: TakenIdsOf, req: IncomingMessage): Promise<string>;
  saveManifest(project: Project, body: ProjectManifestWriteBody): Promise<ProjectRouteResult>;
  readIcon(project: Project): Promise<Buffer>;
  saveIcon(project: Project, readPng: () => Promise<Buffer>): Promise<ProjectRouteResult>;
  deleteIcon(project: Project): Promise<ProjectRouteResult>;
  projectsChanged(): void;
  log(line: string): void;
  deleteProject(project: Project): Promise<void>;
  moveProject(project: Project, toArchive: boolean): Promise<void>;
  migrateRuntime(project: Project): Job;
  handTimeline(projectId: string, runId: string): unknown | null;
  reviewCache(project: Project): Promise<unknown>;
  cleanupCache(project: Project, body: { revision?: unknown; generations?: unknown; confirm?: unknown }): Job;
  route(method: string, project: Project, rest: string[], req: IncomingMessage, res: ServerResponse, trace?: ProjectRouteTrace): Promise<boolean>;
}
