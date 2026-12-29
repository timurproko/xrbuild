import { screenshotRoutes } from './routes.ts';
import type { ScreenshotRoutePort } from './contracts.ts';

export const screenshots = {
  id: 'screenshots',
  routes: (service: ScreenshotRoutePort) => screenshotRoutes(service),
  service: (service: ScreenshotRoutePort) => service,
};
