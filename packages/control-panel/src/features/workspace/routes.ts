import { defineFeature, type RouteContext } from '../../platform/routes.ts';

export interface WorkspaceRoutePorts {
  info(): Promise<unknown>;
  monitors(): Promise<unknown>;
  openFolder(): Promise<unknown>;
  create(): Promise<unknown>;
  createProject(context: RouteContext): Promise<unknown>;
  createManifest(context: RouteContext): Promise<unknown>;
  platformSlots(): Promise<unknown>;
  updatePlatformSlots(context: RouteContext): Promise<unknown>;
  updateLayout(context: RouteContext): Promise<unknown>;
  portablePresets(context: RouteContext): Promise<unknown>;
}

export const workspace = defineFeature<WorkspaceRoutePorts>('workspace', (workspace, route) => [
  route('GET', 'workspace', 'independent', false, async () => ({ status: 200, body: await workspace.info() })),
  route('GET', 'monitors', 'independent', false, async () => ({ status: 200, body: await workspace.monitors() })),
  route('POST', 'workspace/open-folder', 'independent', false, async () => ({ status: 200, body: await workspace.openFolder() })),
  route('POST', 'workspace/create', 'sync', false, async () => ({ status: 200, body: await workspace.create() })),
  route('POST', 'projects/new', 'sync', false, async context => ({ status: 200, body: await workspace.createProject(context) })),
  route('POST', 'projects/create', 'sync', false, async context => ({ status: 200, body: await workspace.createManifest(context) })),
  route('GET', 'layout/platform-slots', 'wait', false, async () => ({ status: 200, body: await workspace.platformSlots() })),
  // These settings writes read and write only panel and workspace files, never plugin files or loaded plugin services. A forced
  // plugin scan before them took 1 to 5 s on a real panel, and past its 10 s deadline on a busy PC it refused the save.
  route('PATCH', 'layout/platform-slots', 'independent', false, async context => ({ status: 200, body: await workspace.updatePlatformSlots(context) })),
  route('PUT', 'layout', 'independent', false, async context => ({ status: 200, body: await workspace.updateLayout(context) })),
  route('PUT', 'portable-presets', 'independent', false, async context => ({ status: 200, body: await workspace.portablePresets(context) })),
]);
