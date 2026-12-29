import { HttpError } from '../../http.ts';
import type { PanelFeature, RouteContext } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface CalibrationPorts {
  status(): Promise<unknown>;
  handle(): Promise<boolean>;
}

async function handle(_context: RouteContext, calibration: CalibrationPorts | undefined) {
  if (!calibration) return undefined;
  if (!await calibration.handle()) throw new HttpError(404, 'not found');
  return { handled: true as const };
}

export const calibration: PanelFeature = { id: 'calibration', routes: [
  route<CalibrationPorts>('GET', 'calibration', 'calibration', 'wait', false, async (_context, calibration) => calibration ? { status: 200, body: await calibration.status() } : undefined),
  route<CalibrationPorts>('GET', 'calibration/:action', 'calibration', 'wait', false, handle),
  route<CalibrationPorts>('GET', 'calibration/tools/:tool', 'calibration', 'wait', false, handle),
  route<CalibrationPorts>('POST', 'calibration/tools/:tool', 'calibration', 'sync', false, handle),
  route<CalibrationPorts>('POST', 'calibration/:action', 'calibration', 'sync', false, handle),
  route<CalibrationPorts>('PUT', 'calibration/:action', 'calibration', 'sync', false, handle),
  route<CalibrationPorts>('DELETE', 'calibration/:action', 'calibration', 'sync', false, handle),
] };
