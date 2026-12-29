import type { ServerResponse } from 'node:http';
import { resolveAppSettings } from '@app/runtime';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';
import { HttpError, readBody, sendJson } from '../../http.ts';
import { readAppAiBody } from '../../app-ai.ts';
import { projectComponentGroups } from '../../component-settings.ts';
import { controllerMappingsPayload } from '../../controller-mappings-state.ts';
import type { Project } from '../../projects.ts';
import type { RuntimeSettings } from './contracts.ts';

export interface SettingsServicePort {
  componentSettingsScope(query: URLSearchParams): boolean;
  runtimeSettings(projectId: string): RuntimeSettings | null;
  appCursor(project: Project): Promise<{ cursor?: string; cursorScale?: number }>;
  appRendering(project: Project): unknown;
  reportRenderingBaseline(query: URLSearchParams, body: unknown): void;
  appAi: { handle(projectId: string, text: string, res: ServerResponse): Promise<void> };
}

export interface SettingsRoutePort {
  core: string;
  workspace: string;
  projects: string;
  service: SettingsServicePort;
  findProject(id: string): Promise<Project>;
  componentGroups(project: Project): Promise<Array<{ id: string; values: Record<string, unknown> }>>;
  appSettings(project: Project): unknown;
  controllerMappings(): Promise<unknown>;
}

async function componentSettings({ url, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
  const project = await port.findProject(url.searchParams.get('project')!);
  const groups = project.manifest ? await port.componentGroups(project) : [];
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
  res.setHeader('cache-control', 'no-store');
  const runtime = port.service.runtimeSettings(project.id)?.componentSettings ?? {};
  sendJson(res, 200, Object.fromEntries(groups.map(group => [group.id, { ...group.values, ...runtime[group.id] }])));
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

async function renderingReport({ url, req, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
  const raw = await readBody(req, 1024);
  let body: unknown;
  try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid rendering baseline'); }
  port.service.reportRenderingBaseline(url.searchParams, body);
  res.writeHead(204, { 'cache-control': 'no-store' }).end();
  return { handled: true };
}

async function appAi({ url, req, res }: RouteContext, port: SettingsRoutePort): Promise<{ handled: true }> {
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
  const body = await readAppAiBody(req);
  if (!port.service.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
  await port.service.appAi.handle(url.searchParams.get('project')!, body, res);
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

export const settings = defineFeature<SettingsRoutePort>('settings', (port, route) => [
  route('GET', 'component-settings', 'wait', true, context => componentSettings(context, port)),
  route('GET', 'app-cursor', 'wait', true, context => appCursor(context, port)),
  route('POST', 'app-rendering', 'independent', true, context => renderingReport(context, port)),
  route('POST', 'app-ai', 'independent', true, context => appAi(context, port)),
  route('GET', 'app-rendering', 'wait', true, context => appRendering(context, port)),
  route('GET', 'app-settings', 'wait', true, context => appSettings(context, port)),
  route('GET', 'controllers/mappings', 'independent', true, async ({ res }) => {
    sendJson(res, 200, await port.controllerMappings());
    return { handled: true };
  }),
]);

export function defaultSettingsPort(core: string, workspace: string, projects: string, service: SettingsServicePort, findProject: (id: string) => Promise<Project>): SettingsRoutePort {
  return {
    core, workspace, projects, service, findProject,
    componentGroups: project => projectComponentGroups(core, workspace, projects, project.manifest!),
    appSettings: project => resolveAppSettings(project.manifest!.appSettings, service.runtimeSettings(project.id)?.appSettings, project.manifest!.appSettingValues),
    controllerMappings: () => controllerMappingsPayload(core, workspace),
  };
}
