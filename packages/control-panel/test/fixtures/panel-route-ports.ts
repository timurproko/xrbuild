import assert from 'node:assert/strict';
import type { PanelFeaturePorts } from '../../src/features/index.ts';
import type { PluginRoutePort } from '../../src/features/plugins/routes.ts';
import type { RunRoutePorts } from '../../src/features/run/contracts.ts';

/** The run table reads its ports only inside handlers, so building it captures them without using them. */
function unusedRunPort(): RunRoutePorts {
  const failing = (): never => assert.fail('route inventory and policy tests must not invoke feature ports');
  return new Proxy({}, { get: failing }) as RunRoutePorts;
}

const unused = async () => assert.fail('route inventory and policy tests must not invoke feature ports');

/**
 * A plugin port for building the table without starting services. Table construction captures `services` without using
 * it; reading a service member or calling another port method fails the test.
 */
function unusedPluginPort(): PluginRoutePort {
  const failing = (): never => assert.fail('route inventory and policy tests must not invoke feature ports');
  const services = new Proxy({}, { get: failing });
  return new Proxy({}, { get: (_target, name) => name === 'services' ? services : failing }) as PluginRoutePort;
}

export function testPanelFeaturePorts(): PanelFeaturePorts {
  return {
    platform: { freshness: unused, pluginRestartNeeded: unused, instanceId: unused, updateActivation: unused, updateQueued: unused },
    debug: { status: unused, topics: unused, tests: unused, session: unused, overlay: unused, tools: unused },
    calibration: { status: unused, handle: unused },
    panelExtensions: { handle: unused },
    browserPolicy: { openPolicy: unused, status: unused, allow: unused, disallow: unused },
    navigation: { managedTools: { navigation: unused }, debugTools: { available: unused }, developerMode: false },
    tools: { status: unused, retry: unused },
    workspace: {
      info: unused, monitors: unused, openFolder: unused, create: unused, createProject: unused, createManifest: unused,
      platformSlots: unused, updatePlatformSlots: unused, updateLayout: unused, portablePresets: unused,
    },
    projects: {
      list: unused, detail: unused, resolve: unused, refuseIfBusy: unused, assertProjectIdle: unused, prepareProject: unused, openInShell: unused,
      getPackagers: () => assert.fail('route inventory and policy tests must not invoke feature ports'), projectCatalog: unused,
      copyProject: unused, duplicateProject: unused, saveManifest: unused, readIcon: unused, saveIcon: unused, deleteIcon: unused,
      projectsChanged: unused, log: unused, deleteProject: unused, moveProject: unused, migrateRuntime: unused, handTimeline: unused,
      reviewCache: unused, cleanupCache: unused, route: unused, launchRun: unused,
    },
    rebuild: {
      backgroundRebuildState: unused, setBackgroundRebuild: unused, retryBackgroundRebuild: unused, hostRebuildRefusal: unused,
      hostRebuild: unused, desktopCheck: unused, setupDesktop: unused, hostStatus: unused,
    },
    plugins: unusedPluginPort(),
    run: unusedRunPort(),
  };
}
