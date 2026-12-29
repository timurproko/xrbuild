import { HttpError } from '../../http.ts';
import { defineFeature } from '../../platform/routes.ts';

export interface ManagedToolsRoutePorts {
  status(id: string): Promise<{ state: string; error: string } | null>;
  retry(id: string): Promise<{ state: string; error: string } | null>;
}

export const tools = defineFeature<ManagedToolsRoutePorts>('tools', (managedTools, route) => [
  route('GET', 'tools/:tool/status', 'wait', false, async ({ params }) => {
    const status = await managedTools.status(params.tool!);
    if (!status) throw new HttpError(404, `no managed tool ${params.tool}`);
    return { status: 200, body: status };
  }),
  route('POST', 'tools/:tool/retry', 'sync', false, async ({ params }) => {
    const status = await managedTools.retry(params.tool!);
    if (!status) throw new HttpError(404, `no managed tool ${params.tool}`);
    return { status: 202, body: status };
  }),
]);
