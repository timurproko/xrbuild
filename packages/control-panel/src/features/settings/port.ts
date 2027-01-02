import path from 'node:path';
import { projectComponentErrors } from '../../component-settings.ts';
import { projectWritableRoot } from '../../embedded-project-state.ts';
import { assertWritablePath } from '../../project-access.ts';
import { readProjectRunSettings } from '../../project-run-settings.ts';
import { projectManifest, type Manifest, type Project } from '../../projects.ts';
import { defaultSettingsPort, type SettingsRoutePort, type SettingsServicePort } from './routes.ts';

/** What the settings routes take from the panel: the run's settings scope, its choices and the writes that save them. */
export interface SettingsPanelHost extends SettingsServicePort {
  readonly runSettings: { projectRoute(method: string, project: Project, rest: string[], read: () => Promise<unknown>): Promise<unknown> };
  saveRunSettings(project: Project, overrides: unknown, revision: unknown): Promise<unknown>;
  saveAppCursor(project: Project, body: { cursor?: unknown; cursorScale?: unknown }): Promise<unknown>;
  saveAppRendering(project: Project, body: unknown): Promise<unknown>;
  setRunSettings(project: Project, run: unknown, body: Record<string, unknown>): Promise<unknown>;
}

export function createSettingsPort(core: string, workspace: string, projects: string, panel: SettingsPanelHost, findProject: (id: string) => Promise<Project>): SettingsRoutePort {
  return defaultSettingsPort(core, workspace, projects, {
    componentSettingsScope: query => panel.componentSettingsScope(query),
    runtimeSettings: projectId => panel.runtimeSettings(projectId),
    environmentOutput: projectId => panel.environmentOutput(projectId),
    environmentLive: (projectId, request) => panel.environmentLive(projectId, request),
    appCursor: project => panel.appCursor(project),
    appRendering: project => panel.appRendering(project),
  }, findProject, {
    runSettingsRoute: (method, project, rest, read) => panel.runSettings.projectRoute(method, project, rest, read),
    readProjectRunSettings: project => readProjectRunSettings(core, workspace, project),
    saveRunSettings: (project, overrides, revision) => panel.saveRunSettings(project, overrides, revision),
    saveAppCursor: (project, body) => panel.saveAppCursor(project, body),
    saveAppRendering: (project, body) => panel.saveAppRendering(project, body),
    setRunSettings: (project, run, body) => panel.setRunSettings(project, run, body),
    validateComponentSettings: (project, values) => projectComponentErrors(core, workspace, projects, { ...project.manifest!, componentSettings: values as Manifest['componentSettings'] }, project.manifest),
    assertCursorWritable: project => assertWritablePath(core, projectWritableRoot(projects, project), path.join(project.dir, projectManifest(project))),
  });
}
