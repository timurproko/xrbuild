import { jobsRoutes } from './routes.ts';
import type { JobsRoutePort } from './contracts.ts';

export const jobs = {
  id: 'jobs',
  routes: (ports: JobsRoutePort) => jobsRoutes(ports),
};
