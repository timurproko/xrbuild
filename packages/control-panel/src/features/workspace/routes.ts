import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface WorkspacePorts {
  info(): Promise<unknown>;
  monitors(): Promise<unknown>;
  openFolder(): Promise<unknown>;
  create(): Promise<unknown>;
  createProject(): Promise<unknown>;
  createManifest(): Promise<unknown>;
  platformSlots(): Promise<unknown>;
  updatePlatformSlots(): Promise<unknown>;
  updateLayout(): Promise<unknown>;
  portablePresets(): Promise<unknown>;
}

export const workspace: PanelFeature = { id: 'workspace', routes: [
  route<WorkspacePorts>('GET', 'workspace', 'workspace', 'independent', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.info() } : undefined),
  route<WorkspacePorts>('GET', 'monitors', 'workspace', 'independent', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.monitors() } : undefined),
  route<WorkspacePorts>('POST', 'workspace/open-folder', 'workspace', 'independent', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.openFolder() } : undefined),
  route<WorkspacePorts>('POST', 'workspace/create', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.create() } : undefined),
  route<WorkspacePorts>('POST', 'projects/new', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.createProject() } : undefined),
  route<WorkspacePorts>('POST', 'projects/create', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.createManifest() } : undefined),
  route<WorkspacePorts>('GET', 'layout/platform-slots', 'workspace', 'wait', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.platformSlots() } : undefined),
  route<WorkspacePorts>('PATCH', 'layout/platform-slots', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.updatePlatformSlots() } : undefined),
  route<WorkspacePorts>('PUT', 'layout', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.updateLayout() } : undefined),
  route<WorkspacePorts>('PUT', 'portable-presets', 'workspace', 'sync', false, async (_context, workspace) => workspace ? { status: 200, body: await workspace.portablePresets() } : undefined),
] };
