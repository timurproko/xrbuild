import type { Route } from '../platform/routes.ts';
import type { JobsRoutePort } from './jobs/contracts.ts';
import { jobs } from './jobs/routes.ts';
import { debug, type DebugRoutePorts } from './debug/routes.ts';
import { calibration, type CalibrationRoutePorts } from './calibration/routes.ts';
import { panelExtensions, type PanelExtensionRoutePorts } from './panel-extensions/routes.ts';
import { browserPolicy, type BrowserPolicyRoutePorts } from './browser-policy/routes.ts';
import { navigation, type NavigationRoutePorts } from './navigation/routes.ts';
import { tools, type ManagedToolsRoutePorts } from './tools/routes.ts';
import { workspace, type WorkspaceRoutePorts } from './workspace/routes.ts';
import { screenshotRoutes } from './screenshots/routes.ts';
import type { ScreenshotRoutePort } from './screenshots/contracts.ts';
import { settings, type SettingsRoutePort } from './settings/routes.ts';
import type { UpdateRoutePort } from './update/contracts.ts';
import { update } from './update/routes.ts';
import { packaging } from './packaging/routes.ts';
import type { PackagingRoutePort } from './packaging/contracts.ts';

export interface PanelFeaturePorts {
  debug: DebugRoutePorts;
  calibration: CalibrationRoutePorts;
  panelExtensions: PanelExtensionRoutePorts;
  browserPolicy: BrowserPolicyRoutePorts;
  navigation: NavigationRoutePorts;
  tools: ManagedToolsRoutePorts;
  workspace: WorkspaceRoutePorts;
  screenshots: ScreenshotRoutePort;
  jobs: JobsRoutePort;
  settings: SettingsRoutePort;
  update: UpdateRoutePort;
  packaging: PackagingRoutePort;
}

export const panelFeatures = { debug, calibration, panelExtensions, browserPolicy, navigation, tools, workspace,
  screenshots: { id: 'screenshots', routes: screenshotRoutes }, jobs, settings, update, packaging };

export function createPanelRoutes(ports: PanelFeaturePorts): Route[] {
  return [
    ...panelFeatures.debug.routes(ports.debug),
    ...panelFeatures.calibration.routes(ports.calibration),
    ...panelFeatures.panelExtensions.routes(ports.panelExtensions),
    ...panelFeatures.browserPolicy.routes(ports.browserPolicy),
    ...panelFeatures.navigation.routes(ports.navigation),
    ...panelFeatures.tools.routes(ports.tools),
    ...panelFeatures.workspace.routes(ports.workspace),
    ...panelFeatures.screenshots.routes(ports.screenshots),
    ...panelFeatures.jobs.routes(ports.jobs),
    ...panelFeatures.settings.routes(ports.settings),
    ...panelFeatures.update.routes(ports.update),
    ...panelFeatures.packaging.routes(ports.packaging),
  ];
}
