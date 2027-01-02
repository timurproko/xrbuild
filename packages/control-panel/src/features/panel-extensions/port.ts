import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PanelExtensionRoutePorts } from './routes.ts';

/** What the extension routes take from the panel: the loaded extensions and whether plugin services are in use. */
export interface PanelExtensionsPanelHost {
  readonly extensions: {
    readonly hasReconciled: boolean;
    handle(req: IncomingMessage, res: ServerResponse, options: { reconcile: boolean; updateRestartPending: boolean }): Promise<boolean>;
  };
  readsUseLoadedServices(): boolean;
  readonly pendingUpdateActivation: unknown;
  readonly warmRestartFailure: string | null;
}

export function createPanelExtensionsPort(panel: PanelExtensionsPanelHost): PanelExtensionRoutePorts {
  return {
    handle: ({ method, req, res }) => {
      const read = method === 'GET' || method === 'HEAD';
      // A read during a job skips re-reading extension declarations: that catalog work can wait on a slow disk too,
      // except the first: with nothing reconciled yet, skipping answers an empty list for as long as the job runs.
      return panel.extensions.handle(req, res, { reconcile: !read || !panel.readsUseLoadedServices() || !panel.extensions.hasReconciled,
        updateRestartPending: !!panel.pendingUpdateActivation && !panel.warmRestartFailure });
    },
  };
}
