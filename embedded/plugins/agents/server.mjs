import { pathToFileURL } from 'node:url';
import { createAgents, Refusal } from './src/service.mjs';
import { defaultCredentialBackend } from './src/stores/credential-manager.mjs';
import { CallError } from './src/http.mjs';

/**
 * Tests replace the credential backend, the network, the clock and Cloudflare's addresses through `context.agentsTesting`,
 * or, when a test starts the whole panel server and cannot reach the context, through `globalThis[Symbol.for('app.agents.testing')]`.
 * Both are read once, here, and nothing else reads them.
 */
export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('The AI plugin needs panel extension version 1');
  const testing = context.agentsTesting ?? globalThis[Symbol.for('app.agents.testing')];
  // An older live panel can discover this module before it can address per-app storage. Never migrate its data.
  if (!testing && typeof context.capabilities?.appAiStorageV1 !== 'function') throw new Error('Restart the panel to load the updated AI storage service');
  let credentials = testing?.credentials ?? null, credentialsProblem = '';
  if (!credentials) { try { credentials = defaultCredentialBackend(); } catch (error) { credentialsProblem = error.message; } }
  const service = await createAgents({ workspace: context.workspace, pluginId: context.plugin.id, credentials, credentialsProblem,
    appStorage: context.capabilities?.appAiStorageV1, ...testing?.service });
  context.signal?.addEventListener('abort', () => { void service.close(); }, { once: true });
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs'] },
    async request(action, method, body) {
      try { return await service.request(action, method, body); }
      catch (error) {
        if (error instanceof Refusal || error instanceof CallError) throw new api.PanelExtensionError(error.message, error.status);
        throw error;
      }
    },
    busy: () => service.busy(),
    close: () => service.close(),
    agents: service.agents,
  };
}
