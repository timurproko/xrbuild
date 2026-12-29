import { HttpError } from '../../http.ts';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';

export interface CalibrationRoutePorts {
  status(): Promise<unknown>;
  handle(context: RouteContext): Promise<boolean>;
}

async function handle(context: RouteContext, calibration: CalibrationRoutePorts) {
  if (!await calibration.handle(context)) throw new HttpError(404, 'not found');
  return { handled: true as const };
}

export const calibration = defineFeature<CalibrationRoutePorts>('calibration', (calibration, route) => [
  route('GET', 'calibration', 'independent', false, async () => ({ status: 200, body: await calibration.status() })),
  route('GET', 'calibration/:action', 'independent', false, context => handle(context, calibration)),
  route('GET', 'calibration/tools/:tool*', 'independent', false, context => handle(context, calibration)),
  route('HEAD', 'calibration/tools/:tool*', 'independent', false, context => handle(context, calibration)),
  route('POST', 'calibration/tools/:tool*', 'independent', false, context => handle(context, calibration)),
  route('POST', 'calibration/:action', 'independent', false, context => handle(context, calibration)),
  route('PUT', 'calibration/:action', 'independent', false, context => handle(context, calibration)),
  route('DELETE', 'calibration/:action', 'independent', false, context => handle(context, calibration)),
]);
