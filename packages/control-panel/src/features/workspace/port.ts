import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, readJson } from '../../http.ts';
import { log } from '../../env.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';
import { withEmbeddedProjectLock } from '../../embedded-project-state.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { applyLayout, readPlatformSlots, savePlatformSlots, validateLayout, type Layout } from '../../layout.ts';
import { defaultManifest, discoverProjects, isArchivedId, MANIFEST, MoveRefused, PROJECTS, saveManifest, UNSORTED, unregisteredApps, type Project } from '../../projects.ts';
import { canonicalPath, createProject, createProjectWorkspace, createWorkspace, isWorkspace, ProjectRefused, writeEditorConfig } from '../../workspace.ts';
import type { EventBus } from '../../platform/events.ts';
import type { WorkspaceRoutePorts } from './routes.ts';

/** What the workspace routes take from the panel. */
export interface WorkspacePanelHost {
  readonly runner: { readonly busy: boolean };
  readonly jobs: { active(): unknown[] };
  readonly runSettings: { monitors(): Promise<unknown>; editLibrary(body: unknown): Promise<unknown> };
  openInShell(target: string): void;
  loadPackagers(): Promise<void>;
  loadPublishers(): Promise<void>;
}

export interface WorkspacePortOptions {
  core: string;
  workspace: string;
  projects: string;
  kind: string;
  /** Whether the panel sends a page for another workspace to the panel serving it. */
  autoRoute: boolean;
  panel: WorkspacePanelHost;
  events: EventBus;
  findProject(id: string): Promise<Project>;
  describe(project: Project): Promise<unknown>;
}

export function createWorkspacePort({ core, workspace, projects, kind, autoRoute, panel, events, findProject, describe }: WorkspacePortOptions): WorkspaceRoutePorts {
  return {
    info: async () => ({ path: projects, integrationPath: workspace, exists: await isWorkspace(projects), kind, autoRoute }),
    monitors: async () => ({ monitors: await panel.runSettings.monitors() }),
    openFolder: async () => {
      assertWritablePath(core, projects);
      await fs.mkdir(projects, { recursive: true });
      panel.openInShell(projects);
      return { opened: projects };
    },
    create: async () => {
      const added = canonicalPath(projects) === canonicalPath(workspace) ? await createWorkspace(core, projects) : await createProjectWorkspace(core, projects);
      await writeEditorConfig(core, projects);
      log(`[projects] ${projects}: added ${added.length} files`);
      await Promise.all([panel.loadPackagers(), panel.loadPublishers()]);
      events.emit('projects-changed', {});
      return { path: projects, added };
    },
    createProject: async ({ req }) => {
      const { folder, name } = await readJson<{ folder?: string; name?: string }>(req);
      if (!folder) throw new HttpError(400, 'folder missing');
      try {
        await createProject(core, projects, folder, name?.trim() || folder, canonicalPath(projects) === canonicalPath(workspace) ? 'combined' : 'projects');
        await writeEditorConfig(core, projects);
      } catch (error) {
        if (error instanceof ProjectRefused) throw new HttpError(409, error.message);
        throw error;
      }
      log(`[projects] created ${folder} from the template (projects/${UNSORTED}/${folder})`);
      events.emit('projects-changed', {});
      return describe(await findProject(folder));
    },
    createManifest: async ({ req }) => {
      const { id } = await readJson<{ id?: string }>(req);
      if (!id || !(await unregisteredApps(projects)).includes(id)) throw new HttpError(400, `${id} is not an app folder without a manifest`);
      const dir = path.join(projects, PROJECTS, id);
      assertWritablePath(core, projects, path.join(dir, MANIFEST));
      // The new app runs like the workspace's first app (same providers and platform).
      const like = (await discoverProjects(projects)).find(project => project.manifest?.kind === 'app')?.manifest ?? null;
      const saved = await saveManifest(dir, await defaultManifest(dir, like));
      if (saved.errors.length) throw new HttpError(400, 'default manifest is invalid', saved.errors);
      log(`[projects] created ${id}/${MANIFEST}`);
      return describe(await findProject(path.basename(dir)));
    },
    platformSlots: () => readPlatformSlots(projects),
    updatePlatformSlots: async ({ req }) => {
      const body = await readJson<{ revision?: unknown; surface?: unknown; order?: unknown }>(req);
      assertWritablePath(core, projects, path.join(projects, 'xrb-panel.json'));
      const saved = await savePlatformSlots(projects, body.revision, body.surface, body.order);
      // Presentation-only changes do not trigger project rediscovery/detail replacement in connected panels.
      events.emit('platform-slots-changed', saved);
      return saved;
    },
    updateLayout: async ({ req }) => {
      const layout = await readJson<Layout>(req);
      const problem = validateLayout(layout);
      if (problem) throw new HttpError(400, problem);
      assertWritablePath(core, projects, path.join(projects, 'xrb-panel.json'));
      assertWritablePath(core, projects, path.join(projects, PROJECTS, UNSORTED));
      if (typeof layout.revision !== 'string' || !/^[a-f0-9]{64}$/.test(layout.revision)) throw new HttpError(400, 'The current project layout revision is required');
      for (const section of layout.sections) {
        assertWritablePath(core, projects, path.join(projects, PROJECTS, section.name.trim().toLowerCase()));
        if (section.from) assertWritablePath(core, projects, path.join(projects, PROJECTS, section.from));
      }
      const editable = (await discoverProjectCatalog(core, workspace, projects)).projects.map(record => record.project).filter(project => !isArchivedId(project.id));
      const known = new Set(editable.map(project => project.id));
      if (layout.sections.some(section => section.items.some(id => !known.has(id)))) throw new HttpError(409, 'Unknown or archived project in layout');
      for (const project of editable) if (project.origin !== 'bundled') assertEditableProject(core, projects, project);
      if (panel.runner.busy || panel.jobs.active().length) throw new HttpError(409, 'Stop active runs and jobs before rearranging projects');
      try {
        const bundled = editable.filter(project => project.origin === 'bundled').sort((a, b) => a.id.localeCompare(b.id));
        const apply = (index: number): Promise<void> => index === bundled.length ? applyLayout(projects, layout, editable)
          : withEmbeddedProjectLock(core, projects, bundled[index], () => apply(index + 1));
        await apply(0);
      } catch (error) {
        if (error instanceof MoveRefused) throw new HttpError(409, error.message);
        throw error;
      }
      events.emit('projects-changed', {});
      return { saved: true };
    },
    portablePresets: async ({ req }) => panel.runSettings.editLibrary(await readJson(req)),
  };
}
