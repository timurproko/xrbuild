// A page's side of the app's Run settings, for tests that start something through the server: read the view, then act with its receipt.
import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO } from '../src/env.ts';
import { composeDebugLayouts } from '../src/debug-layouts.ts';
import type { DebugTools } from '../src/debug-tools.ts';

/**
 * Stores the built-in Debug layouts under their old names, as a workspace from before ids were issued has them: `performance`,
 * `cameras`, `everything`, then `more`.
 */
export async function storeDebugLayouts(workspace: string, more: object[] = []): Promise<void> {
  const { defaultPresets } = await import(new URL(`file:///${path.join(REPO, 'embedded/plugins/debug/browser/presets.mjs').replaceAll('\\', '/')}`).href), document = defaultPresets(), file = path.join(workspace, 'config/plugins/debug/presets.json');
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify({ ...document, version: 1, presets: [...document.presets, ...more] }));
}
/** The body of a Publish, Build or Export request with the app's current receipt; any other request's body as it is. */
export async function withReceipt(origin: string, method: string, route: string, body?: object): Promise<object | undefined> {
  const app = method === 'POST' ? /^\/api\/projects\/[^/]+(?=\/(?:publish|package|export-source)$)/.exec(route)?.[0] : undefined;
  if (!app) return body;
  // Build and Export package the Build platform's values, so their receipt comes from the Build view, not Run's.
  const response = await fetch(new URL(`${app}/portable-run${/\/(?:package|export-source)$/.test(route) ? '/build' : ''}`, origin));
  return { receipt: response.ok ? (await response.json() as any).receipt : { platform: 'desktop', revision: '0'.repeat(64) }, ...body };
}
/** Stored Debug layouts as a package takes them: admitted once, with the files they need offline. */
export async function debugPackage(tools: DebugTools, layoutIds: string[]) {
  const state = (await tools.operationState())!, preset = composeDebugLayouts(state.layouts.filter(layout => layoutIds.includes(layout.id)), state.overlay);
  return preset ? tools.portableConfig(state, preset) : undefined;
}
export interface RunReply { status: number; json: any }
/** In a page: the app's saved Run settings have been read, so a press shows and saves at once. */
export const runSettingsRead = (id: string) => `performance.getEntriesByType('resource').some(e => e.name.endsWith('/projects/${encodeURIComponent(id)}/portable-run') && e.responseEnd > 0)`;
export function runSettingsClient(url: string) {
  const origin = new URL(url).origin;
  const request = async (method: string, route: string, body?: unknown): Promise<RunReply> => {
    const response = await fetch(new URL(route, origin), { method, headers: { origin, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, json: await response.json() };
  };
  const at = (id: string, rest: string) => `/api/projects/${encodeURIComponent(id)}/${rest}`;
  const ok = async (method: string, route: string, body?: unknown) => { const reply = await request(method, route, body); if (reply.status !== 200) throw new Error(`${method} ${route}: ${reply.status} ${JSON.stringify(reply.json)}`); return reply.json; };
  const view = (id: string) => ok('GET', at(id, 'portable-run'));
  /** The Build side's view: Build and Export package this platform's values, and its receipt admits them. */
  const buildView = (id: string) => ok('GET', at(id, 'portable-run/build'));
  return {
    request, view, buildView,
    /** Run, preview, publish, package or export with the current receipt. */
    act: async (id: string, action: string, body: object = {}): Promise<RunReply> => {
      const current = await request('GET', at(id, /^(?:package|export-source)$/.test(action) ? 'portable-run/build' : 'portable-run'));
      return current.status === 200 ? request('POST', at(id, action), { receipt: current.json.receipt, ...body }) : current;
    },
    /** Replace the app's whole saved choice on its current platform. */
    choose: async (id: string, values: object) => { const { platform, workingRevision } = await view(id); return ok('PUT', at(id, 'portable-run'), { action: 'write', platform, revision: workingRevision, values }); },
    /** The named presets of the app's current platform, in menu order. */
    presets: async (id: string) => (await view(id)).presets as Array<{ id: string; name: string; values: any }>,
    /** Adds a preset to any platform's list; `id` is an app to read the library's revision through. */
    addPreset: async (id: string, platform: string, name: string, values: object): Promise<string> => {
      const { libraryRevision: revision } = await view(id);
      return (await ok('PUT', '/api/portable-presets', { platform, revision, edit: { action: 'add', name, values } })).createdId;
    },
    platform: async (id: string, platform: string) => ok('PUT', at(id, 'active-run-slot'), { platform, revision: (await view(id)).slotRevision }),
    overlay: async (id: string, enabled: boolean) => ok('PUT', at(id, 'portable-run/overlay'), { enabled, revision: (await view(id)).workingRevision }),
  };
}
/**
 * A page expression for the Run preset the Settings header menu shows checked (its row id), or `custom` when the icon
 * marks Custom values; it opens the menu to read the row and closes it again.
 */
export const checkedRunPreset = () => `(async () => { const slot = document.querySelector('.component-settings-card .run-presets'), button = slot?.querySelector('[data-presets-button]');
  if (!button) return null; if (button.classList.contains('ds-presets-custom')) return 'custom';
  const open = button.getAttribute('aria-expanded') === 'true'; if (!open) button.click();
  for (let i = 0; i < 40 && !slot.querySelector('[data-preset-id]'); i++) await new Promise(r => setTimeout(r, 25));
  const id = slot.querySelector('[data-preset-id][aria-checked="true"]')?.dataset.presetId ?? null;
  if (!open) button.click(); return id; })()`;
