import { pathToFileURL } from 'node:url';
import { createAgents, Refusal } from './src/service.mjs';
import { windowsCredentialBackend } from './src/stores/credential-manager.mjs';
import { CallError } from './src/http.mjs';

/** `context.agentsTesting` lets tests replace the credential backend, the network and the clock; nothing else reads it. */
export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Agents needs panel extension version 1');
  let credentials = context.agentsTesting?.credentials ?? null, credentialsProblem = '';
  if (!credentials) { try { credentials = windowsCredentialBackend(); } catch (error) { credentialsProblem = error.message; } }
  const service = await createAgents({ workspace: context.workspace, pluginId: context.plugin.id, credentials, credentialsProblem, ...context.agentsTesting?.service });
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
