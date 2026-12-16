import { APP_SETTINGS_PARAMETER, APP_SETTINGS_PAYLOAD_MAX, appSettingDeclarationErrors, appSettingValueErrors, decodeAppSettings, resolveAppSettings, type AppSetting, type AppSettingValue } from './app-settings.ts';
import { managedSettingsEndpoint } from './component-settings-client.ts';
import { pollManagedSettings } from './managed-settings-poll.ts';

type Listener = (value: AppSettingValue) => void;
export interface AppSettings {
  get(id: string): AppSettingValue | undefined;
  /** Subscribe to changes for this ID; call get first for its initial value. */
  onChange(id: string, listener: Listener): () => void;
}

/** Read app settings with or without a renderer; standalone clients must dispose on teardown. */
export function connectAppSettings(declaration: readonly AppSetting[] = [], options: {
  href?: string; stamped?: unknown; live?: boolean; fetch?: typeof fetch; intervalMs?: number;
} = {}): AppSettings & { dispose(): void } {
  const errors = appSettingDeclarationErrors(declaration);
  if (errors.length) throw new TypeError(`${errors[0].field}: ${errors[0].message}`);
  const settings = structuredClone(declaration);
  const href = options.href ?? (typeof location === 'undefined' ? '' : location.href);
  const scope = settings.length ? managedSettingsEndpoint(href, '/api/app-settings') : null;
  const launch = scope ? decodeAppSettings(new URL(href).searchParams.get(APP_SETTINGS_PARAMETER)) : undefined;
  const stamped = options.stamped ?? (globalThis as { __APP_SETTINGS__?: unknown }).__APP_SETTINGS__;
  const initial = resolveAppSettings(settings, launch, stamped);
  let current = initial, disposed = false;
  const listeners = new Map<string, Set<Listener>>();
  const stop = options.live === false ? null : pollManagedSettings({ ...options, endpoint: scope, maxLength: APP_SETTINGS_PAYLOAD_MAX, apply(value) {
    if (appSettingValueErrors(settings, value, 'appSettings', initial).length) return;
    const next = resolveAppSettings(settings, value, initial), previous = current;
    current = next;
    for (const [key, callbacks] of listeners) {
      if (next[key] === previous[key]) continue;
      for (const callback of [...callbacks]) {
        if (disposed || !callbacks.has(callback)) continue;
        try { callback(next[key]); } catch (error) { globalThis.reportError?.(error); }
      }
    }
  } });
  return {
    get: key => Object.hasOwn(current, key) ? current[key] : undefined,
    onChange(key, callback) {
      if (disposed || !Object.hasOwn(current, key)) return () => {};
      const callbacks = listeners.get(key) ?? new Set<Listener>();
      const subscription: Listener = value => callback(value);
      listeners.set(key, callbacks); callbacks.add(subscription);
      return () => { callbacks.delete(subscription); if (!callbacks.size && listeners.get(key) === callbacks) listeners.delete(key); };
    },
    dispose() { disposed = true; stop?.(); listeners.clear(); },
  };
}
