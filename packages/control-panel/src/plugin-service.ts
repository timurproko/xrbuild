import { pluginApiPath } from './plugin-api-location.ts';
import type { ResolvedPlugin } from './extension-catalog.ts';
import { readUserPluginConfig, type UserPluginConfig } from './plugin-config.ts';
import { isIssuedDevelopmentIdentityStore, type DevelopmentIdentityStoreRef } from './dev-identity-store.ts';

/** A notice for every open panel page (shown as a toast). The optional action can only open a panel link. */
export interface PanelToast { title: string; message?: string; tone?: 'info' | 'ok' | 'warn' | 'err'; id?: string; action?: { label: string; href: string } }
let notifier: ((toast: PanelToast) => void) | null = null;
/** The running panel registers how toasts reach its pages. */
export function setPanelNotifier(fn: ((toast: PanelToast) => void) | null): void { notifier = fn; }
/** Validates and sends a toast; malformed toasts are dropped. */
export function notifyPanel(toast: PanelToast & { actions?: unknown }): void {
  if (!notifier || !toast || typeof toast.title !== 'string' || !toast.title.trim()) return;
  const tone = ['info', 'ok', 'warn', 'err'].includes(toast.tone ?? '') ? toast.tone : 'info';
  const action = [toast.action, ...(Array.isArray(toast.actions) ? toast.actions : [])].find(a => typeof a?.label === 'string' && typeof a.href === 'string' && /^\/(?![\\/])[^\x00-\x1f]*$/.test(a.href));
  notifier({ title: toast.title.slice(0, 120), ...(typeof toast.message === 'string' ? { message: toast.message.slice(0, 400) } : {}), tone,
    ...(typeof toast.id === 'string' ? { id: toast.id.slice(0, 80) } : {}), ...(action ? { action: { label: action.label, href: action.href } } : {}) });
}

/** Factories receive the owning source and selected writable workspace, not process-global environment state. */
export interface PluginServiceContext {
  core?: string;
  pluginApi: string;
  workspace: string;
  plugin: ResolvedPlugin;
  config: UserPluginConfig | null;
  /** Completed installed public workspace, or null for packaged/source-only services. */
  runtimeRoot: string | null;
  /** Shows a toast on every open panel page, titled with the plugin's name unless the toast names itself. */
  toast(toast: PanelToast): void;
  /**
   * Present only in an authorized development launch: the core-issued development signing store. Signing providers
   * keep development identities there (never in the disposable sandbox) and refuse signing when it is unavailable.
   */
  developmentIdentityStore?: DevelopmentIdentityStoreRef;
}

let developmentIdentityStore: DevelopmentIdentityStoreRef | undefined;
/** Set once by the development panel process after issuing the reference; only a core-issued reference is accepted. */
export function useDevelopmentIdentityStore(ref: DevelopmentIdentityStoreRef | undefined): void {
  if (ref !== undefined && !isIssuedDevelopmentIdentityStore(ref)) throw new Error('Only a core-issued development identity store can be used');
  developmentIdentityStore = ref;
}
export async function pluginServiceContext(plugin: ResolvedPlugin, workspace: string, core?: string, runtimeRoot: string | null = null): Promise<PluginServiceContext> {
  return { core, pluginApi: pluginApiPath(core), workspace, toast: toast => notifyPanel({ ...toast, title: toast?.title || plugin.meta.title || plugin.id }), plugin: runtimeRoot && plugin.origin === 'bundled' ? { ...plugin, installRoot: runtimeRoot } : plugin, runtimeRoot, config: plugin.meta.config === undefined ? null : await readUserPluginConfig(workspace, plugin.id, plugin.meta.config, { create: false }),
    ...(developmentIdentityStore ? { developmentIdentityStore } : {}) };
}
