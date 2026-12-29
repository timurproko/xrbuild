import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HandSessions } from '../../hand-session.ts';
import type { HandsTools } from '../../hands-tools.ts';

export interface HandsApiPorts {
  sessions: Pick<HandSessions, 'handle'>;
  tools: Pick<HandsTools, 'handle' | 'status'>;
  pageRoute(method: string, path: string, req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}
