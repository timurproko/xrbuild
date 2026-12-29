import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Project } from '../../projects.ts';

export interface ProjectRoutePort {
  resolve(id: string, scoped?: boolean): Promise<Project>;
  route(method: string, project: Project, rest: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}
