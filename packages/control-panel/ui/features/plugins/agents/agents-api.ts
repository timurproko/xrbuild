// The Settings > Agents page's requests to the Agents plugin, over the panel-extension route. A key travels only in a
// request body: never in a URL, a header, storage or a log, and the dialog drops it as soon as the request is sent.
import type { AgentsAnswer } from '../../../../../src/agents-contract.ts';

export async function agentsRequest(owner: string, action: string, method: 'GET' | 'POST', body?: unknown, signal?: AbortSignal): Promise<AgentsAnswer> {
  const response = await fetch(`/api/panel-extensions/${encodeURIComponent(owner)}/${action}`, {
    method, signal, cache: 'no-store',
    ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) } : {}),
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON: reported below */ }
  if (!response.ok) throw new Error(typeof data?.error === 'string' && data.error ? data.error : `The Agents plugin answered ${response.status}`);
  return data as AgentsAnswer;
}
