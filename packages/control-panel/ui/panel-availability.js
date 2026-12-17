// The same transport/session classification for core pages and published plugin hosts.
export class PanelNetworkError extends Error {
  constructor(method, path, cause) {
    super('Panel is not reachable.', { cause });
    this.name = 'PanelNetworkError';
    this.request = `${method} ${path}`;
  }
}

export function isPanelNetworkError(error) {
  return error instanceof PanelNetworkError || error instanceof TypeError && /^(?:failed to fetch|fetch failed|networkerror\b|load failed$)/i.test(error.message);
}

export function isPluginDiscoveryPending(error) {
  return error?.status === 503 && (error.data?.details?.code === 'plugin-discovery-pending' || /^Plugin discovery is still running\b/i.test(error.message));
}

export function isPanelUnavailable(error) {
  return isPanelNetworkError(error) || error?.status === 503 || /panel is (?:restarting|still being prepared)/i.test(String(error?.message ?? ''));
}
