// The canonical app namespace and the historical query namespace are wire contracts, not public API names.
const legacyNamespace = 'xrb';
function legacyKey(key: string): string | null {
  return key.startsWith('app-') ? [legacyNamespace, key.slice(4)].join('-') : null;
}
export function launchParameterNames(key: string): string[] { const legacy = legacyKey(key); return legacy ? [key, legacy] : [key]; }
/** Canonical values win on disagreement, except input-off always wins. Managed writes/deletes update both versions. */
export function launchParameters(parameters: URLSearchParams) {
  return {
    get(key: string): string | null {
      const legacy = legacyKey(key), current = parameters.get(key), previous = legacy ? parameters.get(legacy) : null;
      if (key === 'app-hand' && (current === 'off' || previous === 'off')) return 'off';
      if (key === 'app-mouse' && (current === '0' || previous === '0')) return '0';
      return current ?? previous;
    },
    getLegacy(key: string): string | null { const legacy = legacyKey(key); return legacy ? parameters.get(legacy) : null; },
    has(key: string): boolean { const legacy = legacyKey(key); return parameters.has(key) || !!legacy && parameters.has(legacy); },
    set(key: string, value: string): void { parameters.set(key, value); const legacy = legacyKey(key); if (legacy) parameters.set(legacy, key === 'app-return' ? legacyReturnTarget(value) : value); },
    delete(key: string): void { parameters.delete(key); const legacy = legacyKey(key); if (legacy) parameters.delete(legacy); },
  };
}
const fields = ['launch', 'return', 'resume', 'camera', 'hand', 'mouse', 'cursor', 'cursor-scale', 'panel', 'project', 'hand-project', 'native-root', 'hand-profile-run', 'preview-token', 'preview-panel', 'preview-route', 'preview-session', 'preview-fullscreen', 'xr', 'icon', 'aa', 'render-scale', 'quality', 'ao', 'upscale', 'upscaler', 'backend', 'renderer'];
// A historical destination owns only historical return fields. Do not leave stale canonical
// projection/launch values in its return target when it updates or removes those fields.
function legacyReturnTarget(value: string, depth = 0): string {
  if (depth > 8 || value.length > 8192) return value;
  try {
    const url = new URL(value);
    for (const field of fields) {
      const key = `app-${field}`, previous = legacyKey(key)!, item = launchParameters(url.searchParams).get(key);
      if (item !== null) url.searchParams.set(previous, field === 'return' ? legacyReturnTarget(item, depth + 1) : item);
      url.searchParams.delete(key);
    }
    return url.href;
  } catch { return value; }
}
/** Core launch producers use this at the final boundary, including already-built/legacy destinations. */
export function compatibleLaunchUrl(value: string | URL): URL {
  const url = new URL(value), parameters = launchParameters(url.searchParams);
  for (const field of fields) { const key = `app-${field}`, value = parameters.get(key); if (value !== null) parameters.set(key, value); }
  return url;
}
