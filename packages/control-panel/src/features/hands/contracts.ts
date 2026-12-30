import type { HandSessions } from '../../hand-session.ts';
import type { HandsTools } from '../../hands-tools.ts';
import type { HandsService } from './service.ts';

export interface HandsApiPorts {
  sessions: Pick<HandSessions, 'handle'>;
  tools: Pick<HandsTools, 'handle' | 'status'>;
  page: Pick<HandsService, 'pageRoute'>;
}
