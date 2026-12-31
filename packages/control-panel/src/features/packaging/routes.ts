import { defineFeature, type Route } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import type { PackagingRoutePort } from './contracts.ts';
import { checkedPackageStorage, type PackageStorage } from '../../package-storage.ts';

export const packaging = defineFeature<PackagingRoutePort>('packaging', (service, route) => [
    route('GET', 'packages', 'independent', false, async ({ res }) => {
      sendJson(res, 200, { packages: await service.packages.list() });
      return { handled: true };
    }),
    route('DELETE', 'packages/:channel/:folder/:file', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete(params.channel!, params.file!, params.folder!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    route('DELETE', 'packages/:channel/:file', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete(params.channel!, params.file!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    route('DELETE', 'packages/:file', 'sync', false, async ({ params, res }) => {
      if (!await service.packages.delete('', params.file!)) throw new HttpError(404, `no package ${params.file}`);
      sendJson(res, 200, { deleted: params.file });
      return { handled: true };
    }),
    route('POST', 'packages/open-folder', 'independent', false, async ({ req, res }) => {
      const { channel } = await readJson<{ channel?: string }>(req);
      if (typeof channel !== 'string' || !/^[a-z0-9-]+$/.test(channel)) throw new HttpError(400, 'valid package channel required');
      const opened = await service.openFolder(channel);
      sendJson(res, 200, { opened });
      return { handled: true };
    }),
    route('POST', 'packages/open-data-folder', 'independent', false, async ({ req, res }) => {
      const { domain, packageId } = await readJson<{ domain?: unknown; packageId?: unknown }>(req);
      let storage: PackageStorage;
      try { storage = checkedPackageStorage(domain, packageId); } catch (e) { throw new HttpError(400, (e as Error).message); }
      sendJson(res, 200, await service.openDataFolder(storage));
      return { handled: true };
    }),
]);

export function packagingRoutes(service: PackagingRoutePort): Route[] { return packaging.routes(service); }
