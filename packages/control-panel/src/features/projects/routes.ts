import { sendJson } from '../../http.ts';
import { defineFeature } from '../../platform/routes.ts';
import type { ProjectRoutePort } from './contracts.ts';

export const projects = defineFeature<ProjectRoutePort>('projects', (service, route) => {
  const handle = async ({ method, path, params, req, res }: Parameters<Parameters<typeof route>[4]>[0]) => {
    let id = params.project ?? '';
    const rest = params.rest ? params.rest.split('/') : [];
    const routeSegments = path.split('/');
    if (/^(?:bundled:|workspace:)?archive$/.test(routeSegments[1] ?? '') && params.project !== routeSegments[1]) id = `${routeSegments[1]}/${id}`;
    const scoped = method === 'POST' && rest[0] === 'headset-run';
    const project = await service.resolve(id, scoped);
    return await service.route(method, project, rest, req, res) ? { handled: true as const } : undefined;
  };
  const routes = [
    route('GET', 'projects/:project', 'wait', false, handle),
    route('GET', 'projects/archive/:project', 'wait', false, handle),
    route('GET', 'projects/bundled:archive/:project', 'wait', false, handle),
    route('GET', 'projects/workspace:archive/:project', 'wait', false, handle),
    ...(['GET', 'POST', 'PUT', 'DELETE'] as const).flatMap(method => {
      const discovery = method === 'GET' ? 'wait' : 'sync';
      const paths = ['projects/:project/:rest*'];
      if (method === 'GET' || method === 'POST') paths.push('projects/archive/:project/:rest*', 'projects/bundled:archive/:project/:rest*');
      return paths.map(path => route(method, path, discovery, false, handle));
    }),
  ];
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project'])
    routes.push(route('GET', `${prefix}/icon`, 'independent', false, handle));
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project'])
    routes.push(route('POST', `${prefix}/headset-run`, 'independent', false, handle));
  for (const action of ['open-folder', 'open-manifest']) routes.push(route('POST', `projects/:project/${action}`, 'independent', false, handle));
  routes.push(route('GET', 'projects', 'wait-stale', false, async ({ res }) => {
    sendJson(res, 200, await service.list(res.getHeader('x-ds-plugin-discovery') === 'checking'));
    return { handled: true as const };
  }));
  return routes;
});
