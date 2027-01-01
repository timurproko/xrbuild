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
import { handsApiRoutes } from './hands/routes.ts';
import type { HandsApiPorts } from './hands/contracts.ts';
import { projects } from './projects/routes.ts';
import type { ProjectRoutePort } from './projects/contracts.ts';
import { settings, type SettingsRoutePort } from './settings/routes.ts';
import type { UpdateRoutePort } from './update/contracts.ts';
import { update } from './update/routes.ts';
import { packaging } from './packaging/routes.ts';
import type { PackagingRoutePort } from './packaging/contracts.ts';
import { rebuild } from './rebuild/routes.ts';
import type { RebuildRoutePort } from './rebuild/contracts.ts';
import { plugins, type PluginRoutePort } from './plugins/routes.ts';
import { run } from './run/routes.ts';
import type { RunRoutePorts } from './run/contracts.ts';

import { platform, type PanelStatusPort } from './platform/routes.ts';

export interface PanelFeaturePorts {
  platform: PanelStatusPort;
  debug: DebugRoutePorts;
  calibration: CalibrationRoutePorts;
  panelExtensions: PanelExtensionRoutePorts;
  browserPolicy: BrowserPolicyRoutePorts;
  navigation: NavigationRoutePorts;
  tools: ManagedToolsRoutePorts;
  workspace: WorkspaceRoutePorts;
  screenshots: ScreenshotRoutePort;
  jobs: JobsRoutePort;
  hands: HandsApiPorts;
  projects: ProjectRoutePort;
  settings: SettingsRoutePort;
  update: UpdateRoutePort;
  packaging: PackagingRoutePort;
  rebuild: RebuildRoutePort;
  plugins: PluginRoutePort;
  run: RunRoutePorts;
}

export const panelFeatures = { platform, debug, calibration, panelExtensions, browserPolicy, navigation, tools, workspace,
  screenshots: { id: 'screenshots', routes: screenshotRoutes }, jobs,
  hands: { id: 'hands', routes: handsApiRoutes }, projects, settings, update, packaging, rebuild, plugins, run };

export function createPanelRoutes(ports: PanelFeaturePorts): Route[] {
  return [
    ...panelFeatures.platform.routes(ports.platform),
    ...panelFeatures.debug.routes(ports.debug),
    ...panelFeatures.calibration.routes(ports.calibration),
    ...panelFeatures.panelExtensions.routes(ports.panelExtensions),
    ...panelFeatures.browserPolicy.routes(ports.browserPolicy),
    ...panelFeatures.navigation.routes(ports.navigation),
    ...panelFeatures.tools.routes(ports.tools),
    ...panelFeatures.workspace.routes(ports.workspace),
    ...panelFeatures.screenshots.routes(ports.screenshots),
    ...panelFeatures.jobs.routes(ports.jobs),
    ...panelFeatures.hands.routes(ports.hands),
    ...panelFeatures.projects.routes(ports.projects),
    ...panelFeatures.settings.routes(ports.settings),
    ...panelFeatures.update.routes(ports.update),
    ...panelFeatures.packaging.routes(ports.packaging),
    ...panelFeatures.rebuild.routes(ports.rebuild),
    ...panelFeatures.plugins.routes(ports.plugins),
    ...panelFeatures.run.routes(ports.run),
  ];
}
