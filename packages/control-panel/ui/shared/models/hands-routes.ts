// Retired product routes are tombstones, not aliases or managed-tool destinations.
export function isRetiredHandsPath(pathname: string): boolean {
  return ['/hands-diagnostics', '/hand-tracking'].some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
export function isRetiredHandsTool(tool: unknown): boolean {
  const candidate = typeof tool === 'object' && tool !== null ? tool as { route?: unknown; url?: unknown } : null;
  if (typeof candidate?.route === 'string' && isRetiredHandsPath(candidate.route)) return true;
  try { return typeof candidate?.url === 'string' && isRetiredHandsPath(new URL(candidate.url).pathname); } catch { return false; }
}
