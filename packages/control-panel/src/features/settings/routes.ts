import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { resolveAppSettings } from '@app/runtime';
import { componentParameterLocked, componentValuesOffered, type ComponentParameter } from '@app/runtime/core';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { projectComponentGroups } from '../../component-settings.ts';
import { APP_DATA_FILE, checkedAppDataFolder, readAppDataFolder, writeAppDataFolder } from '../../app-data-folder.ts';
import { assertWritablePath } from '../../project-access.ts';
import type { Project } from '../../projects.ts';
import type { RuntimeSettings } from './contracts.ts';

export interface SettingsServicePort {
  componentSettingsScope(query: URLSearchParams): boolean;
  runtimeSettings(projectId: string): RuntimeSettings | null;
  environmentOutput(projectId: string): string | null;
  environmentLive(projectId: string, request: { output?: string; sent?: number }): boolean;
  appCursor(project: Project): Promise<{ cursor?: string; cursorScale?: number }>;
  appRendering(project: Project): unknown;
}

export interface SettingsRoutePort {
  core: string;
  workspace: string;
  readAppDataFolder(): Promise<string>;
  saveAppDataFolder(folder: unknown): Promise<string>;
  projects: string;
  service: SettingsServicePort;
  findProject(id: string): Promise<Project>;
  componentGroups(project: Project): Promise<Array<{ id: string; values: Record<string, unknown>; parameters: Record<string, ComponentParameter> }>>;
  appSettings(project: Project): unknown;
  runSettingsRoute(method: string, project: Project, rest: string[], readBody: () => Promise<unknown>): Promise<unknown>;
  readProjectRunSettings(project: Project): Promise<unknown>;
  saveRunSettings(project: Project, overrides: unknown, revision: unknown): Promise<unknown>;
  saveAppCursor(project: Project, body: { cursor?: unknown; cursorScale?: unknown }): Promise<unknown>;
  saveAppRendering(project: Project, body: unknown): Promise<unknown>;
  setRunSettings(project: Project, run: unknown, body: Record<string, unknown>): Promise<unknown>;
  validateComponentSettings(project: Project, values: unknown): Promise<unknown[]>;
  assertCursorWritable(project: Project): void;
}

async function appDataFolder({ method, req, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (method === 'GET') {
    sendJson(res, 200, { folder: await port.readAppDataFolder() });
    return { handled: true };
  }
  const body = await readJson<{ folder?: unknown }>(req);
  sendJson(res, 200, { folder: await port.saveAppDataFolder(body.folder) });
  return { handled: true };
}

async function componentSettings({ url, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
  const project = await port.findProject(url.searchParams.get('project')!);
  const groups = project.manifest ? await port.componentGroups(project) : [];
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
  res.setHeader('cache-control', 'no-store');
  const runtime = port.service.runtimeSettings(project.id)?.componentSettings ?? {};
  // A value changed during the run may leave a choice that follows it outside what it offers: the app gets its default then.
  sendJson(res, 200, Object.fromEntries(groups.map(group => [group.id, componentValuesOffered(group.parameters, { ...group.values, ...runtime[group.id] } as Record<string, string>)])));
  return { handled: true };
}

async function appCursor({ url, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App cursor scope is not active');
  const cursor = await port.service.appCursor(await port.findProject(url.searchParams.get('project')!));
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App cursor scope is not active');
  res.setHeader('cache-control', 'no-store');
  sendJson(res, 200, cursor);
  return { handled: true };
}

async function appRendering({ url, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
  const rendering = port.service.appRendering(await port.findProject(url.searchParams.get('project')!));
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
  res.setHeader('cache-control', 'no-store');
  sendJson(res, 200, rendering);
  return { handled: true };
}

async function appSettings({ url, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App settings scope is not active');
  const project = await port.findProject(url.searchParams.get('project')!);
  if (!port.service.componentSettingsScope(url.searchParams) || !project.manifest?.appSettings?.length) throw new HttpError(404, 'App settings scope is not active');
  res.setHeader('cache-control', 'no-store');
  sendJson(res, 200, port.appSettings(project));
  return { handled: true };
}

export async function runSettingsProjectRoute(port: SettingsRoutePort, method: string, project: Project, rest: string[], readBody: () => Promise<unknown>, res: ServerResponse): Promise<boolean> {
  const runSettings = await port.runSettingsRoute(method, project, rest, readBody);
  if (runSettings !== undefined) { sendJson(res, 200, runSettings); return true; }
  if (rest.length === 1 && rest[0] === 'run-settings') {
    if (project.workingRoot) throw new HttpError(409, 'Personal choices were imported into normal project settings; use the normal controls or Open JSON…');
    if (method === 'GET') { sendJson(res, 200, await port.readProjectRunSettings(project)); return true; }
    if (method === 'PUT' || method === 'DELETE') {
      const body = await readBody() as { overrides?: unknown; revision?: unknown };
      sendJson(res, 200, await port.saveRunSettings(project, method === 'DELETE' ? {} : body?.overrides, body?.revision));
      return true;
    }
  }
  return false;
}

export async function projectSettingsRoute(port: SettingsRoutePort, method: string, project: Project, rest: string[], readBody: () => Promise<unknown>, res: ServerResponse): Promise<boolean> {
  if (method === 'PUT' && rest.length === 1 && rest[0] === 'app-cursor') {
    if (!project.readOnly) port.assertCursorWritable(project);
    const saved = await port.saveAppCursor(project, await readBody() as { cursor?: unknown; cursorScale?: unknown });
    sendJson(res, 200, saved);
    return true;
  }
  if (method === 'PUT' && rest.length === 1 && rest[0] === 'app-rendering') {
    sendJson(res, 200, await port.saveAppRendering(project, await readBody()));
    return true;
  }
  if (rest[0] === 'runtime-settings' && rest.length === 1 && (method === 'GET' || method === 'PUT')) {
    if (method === 'PUT') {
      const body = await readBody() as Record<string, unknown>;
      if (Object.keys(body).some(kind => !['run', 'componentSettings', 'rendering', 'cursor', 'appSettings', 'headset'].includes(kind))) throw new HttpError(400, 'Only App, library, Render, cursor and headset pointer settings change at runtime');
      if (!project.manifest) throw new HttpError(409, 'Project manifest unavailable');
      const values = body.componentSettings;
      if (values !== undefined) {
        if (!values || typeof values !== 'object' || Array.isArray(values)) throw new HttpError(400, 'componentSettings must be an object');
        const errors = await port.validateComponentSettings(project, values);
        if (errors.length) { sendJson(res, 400, { error: 'invalid component settings', fields: errors }); return true; }
        // A next-start setting is read when the app starts; a run keeps the value it started with.
        const held = (await port.componentGroups(project)).flatMap(group => Object.entries((values as Record<string, Record<string, string>>)[group.id] ?? {})
          .filter(([name, value]) => group.parameters[name] && componentParameterLocked(group.parameters[name]) && value !== group.values[name])
          .map(([name]) => ({ field: `componentSettings.${group.id}.${name}`, message: 'Applies at the next start; stop the app to change it' })));
        if (held.length) { sendJson(res, 400, { error: 'component settings apply at the next start', fields: held }); return true; }
      }
      if (values === undefined && body.rendering === undefined && body.cursor === undefined && body.appSettings === undefined && body.headset === undefined) throw new HttpError(400, 'No setting to change');
      await port.setRunSettings(project, body.run, body);
    }
    const settings = port.service.runtimeSettings(project.id) ?? {}, output = port.service.environmentOutput(project.id), asked = settings.headset?.environment;
    // A request that is no longer live (another Output or session, or past its deadline) is not the run's: a panel never adopts it.
    const headset = asked && !port.service.environmentLive(project.id, asked) ? { ...settings.headset, environment: undefined } : settings.headset;
    sendJson(res, 200, output === null ? { ...settings, ...(headset ? { headset } : {}) } : { ...settings, headset: { ...headset, environmentOutput: output } });
    return true;
  }
  return false;
}

export const settings = defineFeature<SettingsRoutePort>('settings', (port, route) => [
  route('GET', 'app-data-folder', 'wait', true, context => appDataFolder(context, port)),
  // Saving the folder writes one workspace file; it changes no plugin file and reads no plugin service.
  route('PUT', 'app-data-folder', 'independent', true, context => appDataFolder(context, port)),
  route('GET', 'component-settings', 'wait', true, context => componentSettings(context, port)),
  route('GET', 'app-cursor', 'wait', true, context => appCursor(context, port)),
  route('GET', 'app-rendering', 'wait', true, context => appRendering(context, port)),
  route('GET', 'app-settings', 'wait', true, context => appSettings(context, port)),
]);

export function defaultSettingsPort(
  core: string, workspace: string, projects: string, service: SettingsServicePort, findProject: (id: string) => Promise<Project>,
  projectRoutes: Pick<SettingsRoutePort, 'runSettingsRoute' | 'readProjectRunSettings' | 'saveRunSettings' | 'saveAppCursor' | 'saveAppRendering' | 'setRunSettings' | 'validateComponentSettings' | 'assertCursorWritable'>,
): SettingsRoutePort {
  return {
    core, workspace, projects, service, findProject, ...projectRoutes,
    readAppDataFolder: () => readAppDataFolder(workspace),
    saveAppDataFolder: folder => {
      let checked: string;
      try { checked = checkedAppDataFolder(folder); } catch (error) { throw new HttpError(400, (error as Error).message); }
      assertWritablePath(core, workspace, path.join(workspace, APP_DATA_FILE));
      return writeAppDataFolder(workspace, checked);
    },
    componentGroups: project => projectComponentGroups(core, workspace, projects, project.manifest!),
    appSettings: project => resolveAppSettings(project.manifest!.appSettings, service.runtimeSettings(project.id)?.appSettings, project.manifest!.appSettingValues),
  };
}
