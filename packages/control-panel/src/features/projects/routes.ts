import path from 'node:path';
import { packageIdentityOf } from '../../package-identity.ts';
import { ARCHIVE, isArchivedId, liveId, projectManifest } from '../../projects.ts';
import { readBody, readJson, sendJson, HttpError } from '../../http.ts';
import type { Job } from '../../jobs.ts';
import { packagerFor } from '../../packagers.ts';
import { defineFeature } from '../../platform/routes.ts';
import type { ProjectManifestWriteBody, ProjectRoutePort } from './contracts.ts';

const ICON_LIMIT = 8 * 1024 * 1024;
const jobSummary = (job: Job) => ({ ...job, lines: undefined });

export const projects = defineFeature<ProjectRoutePort>('projects', (service, route) => {
  const handle = async ({ method, path: requestPath, params, req, res }: Parameters<Parameters<typeof route>[4]>[0]) => {
    let id = params.project ?? '';
    let rest = params.rest ? params.rest.split('/') : [];
    const routeSegments = requestPath.split('/').filter(Boolean);
    const archivePrefix = decodeURIComponent(routeSegments[1] ?? '');
    if (routeSegments.length >= 3 && /^(?:bundled:|workspace:)?archive$/.test(archivePrefix)) {
      id = `${archivePrefix}/${decodeURIComponent(routeSegments[2]!)}`;
      rest = routeSegments.slice(3).map(decodeURIComponent);
    }
    const scoped = method === 'POST' && rest[0] === 'headset-run';
    const projectLookup = scoped ? performance.now() : undefined;
    let project = await service.resolve(id, method, rest, scoped);
    const projectResolved = scoped ? performance.now() : undefined;
    if (project.origin === 'bundled' && ['PUT', 'DELETE'].includes(method) && rest.length === 1 && rest[0] === 'icon') {
      service.assertProjectIdle(project);
      project = await service.prepareProject(project);
    }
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
    if (method === 'PUT' && rest.length === 1 && rest[0] === 'manifest') {
      const result = await service.saveManifest(project, await readJson<ProjectManifestWriteBody>(req));
      sendJson(res, result.status, result.body);
      return { handled: true as const };
    }
    if (rest.length === 1 && rest[0] === 'icon') {
      if (method === 'GET') {
        const { png, version } = await service.readIcon(project);
        // The browser keeps the answer to an address naming the icon's current version, across pages and browser restarts:
        // a changed icon has a new address. One naming another version (a list read before the change) is never kept,
        // since a colour changed back would name it again.
        const current = new URL(req.url ?? '', 'http://panel').searchParams.get('t') === version;
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': current ? 'private, max-age=31536000, immutable' : 'no-store' });
        res.end(png);
        return { handled: true as const };
      }
      if (method === 'PUT') {
        const result = await service.saveIcon(project, () => readBody(req, ICON_LIMIT));
        sendJson(res, result.status, result.body);
        return { handled: true as const };
      }
      if (method === 'DELETE') {
        const result = await service.deleteIcon(project);
        sendJson(res, result.status, result.body);
        return { handled: true as const };
      }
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
        case 'copy': {
          const body = await readJson<{ folder: string; name?: string }>(req);
          service.assertProjectIdle(project);
          const copied = await service.copyProject(project, body.folder, body.name);
          service.projectsChanged();
          sendJson(res, 201, await service.detail(await service.resolve(copied, 'GET', [])));
          return { handled: true as const };
        }
        case 'duplicate': {
          const body = await readJson<{ folder?: string; name?: string }>(req);
          service.assertProjectIdle(project);
          const catalog = await service.projectCatalog();
          const taken = catalog.map(item => liveId(item.id));
          const packagers = service.getPackagers();
          const fieldsOf = (platform: string) => packagerFor(packagers, platform)?.packager.identityFields ?? null;
          const takenIds = (platform: string) => {
            const fields = fieldsOf(platform), ids = new Set<string>();
            for (const { manifest } of catalog) {
              if (!manifest) continue;
              const stored = manifest.plugins?.[platform]?.id;
              if (typeof stored === 'string') ids.add(stored.toLowerCase());
              const effective = fields ? packageIdentityOf(manifest, platform, fields).id : undefined;
              if (typeof effective === 'string') ids.add(effective.toLowerCase());
            }
            return ids;
          };
          const copied = await service.duplicateProject(project, body.folder!, body.name ?? '', taken, fieldsOf, takenIds, req);
          service.log(`[projects] duplicated ${id} as ${copied}`);
          service.projectsChanged();
          sendJson(res, 201, await service.detail(await service.resolve(copied, 'GET', [])));
          return { handled: true as const };
        }
        case 'keep-working-sources':
          throw new HttpError(410, 'Project sources now update automatically; reload the panel.');
      }
    }
    if (method === 'POST' && rest.length === 1 && (rest[0] === 'preview' || rest[0] === 'run'))
      return await service.launchRun(project, method, rest, req, res) ? { handled: true as const } : undefined;
    const trace = projectLookup === undefined || projectResolved === undefined ? undefined : { projectLookup, projectResolved };
    return await service.route(method, project, rest, req, res, trace) ? { handled: true as const } : undefined;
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
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project'])
    routes.push(route('GET', `${prefix}/icon`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: 'icon' } })));
  for (const prefix of ['projects/:project', 'projects/archive/:project', 'projects/bundled:archive/:project'])
    for (const action of ['headset-run', 'headset-run-cancel'])
      routes.push(route('POST', `${prefix}/${action}`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: action } })));
  for (const action of ['open-folder', 'open-manifest'])
    routes.push(route('POST', `projects/:project/${action}`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: action } })));
  // An app's own settings write only its manifest, icon and Run documents, validated from files on disk; a view they answer with
  // reads the loaded services as a page read does, and Run, Build and Publish check their receipt after their own scan. A forced
  // plugin scan before them took 1 to 5 s on a real panel. The manifest (its publisher validates the publication) and the AI
  // settings (the AI plugin checks them) still go through the scanned routes above.
  for (const [method, setting] of [['PUT', 'run-settings'], ['DELETE', 'run-settings'], ['PUT', 'runtime-settings'], ['PUT', 'app-cursor'], ['PUT', 'app-rendering'],
    ['PUT', 'icon'], ['DELETE', 'icon'], ['PUT', 'portable-run'], ['PUT', 'portable-run/overlay'], ['POST', 'portable-run/reset'], ['PUT', 'active-run-slot']] as const)
    routes.push(route(method, `projects/:project/${setting}`, 'independent', false, context => handle({ ...context, params: { ...context.params, rest: setting } })));
  routes.push(route('GET', 'projects', 'wait-stale', false, async ({ res }) => {
    sendJson(res, 200, await service.list(res.getHeader('x-ds-plugin-discovery') === 'checking'));
    return { handled: true as const };
  }));
  return routes;
});
