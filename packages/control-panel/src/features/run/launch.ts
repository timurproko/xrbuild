import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Project } from '../../projects.ts';
import type { RunRoutePorts } from './contracts.ts';

/**
 * The HTTP adapter of a project's browser preview and Run. The projects router has already normalized the project id and
 * the action; this hands only POST preview and POST run to the launch core, and answers every other request as not its own.
 */
export function launchRunAction(ports: Pick<RunRoutePorts, 'launchCore'>) {
  return (project: Project, method: string, rest: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const action = rest[0];
    if (method !== 'POST' || rest.length !== 1 || (action !== 'preview' && action !== 'run')) return Promise.resolve(false);
    return ports.launchCore(project, action, req, res);
  };
}
