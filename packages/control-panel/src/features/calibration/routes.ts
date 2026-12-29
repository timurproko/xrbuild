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

export const calibration = defineFeature<CalibrationRoutePorts>('calibration', (calibration, route) => {
  const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
  const handleRoute = (method: typeof methods[number], path: string) => route(method, path, 'independent', false, context => handle(context, calibration));
  return [
    route('GET', 'calibration', 'independent', false, async () => ({ status: 200, body: await calibration.status() })),
    ...methods.flatMap(method => [
      handleRoute(method, 'calibration/tools'),
      handleRoute(method, 'calibration/:action'),
      handleRoute(method, 'calibration/:action/:path*'),
    ]),
    handleRoute('GET', 'calibration/tools/:tool*'),
    handleRoute('HEAD', 'calibration/tools/:tool*'),
    handleRoute('POST', 'calibration/tools/:tool*'),
  ];
});
