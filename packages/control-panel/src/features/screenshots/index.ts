import { screenshotRoutes } from './routes.ts';
import type { ScreenshotService } from './service.ts';

export const screenshots = {
  id: 'screenshots',
  routes: (service: ScreenshotService) => screenshotRoutes(service),
  service: (service: ScreenshotService) => service,
};
