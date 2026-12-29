import path from 'node:path';
import { ARCHIVE, isArchivedId, liveId, projectManifest } from '../../projects.ts';
import { readJson, sendJson, HttpError } from '../../http.ts';
import type { Job } from '../../jobs.ts';
import { defineFeature } from '../../platform/routes.ts';
import type { ProjectRoutePort } from './contracts.ts';

const jobSummary = (job: Job) => ({ ...job, lines: undefined });

export const projects = defineFeature<ProjectRoutePort>('projects', (service, route) => {
  const handle = async ({ method, path: requestPath, params, req, res }: Parameters<Parameters<typeof route>[4]>[0]) => {
    let id = params.project ?? '';
    const rest = params.rest ? params.rest.split('/') : [];
    const routeSegments = requestPath.split('/');
    const archivePrefix = decodeURIComponent(routeSegments[1] ?? '');
    if (/^(?:bundled:|workspace:)?archive$/.test(archivePrefix)) {
      if (params.project === archivePrefix) id = `${archivePrefix}/${rest.shift() ?? ''}`;
      else id = `${archivePrefix}/${id}`;
    }
    const scoped = method === 'POST' && rest[0] === 'headset-run';
    let project = await service.resolve(id, scoped);
    if ((method === 'GET' || method === 'HEAD') && rest.length === 0) {
      sendJson(res, 200, await service.detail(project));
      return { handled: true as const };
    }
    if (rest.length === 1 && rest[0] === 'cache' && project.origin === 'bundled') {
      if (method === 'GET') {
        sendJson(res, 200, await service.reviewCache(project));
        return { handled: true as const };
      }
      if (method === 'DELETE') {
        sendJson(res, 202, jobSummary(service.cleanupCache(project, await readJson(req))));
        return { handled: true as const };
      }
    }
    if (method === 'GET' && rest.length === 2 && rest[0] === 'hand-timeline') {
      const timeline = service.handTimeline(project.id, rest[1]!);
      if (!timeline) throw new HttpError(404, 'No completed hand timeline for this run');
      res.setHeader('content-disposition', 'attachment; filename="hand-timeline.json"');
      res.setHeader('cache-control', 'no-store');
      sendJson(res, 200, timeline);
      return { handled: true as const };
    }
    if (method === 'POST' && rest.length === 1) {
      switch (rest[0]) {
        case 'migrate-runtime':
          sendJson(res, 202, jobSummary(service.migrateRuntime(project)));
          return { handled: true as const };
        case 'delete':
          await service.deleteProject(project);
          sendJson(res, 200, { deleted: project.id });
          return { handled: true as const };
        case 'archive':
          if (isArchivedId(project.id)) throw new HttpError(409, `${project.id} is already archived`);
          service.refuseIfBusy(project.id);
          await service.moveProject(project, true);
          sendJson(res, 200, { archived: project.id, id: project.origin === 'bundled' ? `bundled:archive/${project.id.replace(/^bundled:/, '')}` : `${ARCHIVE}/${project.id}` });
          return { handled: true as const };
        case 'unarchive':
          if (!isArchivedId(project.id)) throw new HttpError(409, `${project.id} is not archived`);
          service.refuseIfBusy(project.id);
          await service.moveProject(project, false);
          sendJson(res, 200, { unarchived: project.id, id: liveId(project.id) });
          return { handled: true as const };
        case 'open-folder': {
          if (project.origin === 'bundled') {
            service.assertProjectIdle(project);
            project = await service.prepareProject(project);
          }
          const folder = project.workingRoot ?? project.dir;
          service.openInShell(folder);
          sendJson(res, 200, { opened: folder });
          return { handled: true as const };
        }
        case 'open-manifest':
          if (project.origin === 'bundled') {
            service.assertProjectIdle(project);
            project = await service.prepareProject(project);
          }
          service.openInShell(path.join(project.workingRoot ?? project.dir, projectManifest(project)));
          sendJson(res, 200, { opened: true });
          return { handled: true as const };
      }
    }
    return await service.route(method, project, rest, req, res) ? { handled: true as const } : undefined;
  };
  const routes = [
    route('GET', 'projects/:project', 'wait', false, handle),
    route('GET', 'projects/archive/:project', 'wait', false, handle),
    route('GET', 'projects/bundled:archive/:project', 'wait', false, handle),
    route('GET', 'projects/workspace:archive/:project', 'wait', false, handle),
    ...(['GET', 'POST', 'PUT', 'DELETE'] as const).flatMap(method => {
      const discovery = method === 'GET' ? 'wait' : 'sync';
      const routePaths = ['projects/:project/:rest*'];
      if (method === 'GET' || method === 'POST') routePaths.push('projects/archive/:project/:rest*', 'projects/bundled:archive/:project/:rest*');
      return routePaths.map(routePath => route(method, routePath, discovery, false, handle));
    }),
  ];
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project', 'projects/workspace:archive/:project'])
    routes.push(route('GET', `${prefix}/icon`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: 'icon' } })));
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project'])
    routes.push(route('POST', `${prefix}/headset-run`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: 'headset-run' } })));
  for (const action of ['open-folder', 'open-manifest'])
    routes.push(route('POST', `projects/:project/${action}`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: action } })));
  routes.push(route('GET', 'projects', 'wait-stale', false, async ({ res }) => {
    sendJson(res, 200, await service.list(res.getHeader('x-ds-plugin-discovery') === 'checking'));
    return { handled: true as const };
  }));
  return routes;
});
