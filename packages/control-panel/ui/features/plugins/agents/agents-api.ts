// The Plugins > AI page's requests to the AI plugin, over the panel-extension route. A key travels only in a
// request body: never in a URL, a header, storage or a log, and the dialog drops it as soon as the request is sent.
import type { AgentsAnswer } from '../../../../src/agents-contract.ts';
import { ExtensionGap, extensionAnswered, extensionFailed, extensionResponseError } from '../../../shared/extension-availability.js';

export async function agentsRequest(owner: string, action: string, method: 'GET' | 'POST', body?: unknown, signal?: AbortSignal): Promise<AgentsAnswer> {
  try {
    const response = await fetch(`/api/panel-extensions/${encodeURIComponent(owner)}/${action}`, {
      method, signal, cache: 'no-store',
      ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) } : {}),
    });
    const data = await response.json().catch(error => { if (response.ok) throw error; return null; });
    const error = response.ok ? null : extensionResponseError(method, response.status, data);
    if (!(error instanceof ExtensionGap)) extensionAnswered(owner);
    if (error) throw error;
    return data as AgentsAnswer;
  } catch (error) { throw extensionFailed(owner, method, error); }
}
