// The Plugins > AI page's requests to the AI plugin, over the panel-extension route. A key travels only in a
// request body: never in a URL, a header, storage or a log, and the dialog drops it as soon as the request is sent.
import type { AgentsAnswer } from '../../../../src/agents-contract.ts';
import { ExtensionGap, extensionAnswered, extensionFailed, extensionResponseError } from '../../../shared/extension-availability.js';

// Availability metadata changed; no key, account or app settings cross page boundaries.
const changed = new Set<() => void>();
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('panel-ai-offers') : null;
const deliver = () => { for (const listener of changed) listener(); };
channel?.addEventListener('message', deliver);
export function onAgentsOfferChange(listener: () => void) { changed.add(listener); return () => { changed.delete(listener); }; }
export function announceAgentsOffers() { deliver(); channel?.postMessage(null); }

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
    if (owner === 'bundled:agents' && method === 'POST' && /^(?:key\/(?:save|remove|update)|provider\/(?:remove|update)|storage\/(?:sign-in|sign-out))$/.test(action) && data?.result?.ok !== false) announceAgentsOffers();
    return data as AgentsAnswer;
  } catch (error) { throw extensionFailed(owner, method, error); }
}
