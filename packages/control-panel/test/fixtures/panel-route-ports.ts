import assert from 'node:assert/strict';
import type { PanelFeaturePorts } from '../../src/features/index.ts';

const unused = async () => assert.fail('route inventory and policy tests must not invoke feature ports');

export function testPanelFeaturePorts(): PanelFeaturePorts {
  return {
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
      reviewCache: unused, cleanupCache: unused, route: unused,
    },
    rebuild: {
      backgroundRebuildState: unused, setBackgroundRebuild: unused, retryBackgroundRebuild: unused, hostRebuildRefusal: unused,
      hostRebuild: unused, desktopCheck: unused, setupDesktop: unused, hostStatus: unused,
    },
  };
}
