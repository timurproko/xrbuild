import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../../http.ts';
import type { Job, JobContext, JobKind } from '../../jobs.ts';
import { log } from '../../env.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { prepareEmbeddedProject, projectWritableRoot, withEmbeddedProjectLock } from '../../embedded-project-state.ts';
import { ARCHIVE, defaultEntry, isArchivedId, liveId, MANIFEST, MoveRefused, PROJECTS, saveManifest, UNSORTED, validateManifest, type Manifest, type Project } from '../../projects.ts';
import { archiveProject, readLayout, removeEmptyProjectSection, unarchiveProject } from '../../layout.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';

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
  await saveManifest(project.dir, next, project.manifestMtimeMs);
}
