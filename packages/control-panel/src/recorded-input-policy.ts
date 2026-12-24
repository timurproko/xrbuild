// Pure CORE policy resolution, not authority. Only the authenticated owned-native lane may use its result.
import { appLaunchContext } from '@app/runtime/core';
import { launchParameters } from './launch-aliases.ts';
import type { ManagedInputRoute } from './managed-recorded-input.ts';
export interface NativeInputChildPolicy { prefix: string; generations: boolean; appId: string; label: string; enabledKinds: string[] }
export function nativeInputKinds(inputs: readonly string[], nativeHands?: boolean): string[] {
  return [...(inputs.includes('mouse') ? ['mouse'] : []), ...(inputs.includes('keyboard') ? ['keyboard'] : []), ...((nativeHands ?? inputs.includes('hand')) ? ['hands'] : [])];
}
function rootKey(href: string) {
  const url = new URL(href), p = launchParameters(url.searchParams);
  for (const name of ['app-launch', 'app-return', 'app-resume', 'app-camera']) p.delete(name);
  url.hash = ''; // in-app location is not input policy; a real fresh native context is still required
  url.searchParams.sort(); return url.href;
}
/** Exact current URL is approved, but identity/policy comes from core's root/catalog, never query claims. */
export function nativeInputDocumentPolicy(href: string, root: ManagedInputRoute, panelOrigin: string, children: readonly NativeInputChildPolicy[]): ManagedInputRoute | null {
  try {
    if (href.length > 8192) return null;
    const page = new URL(href);
    if (!['http:', 'https:'].includes(page.protocol) || page.username || page.password) return null;
    const isRoot = (value: string) => value.length <= 8192 && rootKey(value) === rootKey(root.url);
    if (isRoot(page.href)) return { ...root, url: href };
    const childFor = (url: URL) => {
      if (url.origin !== panelOrigin) return undefined;
      return children.find(child => {
        if (!url.pathname.startsWith(child.prefix)) return false;
        const tail = url.pathname.slice(child.prefix.length);
        return tail === '' || tail === 'index.html' || child.generations && /^@r-[a-zA-Z0-9]{6}\/(?:index\.html)?$/.test(tail);
      });
    };
    const child = childFor(page); if (!child) return null;
    const p = launchParameters(page.searchParams), marker = p.get('app-native-root');
    if (marker !== null && !isRoot(marker)) return null;
    let bound = marker !== null && p.get('app-resume') === '1';
    let parent = page;
    for (let depth = 0; !bound && depth < 8; depth++) {
      const context = appLaunchContext(parent.href); if (!context) break;
      if (isRoot(context.returnUrl)) { bound = true; break; }
      parent = new URL(context.returnUrl); if (!childFor(parent)) break;
      const scope = launchParameters(parent.searchParams);
      const inherited = scope.get('app-native-root');
      if (inherited !== null && !isRoot(inherited)) break;
      if (inherited !== null && scope.get('app-resume') === '1') bound = true;
    }
    if (!bound) return null;
    return { url: href, appId: child.appId, surfaceId: 'native-main', label: child.label, enabledKinds: [...child.enabledKinds] };
  } catch { return null; }
}
