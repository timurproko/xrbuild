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
  route('PATCH', 'layout/platform-slots', 'sync', false, async context => ({ status: 200, body: await workspace.updatePlatformSlots(context) })),
  route('PUT', 'layout', 'sync', false, async context => ({ status: 200, body: await workspace.updateLayout(context) })),
  route('PUT', 'portable-presets', 'sync', false, async context => ({ status: 200, body: await workspace.portablePresets(context) })),
]);
