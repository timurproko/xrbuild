import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../../http.ts';
import { log } from '../../env.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { prepareEmbeddedProject, projectWritableRoot } from '../../embedded-project-state.ts';
import { defaultEntry, MANIFEST, saveManifest, validateManifest, type Manifest, type Project } from '../../projects.ts';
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

export function openInShell(target: string): void {
  log(`[panel] open ${target}`);
  spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', OPEN_FOLDER, '-Path', target, '-FocusOnly'],
    { detached: true, stdio: 'ignore', windowsHide: true }).unref();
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
