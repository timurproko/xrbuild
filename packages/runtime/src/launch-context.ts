import { launchParameters, compatibleLaunchUrl } from './launch-parameters.ts';
import { isCursorStyle } from './cursor-style.ts';
const params = (url: URL) => launchParameters(url.searchParams);
export type CameraProjection = 'perspective' | 'orthographic';

export interface AppLaunchContext {
  returnUrl: string;
  projection?: CameraProjection;
}

export interface LaunchLocationLike {
  href?: string;
  protocol?: string;
  host?: string;
  hostname?: string;
  pathname?: string;
  search?: string;
}

const HTTP = new Set(['http:', 'https:']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const PREVIEW_TOKEN = /^[a-zA-Z0-9-]{16,80}$/;

function copyPreviewScope(launch: URL, target: URL): void {
  params(launch).delete('app-preview-route');
  params(launch).delete('app-preview-token');
  params(launch).delete('app-preview-panel');
  if (!LOOPBACK.has(launch.hostname.toLowerCase()) || !LOOPBACK.has(target.hostname.toLowerCase())) return;
  const route = params(target).get('app-preview-route');
  if (!route?.startsWith('/preview/')) return;
  params(launch).set('app-preview-route', route.endsWith('/') ? route : `${route}/`);
  const token = params(target).get('app-preview-token');
  if (token && PREVIEW_TOKEN.test(token)) params(launch).set('app-preview-token', token);
  try {
    const panel = new URL(params(target).get('app-preview-panel') ?? '');
    if (panel.protocol === 'http:' && LOOPBACK.has(panel.hostname.toLowerCase())) params(launch).set('app-preview-panel', panel.origin);
  } catch { /* no bounded panel origin */ }
}

function pageUrl(location?: LaunchLocationLike, search?: string): URL | null {
  try {
    if (location?.href) {
      const url = new URL(location.href);
      if (search !== undefined) url.search = search;
      return url;
    }
    const protocol = location?.protocol ?? 'http:';
    const hostname = location?.hostname;
    if (!location?.host && !hostname) return null;
    const host = location?.host ?? (hostname!.includes(':') && !hostname!.startsWith('[') ? `[${hostname}]` : hostname!);
    return new URL(`${protocol}//${host}${location?.pathname ?? '/'}${search ?? location?.search ?? ''}`);
  } catch {
    return null;
  }
}

/** The origin the native host serves its launcher from. */
const NATIVE_APP_ORIGIN = 'https://app.local';

/**
 * Security: a launch link is untrusted input, so the return address must be a launcher this page can trust:
 * its own origin, a loopback development server, or the native host. Anything else would be an open redirect.
 */
function trustedReturnOrigin(target: URL, page: URL): boolean {
  if (!HTTP.has(target.protocol)) return false;
  if (target.origin === page.origin || target.origin === NATIVE_APP_ORIGIN) return true;
  return target.protocol === 'http:' && LOOPBACK.has(target.hostname.toLowerCase());
}

function nativeRootMatches(root: URL, panelOrigin: string, allowDev: boolean): boolean {
  const source = params(root).get('app-hand'), panel = params(root).get('app-panel');
  if (root.href.length > 8192 || !panel || !['native', 'off'].includes(source ?? '')) return false;
  const local = new URL(panel);
  if (local.origin !== panelOrigin || local.protocol !== 'http:' || !LOOPBACK.has(local.hostname.toLowerCase()) || !local.port
    || local.username || local.password || local.pathname !== '/' || local.search || local.hash) return false;
  return root.origin === NATIVE_APP_ORIGIN || allowDev && HTTP.has(root.protocol) && LOOPBACK.has(root.hostname.toLowerCase())
    && !params(root).has('app-launch') && !params(root).has('app-preview-token');
}
/** Validates native Launcher metadata for a local document, not permission to start capture or mutate state.
 * Dev roots require an active native run; return-chain traversal supports previously built SDK callers.
 */
export function isNativeLauncherDocument(href: string, panelOrigin: string, nativeDevActive = false): boolean {
  try {
    let page = new URL(href);
    if (page.origin !== panelOrigin || !page.pathname.startsWith('/preview/')) return false;
    const root = params(page).get('app-native-root');
    if (root !== null) {
      if (root.length > 8192 || !(appLaunchContext(page.href) || params(page).get('app-resume') === '1')) return false;
      return nativeRootMatches(new URL(root), panelOrigin, nativeDevActive);
    }
    for (let depth = 0; depth < 8; depth++) {
      const context = appLaunchContext(page.href);
      if (!context) return false;
      const parent = new URL(context.returnUrl);
      if (nativeRootMatches(parent, panelOrigin, nativeDevActive)) return true;
      if (parent.origin !== panelOrigin) return false;
      page = parent;
    }
  } catch { /* Invalid or foreign launch context is not a native hand-off. */ }
  return false;
}

/** Reads the bounded, versioned context attached by an App runtime launcher. */
export function appLaunchContext(href = typeof location === 'undefined' ? '' : location.href): AppLaunchContext | null {
  try {
    const page = new URL(href);
    if (params(page).get('app-launch') !== '1') return null;
    const legacy = !page.searchParams.has('app-launch');
    const rawReturn = legacy ? params(page).getLegacy('app-return') : params(page).get('app-return');
    if (!rawReturn) return null;
    const target = new URL(rawReturn, page);
    if (!trustedReturnOrigin(target, page)) return null;
    const value = legacy ? params(page).getLegacy('app-camera') : params(page).get('app-camera');
    const projection = value === 'perspective' || value === 'orthographic' ? value : undefined;
    return { returnUrl: target.href, ...(projection ? { projection } : {}) };
  } catch {
    return null;
  }
}

export function appLaunchContextFromLocation(search: string, location?: LaunchLocationLike): AppLaunchContext | null {
  const page = pageUrl(location, search);
  return page ? appLaunchContext(page.href) : null;
}

/** Reads projection carried by a destination returning to its launcher, without creating another return control. */
export function appResumeProjectionFromLocation(search: string, location?: LaunchLocationLike): CameraProjection | null {
  const page = pageUrl(location, search);
  if (!page || params(page).get('app-resume') !== '1') return null;
  // A retained older destination updates only the historical return fields.
  const value = params(page).getLegacy('app-resume') === '1' ? params(page).getLegacy('app-camera') ?? params(page).get('app-camera') : params(page).get('app-camera');
  return value === 'perspective' || value === 'orthographic' ? value : null;
}

/** Adds the destination's current projection to a bounded launcher return URL. */
export function appResumeUrl(returnHref: string | URL, projection: CameraProjection): string {
  const target = new URL(returnHref);
  if (!HTTP.has(target.protocol)) throw new Error('launcher return URL must use HTTP(S)');
  params(target).delete('app-launch');
  params(target).delete('app-return');
  params(target).set('app-resume', '1');
  params(target).set('app-camera', projection);
  return compatibleLaunchUrl(target).href;
}

/** Applies one provider-neutral launcher context. Legacy bounded fields remain for older managed app bundles. */
export function appLaunchUrl(launchHref: string | URL, context: AppLaunchContext): string {
  const launch = new URL(launchHref);
  const target = new URL(context.returnUrl, launch);
  if (!HTTP.has(target.protocol)) throw new Error('launcher return URL must use HTTP(S)');
  params(launch).set('app-launch', '1');
  params(launch).set('app-return', target.href);
  copyPreviewScope(launch, target);
  params(launch).delete('app-native-root');
  params(launch).delete('app-hand-profile-run');
  try {
    const root = new URL(params(target).get('app-native-root') ?? target.href);
    const panel = new URL(params(root).get('app-panel') ?? '');
    if (launch.origin === panel.origin && launch.pathname.startsWith('/preview/') && root.href.length <= 8192
      && nativeRootMatches(root, panel.origin, true)) {
      params(launch).set('app-native-root', root.href);
      const runId = params(root).get('app-hand-profile-run');
      if (runId && PREVIEW_TOKEN.test(runId)) params(launch).set('app-hand-profile-run', runId);
    }
  } catch { /* Only same-panel previews receive the native execution marker. */ }
  for (const key of ['app-preview-session', 'app-preview-fullscreen', 'app-hand-project']) {
    params(launch).delete(key);
    if (params(launch).has('app-preview-token') && params(target).has(key)) params(launch).set(key, params(target).get(key)!);
  }
  const cursor = params(target).get('app-cursor');
  if (isCursorStyle(cursor)) params(launch).set('app-cursor', cursor);
  const hand = params(target).get('app-hand');
  if (!params(launch).has('app-hand') && (hand === 'off' || hand === 'native' || hand === 'webxr')) params(launch).set('app-hand', hand);
  const mouse = params(target).get('app-mouse');
  if (mouse === '0' || mouse === '1') params(launch).set('app-mouse', mouse);
  if (context.projection === 'perspective' || context.projection === 'orthographic') params(launch).set('app-camera', context.projection);
  else params(launch).delete('app-camera');
  return compatibleLaunchUrl(launch).href;
}
