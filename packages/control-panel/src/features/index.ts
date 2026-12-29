import type { Route } from '../platform/routes.ts';
import { debug, type DebugRoutePorts } from './debug/routes.ts';
import { calibration, type CalibrationRoutePorts } from './calibration/routes.ts';
import { panelExtensions, type PanelExtensionRoutePorts } from './panel-extensions/routes.ts';
import { browserPolicy, type BrowserPolicyRoutePorts } from './browser-policy/routes.ts';
import { navigation, type NavigationRoutePorts } from './navigation/routes.ts';
import { tools, type ManagedToolsRoutePorts } from './tools/routes.ts';
import { workspace, type WorkspaceRoutePorts } from './workspace/routes.ts';
import { screenshots } from './screenshots/index.ts';
import type { ScreenshotService } from './screenshots/service.ts';

export interface PanelFeaturePorts {
  debug: DebugRoutePorts;
  calibration: CalibrationRoutePorts;
  panelExtensions: PanelExtensionRoutePorts;
  browserPolicy: BrowserPolicyRoutePorts;
  navigation: NavigationRoutePorts;
  tools: ManagedToolsRoutePorts;
  workspace: WorkspaceRoutePorts;
  screenshots: ScreenshotService;
}

export const panelFeatures = { debug, calibration, panelExtensions, browserPolicy, navigation, tools, workspace, screenshots };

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
  ];
}
