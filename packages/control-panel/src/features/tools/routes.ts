import { HttpError } from '../../http.ts';
import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface ManagedToolsPorts {
  status(id: string): Promise<{ state: string; error: string } | null>;
  retry(id: string): Promise<{ state: string; error: string } | null>;
}

export const tools: PanelFeature = { id: 'tools', routes: [
  route<ManagedToolsPorts>('GET', 'tools/:tool/status', 'tools', 'wait', false, async ({ params }, managedTools) => {
    if (!managedTools) return undefined;
    const status = await managedTools.status(params.tool!);
    if (!status) throw new HttpError(404, `no managed tool ${params.tool}`);
    return { status: 200, body: status };
  }),
  route<ManagedToolsPorts>('POST', 'tools/:tool/retry', 'tools', 'sync', false, async ({ params }, managedTools) => {
    if (!managedTools) return undefined;
    const status = await managedTools.retry(params.tool!);
    if (!status) throw new HttpError(404, `no managed tool ${params.tool}`);
    return { status: 202, body: status };
  }),
] };
