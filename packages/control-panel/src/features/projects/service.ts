import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../../http.ts';
import { JobFailure, type Job, type JobContext, type JobKind } from '../../jobs.ts';
import { log } from '../../env.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { prepareEmbeddedProject, projectWritableRoot, withEmbeddedProjectLock, embeddedManifestRevision, embeddedSourcesChanged, workingCopyPreparedWithOneFingerprint, refreshEmbeddedProject } from '../../embedded-project-state.ts';
import { projectFile } from '../../embedded-projects.ts';
import { defaultProjectIcon } from '../../project-icons.ts';
import { refreshManifest } from '../../embedded-source-refresh.ts';
import { readProjectRunSettings, type ProjectRunSettings } from '../../project-run-settings.ts';
import { ARCHIVE, defaultEntry, isArchivedId, isInside, liveId, MANIFEST, ManifestConflictError, MoveRefused, PROJECTS, projectManifest, readProject, saveManifest as writeManifest, UNSORTED, validateManifest, type Manifest, type Project } from '../../projects.ts';
import type { ProjectManifestWriteBody, ProjectRouteResult } from './contracts.ts';
import type { PublisherStatus } from '../../publishers.ts';
import { archiveProject, readLayout, removeEmptyProjectSection, unarchiveProject } from '../../layout.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';
import { UPGRADE_NOTE } from '../../embedded-inputs.ts';

export async function prepareProject(core: string, workspace: string, projects: string, project: Project, prepared: (project: Project) => void): Promise<Project> {
  const result = await prepareEmbeddedProject(core, workspace, projects, project);
  if (project.origin === 'bundled') prepared(project);
  return result;
}

export async function reloadPreparedProject(
  core: string,
  workspace: string,
  projects: string,
  project: Project,
  prepare: (project: Project) => Promise<Project>,
): Promise<Project> {
  const current = (await discoverProjectCatalog(core, workspace, projects)).projects.find(record => record.project.id === project.id)?.project;
  if (!current || current.key !== project.key) throw new HttpError(409, 'Project organization changed; try again');
  return prepare(current);
}

const OPEN_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'open-folder.ps1');
const RECYCLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'recycle.ps1');

export function openInShell(target: string): void {
  log(`[panel] open ${target}`);
  // Explorer opens the window reliably when started directly; the helper then only waits for it and brings it to the front.
  spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', OPEN_FOLDER, '-Path', target, '-FocusOnly'],
    { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

export function assertProjectIdle(
  projectId: string,
  preparingNativeRun: boolean,
  preparingPreview: boolean,
  settingsWrites: Pick<ReadonlyMap<string, unknown>, 'has'>,
  refuseIfBusy: (projectId: string) => void,
): void {
  if (preparingNativeRun || preparingPreview || settingsWrites.has(projectId)) throw new HttpError(409, 'Wait for project launch/settings preparation');
  refuseIfBusy(projectId);
}

export interface ProjectMigrationPort {
  repo: string;
  projects: string;
  editableManifest(project: Project): Manifest;
  refuseIfBusy(projectId: string): void;
  startJob(kind: JobKind, projectId: string, title: string, work: (context: JobContext) => Promise<unknown>): Job;
}

export interface ProjectWorkingCopyRefreshPort {
  core: string;
  workspace: string;
  projects: string;
  runnerState(): { busy: boolean; projectId: string | null };
  preparingNativeRun(): boolean;
  preparingPreview(): boolean;
  restartPending(): boolean;
  activeJobs(): Job[];
  startJob(kind: JobKind, projectId: string | null, title: string, work: (context: JobContext) => Promise<unknown>): Job;
  projectsChanged(): void;
  log(line: string): void;
}

export class ProjectWorkingCopyRefresh {
  private readonly problems = new Map<string, string>();
  private deferred = false;
  private readonly port: ProjectWorkingCopyRefreshPort;

  constructor(port: ProjectWorkingCopyRefreshPort) { this.port = port; }

  clear(project: Project): void { this.problems.delete(project.key ?? project.id); }

  problem(project: Project): string | null {
    return project.origin === 'bundled' ? this.problems.get(project.key ?? project.id) ?? null : null;
  }

  /** A never-materialized embedded project has no independent copy to refresh. */
  async refresh(reason: string): Promise<Job | null> {
    this.deferred = false;
    try { if (!await this.workingCopiesNeedRefresh()) return null; }
    catch (error) { this.port.log(`[panel] embedded project check failed; the update job reports it: ${(error as Error).message}`); }
    try { return this.port.startJob('project-refresh', null, `Update embedded projects (${reason})`, context => this.refreshWorkingCopies(context)); }
    catch (error) {
      this.deferred = true;
      this.port.log(`[panel] embedded project update deferred: ${(error as Error).message}`);
      return null;
    }
  }

  retryDeferred(): void {
    if (!this.deferred || this.port.runnerState().busy || this.port.preparingNativeRun() || this.port.preparingPreview() || this.port.restartPending() || this.port.activeJobs().length) return;
    void this.refresh('after the busy project became idle');
  }

  private async workingCopiesNeedRefresh(): Promise<boolean> {
    const catalog = await discoverProjectCatalog(this.port.core, this.port.workspace, this.port.projects);
    let needed = false;
    for (const { project } of catalog.projects) {
      if (project.origin !== 'bundled') continue;
      if (project.stateProblem) { needed = true; continue; }
      if (!project.workingRoot) continue;
      if (await embeddedSourcesChanged(this.port.core, this.port.workspace, this.port.projects, project)) needed = true;
      else this.clear(project);
    }
    return needed;
  }

  private async refreshWorkingCopies(context: JobContext): Promise<{ updated: string[]; deferred: string[]; refused: string[] }> {
    const result = { updated: [] as string[], deferred: [] as string[], refused: [] as string[] };
    const catalog = await discoverProjectCatalog(this.port.core, this.port.workspace, this.port.projects);
    for (const { project } of catalog.projects) {
      if (project.origin !== 'bundled') continue;
      const key = project.key ?? project.id, name = project.manifest?.name ?? project.id;
      if (project.stateProblem) {
        // The existing state problem is already shown with the project; refresh never resets it.
        this.clear(project); result.refused.push(name);
        context.line(`${name}: not updated: ${project.stateProblem}`); continue;
      }
      if (!project.workingRoot) { this.clear(project); continue; } // Never materialize a working copy during refresh.
      try {
        if (!await embeddedSourcesChanged(this.port.core, this.port.workspace, this.port.projects, project)) { this.clear(project); continue; }
        const runner = this.port.runnerState(), activeJobs = this.port.activeJobs();
        const busy = runner.projectId === project.id && runner.busy || activeJobs.some(job => job.projectId === project.id);
        if (busy) throw new HttpError(409, 'Embedded project is busy');
        if (await workingCopyPreparedWithOneFingerprint(this.port.core, this.port.workspace, this.port.projects, project).catch(() => false)) context.line(`${name}: the working copy was ${UPGRADE_NOTE}`);
        context.line(`${name}: updating to the installed sources…`);
        await refreshEmbeddedProject(this.port.core, this.port.workspace, this.port.projects, project);
        this.clear(project); result.updated.push(name);
        context.line(`${name}: updated.`);
      } catch (error) {
        const message = (error as Error).message;
        if (/busy|operation lock/i.test(message) && (this.port.runnerState().busy || this.port.activeJobs().some(job => job.kind !== 'project-refresh'))) {
          this.problems.set(key, 'Installed sources changed while this project was in use; it updates when it is idle, or on its next Run or Build.');
          this.deferred = true; result.deferred.push(name);
          context.line(`${name}: in use; the update follows when it is idle.`);
        } else {
          this.problems.set(key, `Installed sources changed but this working copy was not updated: ${message}. Your files are unchanged (${project.workingRoot}); resolve this, then Run or Build to retry.`);
          result.refused.push(name);
          context.line(`${name}: not updated: ${message}`);
        }
      }
    }
    this.port.projectsChanged();
    if (!result.updated.length && !result.deferred.length && !result.refused.length) context.line('Embedded projects already match the installed sources.');
    if (result.refused.length) throw new JobFailure(`Not updated: ${result.refused.join(', ')}; see each project for how to recover`, result);
    return result;
  }
}

export function migrateRuntime(project: Project, port: ProjectMigrationPort): Job {
  port.editableManifest(project);
  port.refuseIfBusy(project.id);
  if (project.origin === 'bundled' || project.workingRoot) throw new HttpError(409, 'Copy this embedded app before migrating it');
  return port.startJob('web-build', project.id, `Migrate runtime: ${project.manifest!.name}`, async context => {
    const { migrateApp } = await import('../../app-migration.ts');
    await migrateApp(port.repo, port.projects, project, context);
  });
}

export async function moveProject(core: string, workspace: string, projects: string, project: Project, toArchive: boolean): Promise<void> {
  if (project.origin !== 'bundled') assertEditableProject(core, projects, project);
  assertWritablePath(core, projects, path.join(projects, 'xrb-panel.json'));
  const from = (await readLayout(projects, [])).archivedFrom?.[liveId(project.id)];
  for (const section of [ARCHIVE, UNSORTED, ...(from ? [from] : [])])
    assertWritablePath(core, projects, path.join(projects, PROJECTS, section, path.basename(project.dir)));
  try {
    await withEmbeddedProjectLock(core, projects, project, async () => {
      const live = (await discoverProjectCatalog(core, workspace, projects)).projects.map(record => record.project).filter(item => !isArchivedId(item.id));
      const target = toArchive ? await archiveProject(projects, project, live) : await unarchiveProject(projects, project);
      log(`[projects] ${project.id} ${toArchive ? 'archived' : 'unarchived'}: ${path.relative(projects, target)}`);
    });
  } catch (error) {
    if (error instanceof MoveRefused) throw new HttpError(409, error.message);
    throw error;
  }
}

export async function deleteProject(project: Project, port: { core: string; workspace: string; projects: string; refuseIfBusy(id: string): void }): Promise<void> {
  if (project.origin === 'bundled' || project.id.startsWith('bundled:')) throw new HttpError(409, 'Embedded projects cannot be deleted; archive instead');
  assertEditableProject(port.core, port.projects, project);
  assertWritablePath(port.core, port.projects, path.join(port.projects, 'xrb-panel.json'));
  port.refuseIfBusy(project.id);
  const rel = path.relative(await fs.realpath(port.projects), await fs.realpath(project.dir));
  const segments = rel.split(path.sep);
  if (segments.length !== 3 || segments[0] !== PROJECTS || !segments[1] || !segments[2]) throw new HttpError(400, `not a project folder: ${rel}`);
  await fs.rm(path.join(project.dir, 'node_modules'), { recursive: true, force: true });
  await new Promise<void>((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', RECYCLE, '-Path', project.dir],
      { windowsHide: true }, (error, _out, stderr) => error ? reject(new HttpError(500, `could not move ${rel} to the Recycle Bin: ${stderr.trim() || error.message}`)) : resolve());
  });
  const remaining = (await discoverProjectCatalog(port.core, port.workspace, port.projects)).projects.map(record => record.project);
  await removeEmptyProjectSection(port.projects, project.section, remaining);
  log(`[projects] ${rel} moved to the Recycle Bin`);
}

export function manifestOf(project: Project): Manifest {
  if (!project.manifest) throw new HttpError(409, `${project.id}: the manifest has errors`, project.errors);
  return project.manifest;
}

export function writableRoot(projects: string, project: Project): string {
  return projectWritableRoot(projects, project);
}

export function entryOf(project: Project, manifest: Manifest): string {
  return path.resolve(project.dir, manifest.entry ?? defaultEntry(manifest.kind));
}

export function editableManifest(core: string, projects: string, project: Project): Manifest {
  assertEditableProject(core, projects, project);
  const manifest = manifestOf(project);
  for (const file of [MANIFEST, manifest.icon, manifest.entry ?? defaultEntry(manifest.kind)].filter((value): value is string => !!value))
    assertWritablePath(core, writableRoot(projects, project), path.resolve(project.dir, file));
  return manifest;
}

export async function updateManifest(
  core: string,
  workspace: string,
  projects: string,
  projectId: string,
  change: (current: Manifest) => Manifest,
): Promise<void> {
  const project = (await discoverProjectCatalog(core, workspace, projects)).projects.find(record => record.project.id === projectId)?.project;
  if (!project?.manifest) return;
  const next = change(project.manifest);
  if (validateManifest(next, project.dir).length) return;
  editableManifest(core, projects, project);
  await writeManifest(project.dir, next, project.manifestMtimeMs);
}

export interface ProjectManifestWritePort {
  core: string;
  projects: string;
  withoutObsoleteContentChoices(manifest: Manifest): Manifest;
  assertProjectIdle(project: Project): void;
  componentErrors(manifest: Manifest, previous?: Manifest): Promise<unknown[]>;
  publicationErrors(manifest: Manifest): unknown[];
  publicationOf(manifest: Manifest | null): Promise<{ status: PublisherStatus | null }>;
  readRunSettings(project: Project): Promise<ProjectRunSettings>;
  prepareProject(project: Project): Promise<Project>;
  withAppSettingsWrite<T>(project: Project, write: () => Promise<T>): Promise<T>;
  detail(project: Project): Promise<unknown>;
  resolve(id: string): Promise<Project>;
  log(line: string): void;
}

export interface ProjectIconPort {
  core: string;
  projects: string;
  detail(project: Project): Promise<unknown>;
  resolve(id: string): Promise<Project>;
  projectUpdated(project: unknown): void;
  log(line: string): void;
}

async function checkProjectWriteRevision(
  core: string,
  projects: string,
  project: Project,
  writeRevision: number,
  writeManifestRevision: string,
): Promise<void> {
  if (project.origin === 'bundled') assertEditableProject(core, projects, project);
  const current = project.origin === 'bundled' ? await readProject(project.dir, project.id, project.section) : null;
  if (project.origin === 'bundled' && (!current || embeddedManifestRevision({ ...project, ...current }) !== writeManifestRevision))
    throw new HttpError(409, 'Project settings changed; reload before saving', { stale: 'manifest' });
  if ((await fs.stat(path.join(project.dir, projectManifest(project)))).mtimeMs !== writeRevision)
    throw new ManifestConflictError('Project settings changed; reload before saving');
}

export async function saveProjectManifest(
  project: Project,
  body: ProjectManifestWriteBody,
  port: ProjectManifestWritePort,
): Promise<ProjectRouteResult> {
  if (!body.manifest) throw new HttpError(400, 'manifest missing');
  let manifest = port.withoutObsoleteContentChoices(body.manifest);
  body.manifest = manifest;
  const appSettingsChanged = JSON.stringify(project.manifest?.appSettings) !== JSON.stringify(manifest.appSettings)
    || JSON.stringify(project.manifest?.appSettingValues) !== JSON.stringify(manifest.appSettingValues);
  if (appSettingsChanged) port.assertProjectIdle(project);
  const componentErrors = await port.componentErrors(manifest, project.manifest ?? undefined);
  if (componentErrors.length) return { status: 400, body: { error: 'invalid component settings', fields: componentErrors } };
  const publicationErrors = port.publicationErrors(manifest);
  if (publicationErrors.length) return { status: 400, body: { error: 'invalid publication settings', fields: publicationErrors } };

  const editTime = project.manifestMtimeMs;
  let writeRevision = project.manifestMtimeMs;
  let writeManifestRevision = embeddedManifestRevision(project);
  let writable = projectWritableRoot(port.projects, project);
  if (project.origin === 'bundled') {
    const legacy = project.readOnly && project.manifest ? await port.readRunSettings(project) : null;
    if (typeof body.revision !== 'string') throw new HttpError(400, 'The current project manifest revision is required');
    if (body.revision !== embeddedManifestRevision(project, legacy?.revision))
      throw new HttpError(409, 'Project settings changed; reload before saving', { stale: 'manifest' });
    const wasRaw = project.readOnly, previousManifest = project.manifest;
    port.assertProjectIdle(project);
    project = await port.prepareProject(project);
    if (previousManifest && project.manifest) {
      manifest = refreshManifest(previousManifest, manifest, project.manifest, project.dir)!;
      body.manifest = manifest;
    }
    if (wasRaw && legacy && project.importedRunRevision !== legacy.revision)
      throw new HttpError(409, 'Personal settings changed during preparation; reload before saving');
    writeRevision = project.manifestMtimeMs;
    writeManifestRevision = embeddedManifestRevision(project);
    writable = projectWritableRoot(port.projects, project);
  }

  const before = project.manifest?.publication, after = manifest.publication;
  const selectsAnotherPublisher = !!before && !!after && before.publisher !== after.publisher;
  const changesSelectedRoute = !!before && (!after || (!selectsAnotherPublisher && before.slug !== after.slug));
  if (changesSelectedRoute && !body.confirm?.includes('publication-route')) {
    const state = await port.publicationOf(project.manifest ?? null);
    if (state.status?.state !== 'unpublished')
      throw new HttpError(409, 'Changing an active publication route may strand installed packages.', { needsConfirm: 'publication-route', previousUrl: state.status?.selectedUrl });
  }

  try {
    assertEditableProject(port.core, port.projects, project);
    assertWritablePath(port.core, writable, path.join(project.dir, projectManifest(project)));
    if (body.mtimeMs !== undefined && body.mtimeMs !== editTime) throw new ManifestConflictError('Project settings changed; reload before saving');
    const write = () => withEmbeddedProjectLock(port.core, port.projects, project, async () => {
      await checkProjectWriteRevision(port.core, port.projects, project, writeRevision, writeManifestRevision);
      return writeManifest(project.dir, manifest, writeRevision);
    });
    const result = await (appSettingsChanged ? port.withAppSettingsWrite(project, write) : write());
    if (result.errors.length) return { status: 400, body: { error: 'invalid settings', fields: result.errors } };
  } catch (error) {
    if (error instanceof ManifestConflictError) throw new HttpError(409, error.message, { stale: 'manifest' });
    throw error;
  }
  port.log(`[projects] saved ${project.id}/${MANIFEST}`);
  return { status: 200, body: await port.detail(await port.resolve(project.id)) };
}

/** An app's icon and the version its address names (appIconSrc in ui/features/apps/app-icon.ts): its own file's time, or the
 *  default sphere's drawing, colour and shape. */
export async function readProjectIcon(project: Project): Promise<{ png: Buffer; version: string }> {
  const m = project.manifest;
  const file = m?.icon
    ? await projectFile(project, m.icon).catch((error: HttpError) => { if (error.status === 404) return null; throw error; })
    : null;
  if (file) {
    const [png, stat] = await Promise.all([fs.readFile(file), fs.stat(file)]);
    return { png, version: String(stat.mtimeMs) };
  }
  const { png, drawing } = defaultProjectIcon(m?.iconColor, m?.iconShape);
  return { png, version: `${drawing}-${m?.iconColor ?? 'blue'}-${m?.iconShape ?? 'sphere'}` };
}

const isPng = (png: Buffer) => png.length > 8 && png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(4) === 0x0d0a1a0a;

export async function saveProjectIcon(
  project: Project,
  readPng: () => Promise<Buffer>,
  port: ProjectIconPort,
): Promise<ProjectRouteResult> {
  const manifest = manifestOf(project);
  const png = await readPng();
  if (!isPng(png)) throw new HttpError(400, 'the icon must be a PNG');
  const relative = manifest.icon ?? 'icon.png';
  const file = path.resolve(project.dir, relative);
  if (!isInside(project.dir, relative)) throw new HttpError(400, 'icon path outside the project');
  const writable = projectWritableRoot(port.projects, project);
  assertWritablePath(port.core, writable, file);
  assertWritablePath(port.core, writable, path.join(project.dir, projectManifest(project)));
  const writeRevision = project.manifestMtimeMs;
  const writeManifestRevision = embeddedManifestRevision(project);
  await withEmbeddedProjectLock(port.core, port.projects, project, async () => {
    await checkProjectWriteRevision(port.core, port.projects, project, writeRevision, writeManifestRevision);
    await fs.writeFile(file, png);
    if (!manifest.icon) await writeManifest(project.dir, { ...manifest, icon: relative }, writeRevision);
  });
  port.log(`[projects] icon of ${project.id} written (${png.length} bytes)`);
  const detail = await port.detail(await port.resolve(project.id));
  port.projectUpdated(detail);
  return { status: 200, body: detail };
}

export async function deleteProjectIcon(project: Project, port: ProjectIconPort): Promise<ProjectRouteResult> {
  const manifest = manifestOf(project);
  if (manifest.icon) {
    const file = path.resolve(project.dir, manifest.icon);
    const writable = projectWritableRoot(port.projects, project);
    assertWritablePath(port.core, writable, file);
    assertWritablePath(port.core, writable, path.join(project.dir, projectManifest(project)));
    const next = { ...manifest };
    delete next.icon;
    const writeRevision = project.manifestMtimeMs;
    const writeManifestRevision = embeddedManifestRevision(project);
    await withEmbeddedProjectLock(port.core, port.projects, project, async () => {
      await checkProjectWriteRevision(port.core, port.projects, project, writeRevision, writeManifestRevision);
      await writeManifest(project.dir, next, writeRevision);
      await fs.unlink(file).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    });
    port.log(`[projects] custom icon of ${project.id} removed`);
  }
  const detail = await port.detail(await port.resolve(project.id));
  port.projectUpdated(detail);
  return { status: 200, body: detail };
}
