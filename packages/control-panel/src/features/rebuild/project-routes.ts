import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Job } from '../../jobs.ts';
import type { Project } from '../../projects.ts';
import { sendJson } from '../../http.ts';

export interface RebuildProjectRoutePort {
  webBuild(project: Project): Job;
  rebuildApp(project: Project): Job;
}

/** POST /api/projects/<id>/build-web and rebuild-app; false for any other route, which the project dispatch goes on with. */
export function rebuildProjectRoute(service: RebuildProjectRoutePort, method: string, project: Project, rest: string[], _req: IncomingMessage, res: ServerResponse): boolean {
  if (method !== 'POST' || rest.length !== 1) return false;
  if (rest[0] === 'build-web') { sendJson(res, 202, { ...service.webBuild(project), lines: undefined }); return true; }
  if (rest[0] === 'rebuild-app') { sendJson(res, 202, { ...service.rebuildApp(project), lines: undefined }); return true; }
  return false;
}
