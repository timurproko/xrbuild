import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, sendJson } from '../../http.ts';
import type { JobsRoutePort } from './contracts.ts';

export function jobsRoutes(service: JobsRoutePort): Route[] {
  return [
    defineRoute('GET', 'jobs', 'jobs', 'independent', false, ({ res }) => {
      sendJson(res, 200, { jobs: service.jobs.list(), latestMaintenance: service.jobs.latestMaintenance(), revision: service.revision() });
      return { handled: true };
    }),
    defineRoute('GET', 'jobs/:id', 'jobs', 'independent', false, ({ params, res }) => {
      if (!/^[1-9]\d*$/.test(params.id ?? '')) throw new HttpError(404, 'not found');
      const job = service.jobs.get(Number(params.id));
      if (!job) throw new HttpError(404, 'Job is no longer available');
      sendJson(res, 200, job);
      return { handled: true };
    }),
    defineRoute('POST', 'jobs/:id/cancel', 'jobs', 'independent', false, ({ params, res }) => {
      if (!/^[1-9]\d*$/.test(params.id ?? '')) throw new HttpError(404, 'not found');
      try {
        const job = service.jobs.cancel(Number(params.id));
        if (job.background) job.cancelledByPerson = true;
        sendJson(res, 200, job);
      } catch (error) { throw new HttpError(409, (error as Error).message); }
      return { handled: true };
    }),
    defineRoute('POST', 'jobs/clear', 'jobs', 'independent', false, ({ res }) => {
      sendJson(res, 200, { removed: service.jobs.clearFinished(), jobs: service.jobs.list(), latestMaintenance: service.jobs.latestMaintenance() });
      return { handled: true };
    }),
  ];
}
