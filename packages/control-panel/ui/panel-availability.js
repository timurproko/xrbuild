// The same transport/session classification for core pages and published plugin hosts.
export function isPanelUnavailable(error) {
  return error instanceof TypeError && /fetch|network/i.test(error.message)
    || error?.status === 503 || /panel is (?:restarting|still being prepared)/i.test(String(error?.message ?? ''));
}
