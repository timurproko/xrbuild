import type { PanelFeature, Route } from '../platform/routes.ts';
export type { PanelFeature } from '../platform/routes.ts';
import { debug } from './debug/routes.ts';
import { calibration } from './calibration/routes.ts';
import { panelExtensions } from './panel-extensions/routes.ts';
import { browserPolicy } from './browser-policy/routes.ts';
import { navigation } from './navigation/routes.ts';
import { tools } from './tools/routes.ts';
import { workspace } from './workspace/routes.ts';

export const panelFeatures: PanelFeature[] = [debug, calibration, panelExtensions, browserPolicy, navigation, tools, workspace];
export const routes: Route[] = panelFeatures.flatMap(feature => feature.routes);
