import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Job } from '../../jobs.ts';
import type { IdentityFieldsOf, TakenIdsOf } from '../../embedded-projects.ts';
import type { PackagerDiscovery } from '../../packagers.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PublisherStatus } from '../../publishers.ts';
import type { Packaging } from '../packaging/contracts.ts';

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
  readIcon(project: Project): Promise<{ png: Buffer; version: string }>;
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

/** What describing a project for the UI reads from the panel: its roots, packages, publication, packaging and plugin service state. */
export interface ProjectDescriptionHost {
  readonly repo: string;
  readonly workspace: string;
  readonly packages: { list(): Promise<Array<{ id: string | null; builtMs: number }>> };
  readonly runner: { readonly projectId: string | null };
  publicationOf(manifest: Manifest | null, cachedOnly?: boolean): Promise<unknown>;
  publicationDestinationsOf(manifest: Manifest | null, cachedOnly?: boolean): Promise<unknown>;
  workingCopyRefreshProblem(project: Project): string | null;
  pluginServiceStatus(): { pending: boolean; waiting: boolean };
  pluginServicesAbsent(): boolean;
  packagingOf(manifest: Manifest | null, metadataOnly?: boolean): Packaging;
  packagingChoicesOf(manifest: Manifest | null, metadataOnly?: boolean): Record<string, Packaging>;
}

/** What the project routes take from the panel, beyond describing a project. */
export interface ProjectsPanelHost extends ProjectDescriptionHost {
  readonly publicationStatusRevision: string;
  readonly packagers: PackagerDiscovery;
  readonly runner: { readonly projectId: string | null; handTimelines: { download(projectId: string, runId: string): unknown | null } };
  refuseProjectIfBusy(projectId: string): void;
  assertProjectIdle(project: Project): void;
  prepareProject(project: Project): Promise<Project>;
  openInShell(target: string): void;
  withoutObsoleteContentChoices(manifest: Manifest): Manifest;
  publicationErrors(manifest: Manifest): unknown[];
  publicationOf(manifest: Manifest | null, cachedOnly?: boolean): Promise<{ status: PublisherStatus | null }>;
  withAppSettingsWrite<T>(project: Project, write: () => Promise<T>): Promise<T>;
  deleteProject(project: Project): Promise<void>;
  moveProject(project: Project, toArchive: boolean): Promise<void>;
  migrateRuntime(project: Project): Job;
  cleanupWorkingCache(project: Project | undefined, body: { revision?: unknown; generations?: unknown; confirm?: unknown }): Job;
}
