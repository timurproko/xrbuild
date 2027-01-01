import type { IncomingMessage } from 'node:http';
import { HttpError } from '../../http.ts';
import { log } from '../../env.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';
import { copyBundledProject, duplicateProject } from '../../embedded-projects.ts';
import { withEmbeddedProjectLock } from '../../embedded-project-state.ts';
import { assertEditableProject } from '../../project-access.ts';
import { projectComponentErrors } from '../../component-settings.ts';
import { reviewWorkingCache } from '../../cache-maintenance.ts';
import { listProviders } from '../../host-build.ts';
import { readLayout } from '../../layout.ts';
import { readProjectRunSettings } from '../../project-run-settings.ts';
import type { ProviderSettingsOptions } from '../../project-provider-settings.ts';
import { isArchivedId, unregisteredApps, type Project } from '../../projects.ts';
import type { EventBus } from '../../platform/events.ts';
import type { ProjectRoutePort, ProjectsPanelHost } from './contracts.ts';
import { describeProject } from './describe.ts';
import { deleteProjectIcon, readProjectIcon, saveProjectIcon, saveProjectManifest } from './service.ts';

export interface ProjectsPortOptions {
  core: string;
  workspace: string;
  projects: string;
  panel: ProjectsPanelHost;
  events: EventBus;
  findProject(id: string, scoped?: boolean): Promise<Project>;
  /** The reservation a Debug test's request makes for a copy of a project it creates, or undefined for any other request. */
  reserveDebugCopy(req: IncomingMessage): ((directory: string) => Promise<void>) | undefined;
}

/** The project routes' port, except starting a Run and the per-project route, which other features own. */
export function createProjectsPort({ core, workspace, projects, panel, events, findProject, reserveDebugCopy }: ProjectsPortOptions): Omit<ProjectRoutePort, 'launchRun' | 'route'> {
  return {
    list: async discoveryPending => {
      const publicationStatusRevision = panel.publicationStatusRevision;
      const catalog = await discoverProjectCatalog(core, workspace, projects);
      const liveProjects = catalog.projects.map(record => record.project).filter(project => !isArchivedId(project.id));
      const archived = catalog.projects.map(record => record.project).filter(project => isArchivedId(project.id));
      let providers: ReturnType<typeof listProviders> | undefined;
      const options: ProviderSettingsOptions = { probe: () => providers ??= listProviders(core, workspace) };
      return {
        projects: await Promise.all(liveProjects.map(project => describeProject(projects, project, panel, discoveryPending, options))),
        archived: await Promise.all(archived.map(project => describeProject(projects, project, panel, discoveryPending, options))),
        layout: await readLayout(projects, liveProjects),
        problems: catalog.problems,
        unregistered: await unregisteredApps(projects),
        publicationStatusRevision,
      };
    },
    detail: project => describeProject(projects, project, panel),
    resolve: async (id, method, rest, scoped) => {
      const project = await findProject(id, scoped);
      if (project.origin === 'bundled' && rest[0] === 'delete') throw new HttpError(409, 'Embedded projects cannot be deleted; archive instead');
      if (project.origin !== 'bundled' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) assertEditableProject(core, projects, project);
      return project;
    },
    refuseIfBusy: projectId => panel.refuseProjectIfBusy(projectId),
    assertProjectIdle: project => panel.assertProjectIdle(project),
    prepareProject: project => panel.prepareProject(project),
    openInShell: target => panel.openInShell(target),
    getPackagers: () => panel.packagers,
    projectCatalog: async () => (await discoverProjectCatalog(core, workspace, projects)).projects.map(record => record.project),
    copyProject: (project, folder, name) => withEmbeddedProjectLock(core, projects, project, async () => {
      const source = project.workingRoot ? await panel.prepareProject(project) : project;
      return copyBundledProject(core, projects, source, folder, name);
    }),
    duplicateProject: (project, folder, name, taken, fieldsOf, takenIds, req) => withEmbeddedProjectLock(core, projects, project, async () => {
      const source = project.workingRoot ? await panel.prepareProject(project) : project;
      return duplicateProject(core, projects, source, folder, name, taken, fieldsOf, takenIds,
        reserveDebugCopy(req));
    }),
    saveManifest: (project, body) => saveProjectManifest(project, body, {
      core, projects,
      withoutObsoleteContentChoices: manifest => panel.withoutObsoleteContentChoices(manifest),
      assertProjectIdle: project => panel.assertProjectIdle(project),
      componentErrors: (manifest, previous) => projectComponentErrors(core, workspace, projects, manifest, previous),
      publicationErrors: manifest => panel.publicationErrors(manifest),
      publicationOf: manifest => panel.publicationOf(manifest),
      readRunSettings: project => readProjectRunSettings(core, workspace, project),
      prepareProject: project => panel.prepareProject(project),
      withAppSettingsWrite: (project, write) => panel.withAppSettingsWrite(project, write),
      detail: project => describeProject(projects, project, panel),
      resolve: id => findProject(id),
      log,
    }),
    readIcon: project => readProjectIcon(project),
    saveIcon: (project, readPng) => saveProjectIcon(project, readPng, {
      core, projects,
      detail: project => describeProject(projects, project, panel),
      resolve: id => findProject(id),
      projectUpdated: project => events.emit('project', project),
      log,
    }),
    deleteIcon: project => deleteProjectIcon(project, {
      core, projects,
      detail: project => describeProject(projects, project, panel),
      resolve: id => findProject(id),
      projectUpdated: project => events.emit('project', project),
      log,
    }),
    projectsChanged: () => events.emit('projects-changed', {}),
    log,
    deleteProject: project => panel.deleteProject(project),
    moveProject: (project, toArchive) => panel.moveProject(project, toArchive),
    migrateRuntime: project => panel.migrateRuntime(project),
    handTimeline: (projectId, runId) => panel.runner.handTimelines.download(projectId, runId),
    reviewCache: project => reviewWorkingCache({ core, workspace, project }),
    cleanupCache: (project, body) => panel.cleanupWorkingCache(project, body),
  };
}
