import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import type { PackagingRoutePort } from './contracts.ts';

export function packagingRoutes(service: PackagingRoutePort): Route[] {
  return [
    defineRoute('GET', 'packages', 'packaging', 'independent', false, async ({ res }) => {
      sendJson(res, 200, { packages: await service.packages.list() });
      return { handled: true };
    }),
    defineRoute('DELETE', 'packages/:channel/:folder/:file', 'packaging', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete(params.channel!, params.file!, params.folder!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    defineRoute('DELETE', 'packages/:channel/:file', 'packaging', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete(params.channel!, params.file!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    defineRoute('DELETE', 'packages/:file', 'packaging', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete('', params.file!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    defineRoute('POST', 'packages/open-folder', 'packaging', 'independent', false, async ({ req, res }) => {
      const { channel } = await readJson<{ channel?: string }>(req);
      if (typeof channel !== 'string' || !/^[a-z0-9-]+$/.test(channel)) throw new HttpError(400, 'valid package channel required');
      const opened = await service.openFolder(channel);
      sendJson(res, 200, { opened });
      return { handled: true };
    }),
  ];
}
