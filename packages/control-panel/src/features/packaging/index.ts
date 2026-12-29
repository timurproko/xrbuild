import { packagingRoutes } from './routes.ts';
import type { PackagingRoutePort } from './contracts.ts';

export const packaging = {
  id: 'packaging',
  routes: (ports: PackagingRoutePort) => packagingRoutes(ports),
};
