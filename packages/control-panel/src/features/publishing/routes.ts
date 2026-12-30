import type { IncomingMessage, ServerResponse } from 'node:http';
import { actionBody } from '../../action-body.ts';
import type { Job } from '../../jobs.ts';
import type { Project } from '../../projects.ts';
import { readJson, sendJson } from '../../http.ts';
import type { PublishingRoutePort } from './contracts.ts';

const jobSummary = (job: Job) => ({ ...job, lines: undefined });

/** The publication routes under /api/projects/<id>/...; true when handled. The panel calls this before its own project routes. */
export async function publishingProjectRoute(service: PublishingRoutePort, method: string, project: Project, rest: string[],
  req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (method !== 'POST' || rest.length !== 1) return false;
  switch (rest[0]) {
    case 'publish':
      sendJson(res, 202, jobSummary(await service.publish(project, actionBody<{ version?: unknown; expectedRevision?: unknown }>(await readJson(req), ['version', 'expectedRevision']))));
      return true;
    case 'activate':
      sendJson(res, 202, jobSummary(await service.activate(project, await readJson(req))));
      return true;
    case 'delete-release':
      sendJson(res, 202, jobSummary(await service.deleteRelease(project, await readJson(req))));
      return true;
    case 'unpublish':
      sendJson(res, 202, jobSummary(await service.unpublish(project, await readJson(req))));
      return true;
    case 'publication-refresh':
      await service.refreshPublication(project);
      sendJson(res, 200, {});
      return true;
    default:
      return false;
  }
}
