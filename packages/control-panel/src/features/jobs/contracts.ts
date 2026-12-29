import type { JobRunner } from '../../jobs.ts';

export interface JobsRoutePort {
  jobs: Pick<JobRunner, 'cancel' | 'clearFinished' | 'get' | 'latestMaintenance' | 'list'>;
  revision(): string;
}

export { jobs } from './index.ts';
