import { appLaunchContextFromLocation, appResumeProjectionFromLocation, type CameraProjection, type LaunchLocationLike } from './launch-context.ts';

interface BroadcastChannelLike {
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

export const PREVIEW_PROJECTION_CHANNEL = 'app-preview-projection';

export function panelPreviewRoute(location = (globalThis as { location?: LaunchLocationLike }).location): string | null {
  const hostname = location?.hostname?.toLowerCase() ?? '';
  const pathname = location?.pathname ?? '';
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname)) return null;
  const explicit = new URLSearchParams(location?.search ?? '').get('app-preview-route');
  const route = explicit?.startsWith('/preview/') ? explicit : pathname.startsWith('/preview/') ? pathname : null;
  return route ? (route.endsWith('/') ? route : `${route}/`) : null;
}

export function cameraProjectionFromLaunch(
  search = (globalThis as { location?: LaunchLocationLike }).location?.search ?? '',
  location = (globalThis as { location?: LaunchLocationLike }).location,
): CameraProjection | null {
  const launched = appLaunchContextFromLocation(search, location)?.projection;
  if (launched) return launched;
  const resumed = appResumeProjectionFromLocation(search, location);
  if (resumed) return resumed;
  if (!panelPreviewRoute(location)) return null;
  const value = new URLSearchParams(search).get('app-camera');
  return value === 'perspective' || value === 'orthographic' ? value : null;
}

/** Kept for source compatibility; projection is no longer compiled into an app build. */
export function cameraProjectionFromBuild(search?: string, location?: LaunchLocationLike): CameraProjection {
  return cameraProjectionFromLaunch(search, location) ?? 'perspective';
}

export function subscribePreviewProjection(fn: (projection: CameraProjection) => void): () => void {
  const route = panelPreviewRoute();
  if (!route) return () => {};
  const apply = (data: unknown) => {
    const message = data as { route?: unknown; projection?: unknown } | null;
    if (message?.route === route && (message.projection === 'perspective' || message.projection === 'orthographic')) fn(message.projection);
  };
  const runtime = globalThis as typeof globalThis & { BroadcastChannel?: new (name: string) => BroadcastChannelLike };
  const params = new URLSearchParams(runtime.location?.search ?? '');
  const token = params.get('app-preview-token');
  const channels = runtime.BroadcastChannel ? [new runtime.BroadcastChannel(PREVIEW_PROJECTION_CHANNEL)] : [];
  for (const channel of channels) channel.onmessage = (event) => apply(event.data);
  let timer: ReturnType<typeof setTimeout> | null = null, disposed = false;
  try {
    const panel = new URL(params.get('app-preview-panel') ?? '');
    if (token && panel.protocol === 'http:' && ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(panel.hostname.toLowerCase())) {
      const poll = async () => {
        try {
          const endpoint = new URL('/api/preview/projection', panel);
          endpoint.searchParams.set('route', route);
          endpoint.searchParams.set('token', token);
          const response = await runtime.fetch(endpoint, { cache: 'no-store' });
          if (response.ok) apply(await response.json());
        } catch { /* the preview remains on its last projection while the panel is unavailable */ }
        if (!disposed) timer = setTimeout(poll, 250);
      };
      void poll();
    }
  } catch { /* no bounded panel projection endpoint */ }
  const onMessage = (event: MessageEvent) => {
    const message = event.data as { token?: unknown } | null;
    if (!token || message?.token !== token) return;
    try {
      const hostname = new URL(event.origin).hostname.toLowerCase();
      if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname)) return;
    } catch { return; }
    apply(event.data);
  };
  runtime.addEventListener?.('message', onMessage);
  return () => {
    disposed = true;
    if (timer !== null) clearTimeout(timer);
    for (const channel of channels) channel.close();
    runtime.removeEventListener?.('message', onMessage);
  };
}
