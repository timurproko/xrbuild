import type { PanelFeature } from '../../platform/routes.ts';
import { handsApiRoutes, type HandsApiPorts } from './api-routes.ts';
export type { HandsApiPorts } from './api-routes.ts';

export const hands: PanelFeature<HandsApiPorts> = {
  id: 'hands',
  routes: handsApiRoutes,
};
