import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CalibrationRoutePorts } from './routes.ts';

/** The Calibration tools the routes reach: their status, and the request they answer themselves. */
export interface CalibrationToolsHost {
  status(): Promise<unknown>;
  handle(req: IncomingMessage, res: ServerResponse): boolean | Promise<boolean>;
}

export function createCalibrationPort(tools: CalibrationToolsHost): CalibrationRoutePorts {
  return {
    status: () => tools.status(),
    handle: ({ req, res }) => Promise.resolve(tools.handle(req, res)),
  };
}
