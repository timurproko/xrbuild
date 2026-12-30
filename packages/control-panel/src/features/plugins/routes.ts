import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { log } from '../../env.ts';
import { DEBUG_EXPORT } from '../../debug-tools.ts';
import { declaredCapabilities, type RunRegistry } from '../../run-declarations.ts';
import { handRegistry } from '../../hand-providers.ts';
import { readHandPreset, readHandPresetsState } from '../../hands-presets-state.ts';
import { handAvailabilityByPlatform } from '../../../ui/shared/models/hand-availability.ts';
import { cleanWorkingCache, reviewWorkingCache } from '../../cache-maintenance.ts';
import { embeddedServiceRuntime } from '../../service-artifacts.ts';
import { effectiveSettings, pluginIcon, storedSettings, updatePluginPrefs } from '../../plugin-manager.ts';
import { PluginConfigConflict, PluginConfigInvalid, readUserPluginConfigState, writeUserPluginConfigAtCommit } from '../../plugin-config.ts';
import { disabledPluginReferences, pluginByReference, pluginEnabled, pluginOwnsPath, pluginPreferenceValues, resolvePluginCatalog, type PluginCatalog } from '../../extension-catalog.ts';
import { platformsFor } from '../../packagers.ts';
import { importPluginSample, ProjectRefused } from '../../workspace.ts';
import { assertWritablePath } from '../../project-access.ts';
import { PROJECTS } from '../../projects.ts';
import type { Job } from '../../jobs.ts';
import { defineFeature } from '../../platform/routes.ts';
import type { EventBus } from '../../platform/events.ts';
import type { PluginServices } from './service.ts';
import type { NativeProviders } from './contracts.ts';

const jobSummary = (job: Job) => ({ ...job, lines: undefined });

/** The panel's seams the plugin routes reach besides the plugin service cycle itself. */
export interface PluginRoutePort {
  readonly repo: string;
  readonly workspace: string;
  readonly projects: string;
  readonly events: Pick<EventBus, 'emit'>;
  readonly services: PluginServices;
  nativeProviders(repo: string, workspace: string, presentation: boolean): Promise<NativeProviders>;
  handsInUse(catalog: PluginCatalog): Array<{ text: string; running: boolean }>;
  runRegistry(): RunRegistry;
  openInShell(dir: string): void;
  debugShortcutChanged(): void;
  publisherSetup(pluginKey: string, name: string): Promise<Job>;
  publisherAccountAction(pluginKey: string, name: string, action: 'sign-in' | 'sign-out'): Promise<Job>;
  cleanupWorkingCache(body: Parameters<typeof cleanWorkingCache>[1]): Job;
  setupBundledServices(): Job;
  withRestartFileWrite<T>(work: (check: () => void) => Promise<T>): Promise<T>;
}

/**
 * Answers one plugin request, or returns false when no plugin route takes it. The routes table calls it for each
 * plugin route, with the discovery policy each route had in the panel's own gate.
 */
async function handlePluginRequest(port: PluginRoutePort, method: string, api: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const services = port.services;
  if (api[0] === 'plugins' && api[1] === 'manage' && api.length >= 3) {
    const id = api[2];
    const catalog = await resolvePluginCatalog(port.workspace, port.repo, true), plugin = pluginByReference(catalog, id);
    if (!plugin) throw new HttpError(404, `no unambiguous plugin ${id}`);
    const preferenceKey = id.includes(':') || !plugin.legacyPreferences ? plugin.key : plugin.id;
    if (method === 'PUT' && api.length === 4 && api[3] === 'origin') {
      const body = await readJson<{ origin?: unknown; revision?: unknown }>(req);
      if (Object.keys(body).some(key => !['origin', 'revision'].includes(key))) throw new HttpError(400, 'Only origin and revision are accepted');
      await services.selectPluginSource(id, body.origin, body.revision);
      sendJson(res, 200, { saved: true }); return true;
    }
    if (method === 'GET' && api.length === 4 && api[3] === 'settings') {
      const meta = plugin.meta, prefs = catalog.prefs;
      sendJson(res, 200, {
        enabled: pluginEnabled(plugin, prefs),
        runtime: effectiveSettings(meta.settings ?? [], pluginPreferenceValues(plugin, prefs)),
        panel: effectiveSettings(meta.panelSettings ?? [], pluginPreferenceValues(plugin, prefs, 'panelSettings')),
      });
      return true;
    }
    if (method === 'POST' && api.length === 6 && api[3] === 'publishers' && ['sign-in', 'sign-out', 'setup'].includes(api[5]!)) {
      const body = await readJson<Record<string, unknown>>(req);
      if (Object.keys(body).length) throw new HttpError(400, 'This action takes no options');
      const job = api[5] === 'setup' ? await port.publisherSetup(plugin.key, api[4]!) : await port.publisherAccountAction(plugin.key, api[4]!, api[5] as 'sign-in' | 'sign-out');
      sendJson(res, 202, jobSummary(job)); return true;
    }
    if (method === 'POST' && api.length === 5 && api[3] === 'config' && api[4] === 'choices') {
      const fields = plugin.meta.config ?? [];
      const body = await readJson<{ key?: unknown; values?: unknown }>(req);
      if (Object.keys(body).some(key => !['key', 'values'].includes(key))) throw new HttpError(400, 'Only key and values are accepted');
      sendJson(res, 200, await services.withPluginServices(() => services.pluginConfigChoices(plugin.key, fields, body.key, body.values))); return true;
    }
    if (api.length === 4 && api[3] === 'config' && (method === 'GET' || method === 'PUT')) {
      const fields = plugin.meta.config;
      if (!fields?.length) throw new HttpError(404, `plugin ${id} declares no configuration`);
      if (method === 'GET') { sendJson(res, 200, await readUserPluginConfigState(port.workspace, plugin.id, fields)); return true; }
      const body = await readJson<{ values?: unknown; revision?: unknown }>(req);
      if (Object.keys(body).some(key => !['values', 'revision'].includes(key))) throw new HttpError(400, 'Only values and revision are accepted');
      await services.checkChoiceValues(plugin, fields, body.values, body.revision);
      let saved: Awaited<ReturnType<typeof readUserPluginConfigState>> | undefined;
      try {
        // Publishers and packagers read this file when services load: change it only while they are idle.
        await services.withPluginMutation(async check => {
          saved = await writeUserPluginConfigAtCommit(port.workspace, plugin.id, fields, body.values, body.revision, check);
          await services.refreshPluginServices();
        });
      } catch (error) {
        if (error instanceof PluginConfigInvalid) throw new HttpError(400, error.message, { fields: [{ field: error.field, message: error.message }] });
        if (error instanceof PluginConfigConflict) throw new HttpError(409, error.message, { stale: 'config' });
        if (saved && error instanceof HttpError) throw new HttpError(409, `Configuration saved, but plugin services could not refresh: ${error.message}`, { saved: true });
        throw error;
      }
      port.events.emit('plugins-changed', { id }); port.events.emit('projects-changed', {});
      if (plugin.meta.exports?.[DEBUG_EXPORT]) port.debugShortcutChanged();
      sendJson(res, 200, saved); return true;
    }
    if (method === 'POST' && api.length === 4 && api[3] === 'open-folder') {
      const dir = plugin.sourceRoot;
      port.openInShell(dir);
      sendJson(res, 200, { opened: dir });
      return true;
    }
    if (method === 'POST' && api.length === 6 && api[3] === 'samples' && api[5] === 'import') {
      const meta = plugin.meta, sample = meta.panelSamples?.find((item) => item.id === api[4]);
      if (!sample) throw new HttpError(404, `no sample ${api[4]} in plugin ${id}`);
      const body = await readJson<{ folder?: string; name?: string }>(req);
      if (!body.folder || !body.name?.trim()) throw new HttpError(400, 'project folder and name required');
      assertWritablePath(port.repo, port.projects, path.join(port.projects, PROJECTS, 'plugins', body.folder));
      let projectId: string;
      try { projectId = await importPluginSample(port.projects, sample.dir, body.folder, body.name.trim()); }
      catch (error) { if (error instanceof ProjectRefused) throw new HttpError(409, error.message); throw error; }
      log(`[projects] imported ${id}/${sample.id} as projects/plugins/${projectId}`);
      port.events.emit('projects-changed', {});
      sendJson(res, 200, { id: projectId });
      return true;
    }
    if (method === 'GET' && api.length === 4 && api[3] === 'icon') {
      const file = await pluginIcon(plugin.workspaceRoot, plugin.id);
      if (!file) throw new HttpError(404, 'plugin has no icon');
      const png = await fs.readFile(file);
      if (png.length > 2 * 1024 * 1024 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new HttpError(400, 'plugin icon must be a PNG under 2 MB');
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(png);
      return true;
    }
    if (method === 'PUT' && api.length === 3) {
      const body = await readJson<{ enabled?: boolean; settings?: unknown; panelSettings?: unknown }>(req);
      if (typeof body.enabled !== 'boolean' && body.settings === undefined && body.panelSettings === undefined) throw new HttpError(400, 'enabled or settings required');
      const meta = plugin.meta, runtimeChange = body.enabled !== undefined || body.settings !== undefined;
      const update = (check: () => void) => updatePluginPrefs(port.workspace, prefs => {
        if (body.enabled !== undefined) {
          if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'enabled must be a boolean');
          const other = (item: string) => item !== plugin.id && item !== plugin.key;
          prefs.disabled = body.enabled ? prefs.disabled.filter(other) : [...new Set([...prefs.disabled, preferenceKey])];
          // A plugin off by default remembers that the user turned it on; turning it off forgets that.
          if (plugin.meta.enabledByDefault === false) prefs.enabled = body.enabled ? [...new Set([...(prefs.enabled ?? []).filter(other), preferenceKey])] : (prefs.enabled ?? []).filter(other);
        }
        if (body.settings !== undefined) {
          try { prefs.settings[preferenceKey] = storedSettings(meta.settings ?? [], body.settings); }
          catch (e) { throw new HttpError(400, (e as Error).message); }
        }
        if (body.panelSettings !== undefined) {
          if (!pluginEnabled(plugin, prefs)) throw new HttpError(409, 'enable the plugin before changing its settings');
          try { prefs.panelSettings[preferenceKey] = storedSettings(meta.panelSettings ?? [], body.panelSettings); }
          catch (e) { throw new HttpError(400, (e as Error).message); }
        }
      }, port.repo, runtimeChange ? () => services.refreshPluginServices() : undefined, check);
      if (runtimeChange) await services.withPluginMutation(update); else await port.withRestartFileWrite(update);
      port.events.emit('plugins-changed', { id });
      port.events.emit('projects-changed', {});
      sendJson(res, 200, { saved: true });
      return true;
    }
    return false;
  }
  switch (`${method} ${api.join('/')}`) {
    case 'GET plugins': {
      // Host providers and packagers are independent; disabled plugins are excluded from both.
      const catalog = await resolvePluginCatalog(port.workspace, port.repo, true), prefs = catalog.prefs;
      const activePlugins = catalog.selected.filter(plugin => pluginEnabled(plugin, prefs));
      const activeMeta = activePlugins.map(plugin => plugin.meta);
      const standaloneTargets = [...new Set(activeMeta.flatMap((meta) => meta?.panelTargets ?? []))];
      const presentProvider = (provider: Awaited<ReturnType<typeof import('../../host-build.ts').listProviders>>['providers'][number]) => {
        if (!provider.path) return provider;
        const meta = catalog.selected.find(plugin => pluginOwnsPath(plugin, provider.path!))?.meta;
        if (!meta) return provider;
        const presentedName = meta.panelProviderNames?.[provider.name] ?? provider.name;
        return { ...provider, name: presentedName, ...(presentedName !== provider.name ? { runtimeName: provider.name } : {}), label: meta.title,
          ...(meta.panelHiddenProviders?.includes(provider.name) ? { hidden: true } : {}),
          screenName: provider.role === 'display' ? meta.screenName : undefined,
          displayMode: provider.role === 'display' ? meta.displayMode : undefined };
      };
      const all = await port.nativeProviders(port.repo, port.workspace, true);
      const disabled = all.providers.filter((p) => p.path && catalog.selected.some(plugin => !pluginEnabled(plugin, prefs) && pluginOwnsPath(plugin, p.path!))).map(presentProvider);
      const disabledNames: Array<{ name: string; role: string }> = [];
      const offReferences = disabledPluginReferences(catalog, prefs);
      for (const id of offReferences) {
        const meta = pluginByReference(catalog, id)?.meta, role = meta?.type;
        if (role && ['input', 'display', 'platform'].includes(role) && meta?.panelProviderNames)
          disabledNames.push(...Object.values(meta.panelProviderNames).map((name) => ({ name, role })));
        else for (const candidate of ['input', 'display', 'platform']) if (id.startsWith(`${candidate}-`)) disabledNames.push({ name: id.slice(candidate.length + 1), role: candidate });
      }
      // Packager-only folders need not have a role prefix or a native provider.
      if (offReferences.length) for (const plugin of await services.managedPlugins()) {
        if (!plugin.enabled && plugin.packager) disabledNames.push({ name: plugin.name, role: 'platform' });
      }
      const available = await port.nativeProviders(port.repo, port.workspace, false);
      const providers = available.providers.map(presentProvider);
      const handProviders = handRegistry(catalog, available, all).providers;
      // Per Hands preset, where Hand input can run: the same shared rule the runs and packages resolve with.
      // Apps' own Custom values too: an app on them asks for their availability.
      const presetIds = ['default', ...(await readHandPresetsState(port.repo, port.workspace).then(state => state.presets.map(preset => preset.id), () => []))];
      const handAvailability = Object.fromEntries((await Promise.all(presetIds.map(async id => {
        const preset = await readHandPreset(port.repo, port.workspace, id).catch(() => null);
        return preset ? [[id, handAvailabilityByPlatform({ exists: preset.provider !== null, provider: preset.provider }, handProviders)]] : [];
      }))).flat());
      // What the last run reported its enabled plugins actually use (`inUse`), shown in the app's Hands section.
      const handsInUse = port.handsInUse(catalog);
      const packagers = services.packagers, publishers = services.publishers;
      sendJson(res, 200, { ...available, providers, handProviders, handAvailability, handsInUse, servicesAbsent: services.pluginServicesAbsent(),
        agentsEnabled: activePlugins.some(plugin => plugin.key === 'bundled:agents' && !!plugin.meta.exports?.['panel-extension']),
        disabled: [...new Map([...disabled.map(({ name, role }) => ({ name, role })), ...disabledNames]
          .map((provider) => [`${provider.role}:${provider.name}`, provider])).values()],
        packagers: platformsFor(packagers, 'host'), headsetPlatforms: platformsFor(packagers, 'webxr'), standaloneTargets,
        packagerLabels: Object.fromEntries(packagers.found.filter(({ packager }) => packager.label)
          .map(({ packager }) => [packager.name, packager.label])),
        // Declared platform capabilities only (booleans); a platform that declares none has its target's.
        platformCapabilities: Object.fromEntries(packagers.found.flatMap(({ packager, run }) => {
          const capabilities = declaredCapabilities(packager, run ?? null);
          return capabilities ? [[packager.name, capabilities]] : [];
        })),
        // Checked Run declarations only: never the packager's own object, so nothing unchecked reaches the panel.
        platformRuns: Object.fromEntries(packagers.found.flatMap(({ packager, run }) => run ? [[packager.name, run]] : [])),
        // Each declared platform's owner identity and the builds its values apply to, from the server's own registry: the
        // panel builds the same registry from these and the declarations above, never choosing an owner itself.
        platformRunOwners: Object.fromEntries(port.runRegistry().entries.filter((entry) => !entry.runPlatform.startsWith('core:'))
          .map((entry) => [entry.ownerKey, { runPlatform: entry.runPlatform, builds: entry.builds ?? null }])),
        packagerProblems: packagers.problems, pluginProblems: catalog.problems });
      return true;
    }
    case 'GET plugins/cache':
      sendJson(res, 200, await reviewWorkingCache({ core: port.repo, workspace: port.workspace })); return true;
    case 'DELETE plugins/cache':
      sendJson(res, 202, jobSummary(port.cleanupWorkingCache(await readJson(req)))); return true;
    case 'POST plugins/setup-bundled':
      sendJson(res, 202, jobSummary(port.setupBundledServices())); return true;
    case 'GET plugins/runtime': {
      try { const runtime = await embeddedServiceRuntime(port.repo, port.workspace); sendJson(res, 200, { available: true, installed: runtime.installed, problem: null }); }
      catch (error) { sendJson(res, 200, { available: false, installed: true, problem: (error as Error).message }); }
      return true;
    }
    case 'GET plugins/manage':
      sendJson(res, 200, { plugins: await services.managedPlugins(), services: services.pluginServiceStatus(), problems: (await resolvePluginCatalog(port.workspace, port.repo)).problems });
      return true;
    default:
      return false;
  }
}

/**
 * The plugin routes. Each keeps the discovery policy the panel's gate gave it: the icon and the discovery probe answer
 * at once, and a read waits for discovery (the manage list may answer from loaded services). A change is marked
 * independent, which skips only the dispatcher's outer gate: a handler that changes services still synchronizes them
 * inside its own work, such as config choices, which read the services they check.
 */
export const plugins = defineFeature<PluginRoutePort>('plugins', (port, route) => {
  const handle = (method: string) => async ({ path: routePath, req, res }: { path: string; req: IncomingMessage; res: ServerResponse }) => {
    const handled = await handlePluginRequest(port, method, routePath.split('/').filter(Boolean).map(decodeURIComponent), req, res);
    return handled ? { handled: true as const } : undefined;
  };
  return [
    route('GET', 'plugins/discovery', 'independent', false, ({ res }) => {
      sendJson(res, 200, { checking: port.services.pluginDiscoveryRunning() });
      return { handled: true };
    }),
    route('GET', 'plugins/manage/:id/icon', 'independent', false, handle('GET')),
    route('GET', 'plugins/manage/:id/:rest*', 'wait', false, handle('GET')),
    route('GET', 'plugins/manage', 'wait-stale', false, handle('GET')),
    route('GET', 'plugins', 'wait', false, handle('GET')),
    route('GET', 'plugins/cache', 'wait', false, handle('GET')),
    route('GET', 'plugins/runtime', 'wait', false, handle('GET')),
    route('DELETE', 'plugins/cache', 'independent', false, handle('DELETE')),
    route('POST', 'plugins/setup-bundled', 'independent', false, handle('POST')),
    route('PUT', 'plugins/manage/:id', 'independent', false, handle('PUT')),
    route('PUT', 'plugins/manage/:id/:rest*', 'independent', false, handle('PUT')),
    route('POST', 'plugins/manage/:id/:rest*', 'independent', false, handle('POST')),
  ];
});

