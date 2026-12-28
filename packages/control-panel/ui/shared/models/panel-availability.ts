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

export function isPanelUnavailable(error: unknown): boolean {
  const e = error as { status?: number; message?: unknown } | null | undefined;
  return isPanelNetworkError(error) || e?.status === 503 || /panel is (?:restarting|still being prepared)/i.test(String(e?.message ?? ''));
}
