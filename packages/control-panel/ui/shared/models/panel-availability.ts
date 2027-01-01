// The same transport/session classification for core pages and published plugin hosts.
export class PanelNetworkError extends Error {
  readonly request: string;
  constructor(method: string, path: string, cause?: unknown) {
    super('Panel is not reachable.', { cause });
    this.name = 'PanelNetworkError';
    this.request = `${method} ${path}`;
  }
}

export function isPanelNetworkError(error: unknown): boolean {
  return error instanceof PanelNetworkError || error instanceof TypeError && /^(?:failed to fetch|fetch failed|networkerror\b|load failed$)/i.test(error.message);
}

export function isPluginDiscoveryPending(error: unknown): boolean {
  const e = error as { status?: number; data?: { details?: { code?: string } }; message?: string } | null | undefined;
  return e?.status === 503 && (e.data?.details?.code === 'plugin-discovery-pending' || /^Plugin discovery is still running\b/i.test(e.message ?? ''));
}

/**
 * What the panel's front answers a press it still held when XR Build restarted fully (panel-front.ts): the press never
 * reached a panel, so it was not started. That is not the panel being briefly away: the page says so.
 */
export const RESTART_UNDELIVERED_CODE = 'restart-undelivered';
export const RESTART_UNDELIVERED_MESSAGE = 'XR Build restarted before this action reached it, so it was not started. Try it again once XR Build is back.';

export function isRestartUndelivered(error: unknown): boolean {
  const e = error as { data?: { details?: { code?: string } }; message?: unknown } | null | undefined;
  return e?.data?.details?.code === RESTART_UNDELIVERED_CODE || e?.message === RESTART_UNDELIVERED_MESSAGE;
}

export function isPanelUnavailable(error: unknown): boolean {
  if (isRestartUndelivered(error)) return false;
  const e = error as { status?: number; message?: unknown } | null | undefined;
  return isPanelNetworkError(error) || e?.status === 503 || /panel is (?:restarting|still being prepared)/i.test(String(e?.message ?? ''));
}
