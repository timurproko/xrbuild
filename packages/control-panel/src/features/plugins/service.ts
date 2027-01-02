import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import { log } from '../../env.ts';
import type { HeadsetRunTiming } from '../../headset-run-timing.ts';
import { launchBlocker, PLUGINS_WAITING_MESSAGE } from '../../launch-blockers.ts';
import { clearProviderCache, resolvedHostFreshness } from '../../host-build.ts';
import { closeServices, pluginReloadMode, STATUS_DRAIN_MS, within, type LoadedFrom, type LoadedService } from '../../plugin-reload.ts';
import { embeddedServiceRuntime, ServiceRebuildRequired, setupEmbeddedServices, type ServiceReadiness } from '../../service-artifacts.ts';
import type { RegistryPort } from '../../platform/context.ts';
import { pluginDiscoverySnapshot, type DiscoverySnapshot } from '../../plugin-discovery.ts';
import { effectiveSettings, pluginIcon, updatePluginPrefs, pluginPrefsRevision, validateSettings, type PluginSetting, type SettingValue } from '../../plugin-manager.ts';
import { normalizeConfigChoices, readUserPluginConfigState, type UserPluginConfigState } from '../../plugin-config.ts';
import { containedPath, pluginByReference, pluginEnabled, pluginOwnsPath, pluginPackageDirs, pluginPreferenceValues, resolvePluginCatalog, type PluginCatalog } from '../../extension-catalog.ts';
import { metadataText } from '../../embedded-inputs.ts';
import { discoverPackagers, discoverPackagersWithCatalog, type PackagerDiscovery } from '../../packagers.ts';
import { discoverPublishers, discoverPublishersWithCatalog, publisherUnconfigured, type PublisherDiscovery } from '../../publishers.ts';
import type { PluginServicesAvailability } from '../../plugin-services-availability.ts';
import type { Job, JobContext } from '../../jobs.ts';
import type { PluginsHost } from './contracts.ts';

/** Plugin service cycle timing and the discovery scan a read or a mutation waits for. */
const PENDING_DISCOVERY_MAX_AGE_MS = 1_000;

export interface ServicesSync {
  work: Promise<void>;
  deadline: number;
  onTimeout: () => void;
  serviceChange: Promise<void> | null;
}

/**
 * The plugin service cycle: discovery, the registry of loaded packager and publisher services, their in-place swap and
 * the plugin management reads. Panel reaches it only through PluginsHost (busy holds, events, jobs) and its own methods.
 */
export class PluginServices {
  // ---- Loaded services: packager and publisher lists, and the services each generation retains ---------------------
  private packagerState: PackagerDiscovery = { found: [], problems: [] };
  private publisherState: PublisherDiscovery = { found: [], problems: [] };
  /**
   * Every plugin service instance created and not yet closed, by kind, name and the generation it came from. Lists
   * emptied while services are pending keep them here, so a later swap still closes what the old generation holds.
   */
  readonly retainedServices = new Map<string, LoadedService>();
  /** When a found service from a generation was loaded: freshness counts that generation's files from then. */
  private readonly serviceLoadedMs = new WeakMap<object, number>();
  /** The plugin services the last swap loaded in place, for the job that ran it. */
  lastPluginReload: { ctx: JobContext; names: string[] } | null = null;
  /** Why the last plugin services swap fell back to a restart; null when it did not. */
  reloadFallback: string | null = null;
  pluginsSwapped: string[] = [];
  reloadingServices = false;

  // ---- Discovery state ---------------------------------------------------------------------------------------------
  servicesRevision: string | null = null;
  servicesPending = false;
  servicesProblem: string | null = null;
  /** Set when executed plugin module code changed: only a panel restart clears servicesPending. */
  servicesNeedRestart = false;
  servicesSync: ServicesSync | null = null;
  servicesCheckedMs = 0;
  readonly executedPluginCode = new Map<string, string>();
  /**
   * How old the last plugin discovery may be before a page read starts another. Discovery is thousands of awaited file
   * reads (seconds with installed application components), and an open page polls gated reads several times a second,
   * so an age of a second or two keeps discovery running most of the time. Changes the panel makes refresh services at
   * once and every action rescans first, so this only bounds how late a read shows a change made outside the panel.
   */
  discoveryMaxAgeMs = 30_000;
  discoveryTimeoutMs = 10_000;
  discoverPluginServices: typeof pluginDiscoverySnapshot = pluginDiscoverySnapshot;
  onPluginSourcesInvalidated: () => void = () => {};
  onPluginSourcesChanged: () => Promise<void> = async () => {};
  private preparedInitialServices: DiscoverySnapshot | null = null;
  private firstDiscoverySettled = false;

  private readonly host: PluginsHost;

  constructor(host: PluginsHost) {
    this.host = host;
  }

  /** The registry the platform context reads: packagers, publishers, native providers and retained services. */
  get registry(): RegistryPort {
    return { packagers: () => this.packagers, publishers: () => this.publishers, nativeProviders: () => this.host.nativeProvidersSeam(), pluginServices: () => this.retainedServices };
  }

  get packagers(): PackagerDiscovery { return this.packagerState; }
  set packagers(value: PackagerDiscovery) {
    this.packagerState = value;
    this.host.clearHeadsetStatus();
    this.retainServices('packager', value.found.map(f => ({ name: f.packager?.name, owner: f.plugin?.meta?.title ?? f.plugin?.key ?? f.dir, loaded: f.loaded, service: f.packager, entry: f })));
  }
  get publishers(): PublisherDiscovery { return this.publisherState; }
  set publishers(value: PublisherDiscovery) { this.publisherState = value; this.retainServices('publisher', value.found.map(f => ({ name: f.publisher?.name, owner: f.plugin?.meta?.title ?? f.plugin?.key ?? f.dir, loaded: f.loaded, service: f.publisher, entry: f }))); }

  /** When a found service's generation was loaded, if it came from one (freshness judges that generation from then). */
  loadedSinceMs(entry: object): number | undefined { return this.serviceLoadedMs.get(entry); }

  private retainServices(kind: LoadedService['kind'], found: Array<{ name: string; owner: string; loaded?: LoadedFrom; service: object; entry: object }>): void {
    const now = Date.now();
    for (const item of found) {
      if (!item.service || typeof item.service !== 'object') continue;
      const runtimeRoot = item.loaded?.runtimeRoot ?? null;
      this.retainedServices.set(`${kind}\0${item.name}\0${runtimeRoot ?? ''}`, { kind, name: item.name, owner: item.owner, runtimeRoot, inPlace: !!item.loaded?.inPlace, service: item.service as LoadedService['service'] });
      if (runtimeRoot) this.serviceLoadedMs.set(item.entry, now);
    }
  }

  // ---- Refusals and admission ----------------------------------------------------------------------------------------
  async withPluginServices<T>(work: () => Promise<T>): Promise<T> {
    await this.synchronizePluginServices(true);
    if (this.host.activeJobs().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before using plugin services');
    if (this.host.savingHands() || this.host.restartPending() || this.host.changingPlugins() || this.host.preparingRebuild() || this.host.maintainingCache() || this.servicesPending) throw this.servicesRefusal('Plugin services are changing; retry after the update');
    const release = this.host.enterPluginConsumer();
    try { return await work(); } finally { release(); }
  }

  /** A plugin-services refusal; when only a restart helps it carries the same reason the UI turns into a Restart action. */
  servicesRefusal(fallback = 'Plugin services are unavailable'): HttpError {
    if (this.servicesWaiting()) return new HttpError(503, PLUGINS_WAITING_MESSAGE, { code: 'plugin-discovery-pending' });
    return this.servicesPending && this.servicesNeedRestart
      ? new HttpError(409, launchBlocker({ servicesPending: true, servicesNeedRestart: true })!.message, { reason: 'restart-required', restart: true })
      : new HttpError(409, this.servicesProblem ?? fallback, { needsRebuild: true });
  }

  async withPluginMutation<T>(work: (check: () => void) => Promise<T>): Promise<T> {
    this.host.refuseRestartFileWrite();
    this.host.refuseCaptureConflict();
    if (this.host.extensionsBusy()) throw new HttpError(409, 'Finish the active panel extension operation before changing plugins');
    if (this.host.handsBusy() || this.host.savingHands() || this.host.restartPending() || this.host.changingPlugins() || this.host.pluginConsumers() > 0 || this.host.preparingNativeRun() || this.host.preparingPreview() || this.host.runnerBusy() || this.host.activeJobs().length || this.host.settingsWritesBusy())
      throw new HttpError(409, 'Stop running apps and jobs and wait for launch/settings preparation before changing plugins');
    this.host.markWarmActivity('plugin-change'); this.host.setChangingPlugins(true);
    try { return await this.host.withRestartFileWrite(work); } finally { this.host.setChangingPlugins(false); }
  }

  // ---- Fingerprints ------------------------------------------------------------------------------------------------
  async catalogFingerprint(catalog: PluginCatalog): Promise<string> {
    const plugins = await Promise.all(catalog.plugins.map(async plugin => {
      const declarations = await Promise.all((await pluginPackageDirs(plugin)).map(async dir => {
        const relative = path.relative(plugin.sourceRoot, path.join(dir, 'package.json')).split(path.sep).join('/');
        const file = await containedPath(plugin.sourceRoot, relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
        return [relative, file ? await metadataText(file) : null];
      }));
      return [plugin.key, plugin.sourceRoot, plugin.meta, declarations];
    }));
    return createHash('sha256').update(JSON.stringify({ plugins, selected: catalog.selected.map(plugin => plugin.key), problems: catalog.problems })).digest('hex');
  }

  async pluginSourceRevision(catalog: PluginCatalog): Promise<string> {
    return createHash('sha256').update(`${await pluginPrefsRevision(this.host.workspace)}\0${await this.catalogFingerprint(catalog)}`).digest('hex');
  }

  // ---- Status -------------------------------------------------------------------------------------------------------
  /** Changed plugin files that the panel loads by itself once running work ends: a deferred reload, not a problem. */
  servicesWaiting(): boolean { return this.servicesPending && !this.servicesProblem; }

  /** True while the packager and publisher lists are empty for a reload, or for a problem only a rebuild or restart clears. */
  pluginServicesAbsent(): boolean { return this.reloadingServices || this.servicesProblem !== null; }

  pluginServicesAvailability(): PluginServicesAvailability {
    return this.pluginServicesAbsent() ? { servicesAbsent: true, servicesRecovery: this.pluginServiceStatus().recovery } : {};
  }

  /** `recovery` names the action that clears a real `problem`; the page must not guess it from the message. */
  pluginServiceStatus() {
    return {
      pending: this.servicesPending || this.host.changingPlugins() || this.host.maintainingCache(),
      waiting: this.servicesWaiting(),
      problem: this.servicesProblem,
      recovery: this.servicesProblem ? (this.servicesNeedRestart ? 'restart' as const : 'rebuild' as const) : null,
    };
  }

  private codeChanged(snapshot: DiscoverySnapshot): boolean {
    for (const [file, stamp] of snapshot.code) if (this.executedPluginCode.has(file) && this.executedPluginCode.get(file) !== stamp) return true;
    for (const file of this.executedPluginCode.keys()) if (snapshot.roots.some(root => file.startsWith(`${root}${path.sep}`)) && !snapshot.code.has(file)) return true;
    return false;
  }
  private rememberPluginCode(snapshot: DiscoverySnapshot): void {
    for (const [file, stamp] of snapshot.code) this.executedPluginCode.set(file, stamp);
  }

  // ---- Start-up ------------------------------------------------------------------------------------------------------
  async prepareInitialServices(): Promise<DiscoverySnapshot> {
    this.preparedInitialServices = null;
    const snapshot = await this.discoverPluginServices(this.host.repo, this.host.workspace);
    if (snapshot.problemCode === 'rebuild-required') throw new ServiceRebuildRequired(snapshot.problem ?? 'Components need rebuilding.');
    if (snapshot.problem) throw new Error(snapshot.problem);
    this.preparedInitialServices = snapshot;
    return snapshot;
  }

  async loadInitialServices(): Promise<PluginCatalog | undefined> {
    const prepared = this.preparedInitialServices;
    this.preparedInitialServices = null;
    try {
      await this.refreshPluginServices(undefined, prepared ?? undefined);
      if (prepared) this.firstDiscoverySettled = true;
      return prepared?.catalog;
    } catch (error) {
      // Keep the control panel available for explicit setup/recovery; never activate the previous source.
      this.servicesPending = true; this.servicesProblem = (error as Error).message;
      this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
    }
  }

  pluginDiscoveryRunning(): boolean { return this.servicesSync !== null || this.host.changingPlugins(); }

  /**
   * True once a plugin discovery has settled since the panel began answering. Asking starts that discovery when none is
   * running: a restarted panel is polled before any page reads from it, so waiting for a page would never end.
   */
  pluginDiscoveryReady(): boolean {
    if (this.firstDiscoverySettled) return true;
    const scan = this.checkPluginServices(false);
    if (scan) { const settle = () => { this.firstDiscoverySettled = true; }; scan.work.then(settle, settle); return false; }
    if (this.host.changingPlugins()) return false;
    // Nothing to scan: one finished moments ago, or capture owns the devices and discovery waits for it.
    return this.firstDiscoverySettled = true;
  }

  /**
   * While a job runs, a discovery check never replaces the loaded plugin services (checkPluginServices leaves that refresh
   * until the job ends), so a read waiting for the check would only hold one of the browser's six connections to the
   * panel. A page polling panel extensions fills all six while a slow check runs, and its own ping can then not reach the
   * panel, so the page shows Session closed. Reads answer from the loaded services instead; mutations keep their gate.
   */
  readsUseLoadedServices(): boolean { return this.host.activeJobs().length > 0; }

  /**
   * A view can wait for discovery, or render from the loaded service descriptions after a short grace period. True when it
   * answers while a check is still running (see readsUseLoadedServices).
   */
  async readPluginServices({ allowStale = false, afterDiscovery = false } = {}): Promise<boolean> {
    // A read refreshing a flagged response needn't trigger a second scan just to display the one that settled.
    const scan = afterDiscovery ? this.servicesSync : this.checkPluginServices(false);
    if (!scan) return allowStale && this.host.changingPlugins();
    if (this.readsUseLoadedServices()) return true;
    if (!allowStale) { await scan.work; return false; }
    return within(scan.work, 150, 'Plugin view grace period').then(() => false, () => true);
  }

  /** Mutations must never proceed on a stale scan, even if a read has already rendered from it. */
  async synchronizePluginServices(force = false, readiness?: Promise<ServiceReadiness>, timing?: HeadsetRunTiming): Promise<void> {
    const scan = this.checkPluginServices(force, readiness, timing);
    if (!scan) return;
    const remaining = scan.deadline - performance.now();
    const refuse = () => {
      scan.onTimeout();
      throw new HttpError(503, 'Plugin discovery is still running. Wait for Checking plugins to finish, then retry the action.', { code: 'plugin-discovery-pending' });
    };
    if (remaining <= 0) refuse();
    await within(scan.work, remaining, 'Plugin discovery').catch(refuse);
  }

  /** Ends when the scan running now ends, whatever its outcome; at once when none runs. */
  scanSettled(): Promise<void> { return this.servicesSync ? this.servicesSync.work.then(() => {}, () => {}) : Promise.resolve(); }

  checkPluginServices(force: boolean, readiness?: Promise<ServiceReadiness>, timing?: HeadsetRunTiming): ServicesSync | null {
    if (this.host.disposing()) return null;
    if (this.servicesSync) return this.servicesSync;
    if (this.host.captureOwner() || this.host.handsBusy()) return null;
    // While services are pending (a change found during running work waits to load, or discovery reported a problem),
    // reads keep rescanning every second: the change loads soon after the work ends and a fixed problem clears.
    const maxAgeMs = this.servicesPending ? Math.min(this.discoveryMaxAgeMs, PENDING_DISCOVERY_MAX_AGE_MS) : this.discoveryMaxAgeMs;
    if (this.host.changingPlugins() || !force && Date.now() - this.servicesCheckedMs < maxAgeMs) return null;
    const started = performance.now(), slowMs = 2000, timings: string[] = [];
    let stage = 'catalog', stageStarted = started;
    const markStage = (next: string) => {
      if (next === stage) return;
      const now = performance.now();
      timings.push(`${stage}=${Math.round(now - stageStarted)} ms`);
      if (timing && ['catalog', 'declarations', 'runtime lookup', 'source scan', 'configuration', 'revision check', 'extension invalidation', 'tool metadata', 'service refresh'].includes(stage))
        timing.mark(`plugin discovery: ${stage}`, stageStarted, now);
      stage = next; stageStarted = now;
    };
    const warn = (result: string) => {
      const now = performance.now();
      log(`[plugins] Warning: discovery ${result} after ${Math.round(now - started)} ms (${[...timings, `${stage}=${Math.round(now - stageStarted)} ms`].join(', ')})`);
    };
    const slow = setTimeout(() => warn(`still running in ${stage}`), slowMs);
    slow.unref();
    const work = Promise.resolve().then(async () => {
      try {
        const snapshot = await this.discoverPluginServices(this.host.repo, this.host.workspace, markStage, readiness);
        if (this.host.disposing()) return;
        markStage('revision check');
        if (this.host.changingPlugins()) return;
        this.servicesCheckedMs = Date.now();
        if (this.servicesRevision === null && !snapshot.problem) {
          // Embedders/tests may have supplied service objects directly; establish their initial boundary.
          this.servicesRevision = snapshot.revision; this.rememberPluginCode(snapshot); return;
        }
        if (snapshot.revision === this.servicesRevision && !snapshot.problem) return;
        this.servicesPending = true;
        this.servicesProblem = snapshot.problem ?? null;
        const restartRequired = this.codeChanged(snapshot);
        if (restartRequired) {
          markStage('extension invalidation');
          await changeServices(async () => {
            this.onPluginSourcesInvalidated();
            await this.host.extensions.invalidate();
          });
        }
        if (this.host.disposing()) return;
        markStage('tool metadata');
        await this.onPluginSourcesChanged();
        if (this.host.disposing()) return;
        if (snapshot.problem || restartRequired) {
          this.servicesNeedRestart = !snapshot.problem && restartRequired;
          this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel before using plugins';
          this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
          this.host.publishing.clearStatuses(); clearProviderCache(); return;
        }
        if (this.host.restartPreparing() || this.host.restartPending() || this.host.pluginConsumers() > 0 || this.host.preparingNativeRun() || this.host.preparingPreview() || this.host.runnerBusy() || this.host.activeJobs().length || this.host.settingsWritesBusy()) return;
        markStage('service refresh');
        await changeServices(() => this.withPluginMutation(() => this.loadPluginServices()));
        if (this.host.disposing()) return;
        markStage('tool metadata');
        await this.onPluginSourcesChanged();
        if (!this.host.disposing()) { this.host.events.emit('plugins-changed', {}); this.host.events.emit('projects-changed', {}); }
      } catch (error) {
        if (this.host.disposing()) return;
        this.servicesPending = true; this.servicesProblem = `Plugin discovery unavailable: ${(error as Error).message}`;
        this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
        this.host.publishing.clearStatuses(); clearProviderCache();
      }
    }).finally(() => {
      clearTimeout(slow);
      this.servicesSync = null;
      if (performance.now() - started > slowMs) warn('settled');
    });
    let deadlineLogged = false;
    const scan: ServicesSync = { work, serviceChange: null, deadline: started + this.discoveryTimeoutMs, onTimeout: () => {
      if (!deadlineLogged) { deadlineLogged = true; warn(`deadline exceeded in ${stage}`); }
    } };
    const changeServices = async (change: () => Promise<void>): Promise<void> => {
      const changing = Promise.resolve().then(() => { if (!this.host.disposing()) return change(); });
      scan.serviceChange = changing;
      try { await changing; } finally { scan.serviceChange = null; }
    };
    return this.servicesSync = scan;
  }

  // ---- Swap and reload ------------------------------------------------------------------------------------------------
  /**
   * The loaded services whose application component generation is no longer the current one: a refresh replaces them
   * with the new generation's services. Unknown when the current generation cannot be read (discovery reports why).
   */
  private async retiringServices(): Promise<LoadedService[]> {
    const current = await embeddedServiceRuntime(this.host.repo, this.host.workspace).then(runtime => runtime.root, () => undefined);
    if (current === undefined) return [];
    return [...this.retainedServices.values()].filter(entry => entry.runtimeRoot && entry.runtimeRoot !== current);
  }

  /** A swap that cannot be done safely: the refresh stops and only a restart loads the new generation. */
  private swapFallback(reason: string): HttpError {
    this.reloadFallback = reason;
    this.servicesPending = true; this.servicesNeedRestart = true; this.servicesProblem = `Plugin services could not be swapped in place (${reason}); restart the panel to load them`;
    this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
    return this.servicesRefusal();
  }

  async refreshPluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    await this.loadPluginServices(expected, prepared);
    if (!prepared && !this.host.disposing()) await this.onPluginSourcesChanged();
  }

  private async loadPluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    this.reloadingServices = true;
    try { await this.replacePluginServices(expected, prepared); } finally { this.reloadingServices = false; }
  }

  private async replacePluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    this.reloadFallback = null;
    // Services of a previous generation are released before the new generation's are created (plugin-reload.ts).
    const retiring = prepared ? [] : await this.retiringServices(), swap = retiring.length > 0 && pluginReloadMode() === 'in-place';
    if (swap) {
      const undeclared = [...new Set(retiring.filter(entry => !entry.inPlace).map(entry => entry.owner))].sort();
      if (undeclared.length) throw this.swapFallback(`${undeclared.join(', ')} ${undeclared.length === 1 ? 'does' : 'do'} not declare xrBuild.reload "in-place"`);
    }
    const statusReads = this.host.publishing.statusReads();
    // Never retain the previous source as fallback after a committed selection change.
    this.packagers = { found: [], problems: ['Plugin services are refreshing'] };
    this.publishers = { found: [], problems: ['Plugin services are refreshing'] };
    this.host.publishing.clearStatuses(); this.host.clearFreshness(); clearProviderCache();
    if (swap) {
      // A status read already started still runs on an old publisher: let it end before that publisher closes.
      try { await within(Promise.allSettled(statusReads), this.statusDrainMs, 'a publication status read'); }
      catch (error) { throw this.swapFallback((error as Error).message); }
      const closeFailure = await closeServices(retiring, this.serviceCloseMs);
      for (const [key, entry] of this.retainedServices) if (retiring.includes(entry)) this.retainedServices.delete(key);
      const roots = [...new Set(retiring.map(entry => entry.runtimeRoot!))];
      for (const file of [...this.executedPluginCode.keys()]) if (roots.some(root => file.startsWith(`${root}${path.sep}`))) this.executedPluginCode.delete(file);
      if (closeFailure) throw this.swapFallback(closeFailure);
    }
    const before = prepared ? null : await this.catalogFingerprint(await resolvePluginCatalog(this.host.workspace, this.host.repo, true));
    if (expected && before !== expected) throw new HttpError(409, 'Plugin declarations changed; reload and select the source again');
    const snapshot = prepared ?? await this.discoverPluginServices(this.host.repo, this.host.workspace);
    if (snapshot.problem || this.codeChanged(snapshot)) {
      this.servicesPending = true; this.servicesNeedRestart = !snapshot.problem; this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel before using plugins';
      throw this.servicesRefusal();
    }
    this.rememberPluginCode(snapshot);
    const [packagers, publishers] = await Promise.all([discoverPackagersWithCatalog(this.host.repo, this.host.workspace, prepared?.catalog), discoverPublishersWithCatalog(this.host.workspace, this.host.repo, prepared?.catalog)]);
    if (!prepared && before !== await this.catalogFingerprint(await resolvePluginCatalog(this.host.workspace, this.host.repo, true))) throw new HttpError(409, 'Plugin sources changed during refresh; reload and select the source again');
    const after = prepared ?? await this.discoverPluginServices(this.host.repo, this.host.workspace);
    if (after.revision !== snapshot.revision) {
      // Code from the old snapshot has already been loaded. The panel cannot retry this refresh in place safely.
      this.servicesPending = true; this.servicesNeedRestart = true;
      this.servicesProblem = 'Plugin sources changed during refresh; restart or set up services again';
      throw new HttpError(409, this.servicesProblem);
    }
    if (swap) {
      // Every service the previous generation offered must load again from the new one; otherwise only a restart
      // shows the person a clean state (and the same problem lines when the new code is broken).
      const loaded = new Set([...packagers.found.map(f => `packager\0${f.packager.name}`), ...publishers.found.map(f => `publisher\0${f.publisher.name}`)]);
      const lost = retiring.filter(entry => !loaded.has(`${entry.kind}\0${entry.name}`));
      if (lost.length) {
        const owners = new Set(lost.map(entry => entry.owner)), problems = [...packagers.problems, ...publishers.problems].filter(problem => [...owners].some(owner => problem.includes(owner)) || lost.some(entry => problem.includes(entry.name)));
        this.packagers = packagers; this.publishers = publishers;
        throw this.swapFallback(`${[...new Set(lost.map(entry => `${entry.kind} ${entry.name}`))].sort().join(', ')} did not load from the new generation${problems.length ? `: ${problems.join('; ')}` : ''}`);
      }
    }
    this.packagers = packagers; this.publishers = publishers;
    this.servicesRevision = after.revision; this.servicesPending = false; this.servicesNeedRestart = false; this.servicesProblem = null;
    this.pluginsSwapped = retiring.length ? [...new Set(retiring.map(entry => entry.owner))].sort() : [];
    await this.host.extensions.refresh(prepared?.catalog);
    this.servicesCheckedMs = Date.now();
  }

  // ---- Management reads and writes -------------------------------------------------------------------------------------
  /** Built plugins by the name they report (`app-host --list-plugins`) -> the folder holding their files. */
  async pluginDirs(): Promise<Record<string, string>> {
    const list = await this.host.nativeProviders(this.host.repo, this.host.workspace, false);
    if (list.unsafe) throw new HttpError(409, list.error ?? 'Native provider discovery is unsafe');
    return Object.fromEntries(list.providers.filter((p) => !p.builtin && p.path).map((p) => [p.name, path.dirname(p.path!)]));
  }

  /** Selected plugins the host does not find (not built in the workspace). */
  async missingPlugins(names: string[]): Promise<string[]> {
    const dirs = await this.host.pluginDirs();
    return names.filter((n) => !dirs[n]);
  }

  /** All workspace plugins, including disabled and packager-only plugins. */
  async managedPlugins() {
    const catalog = await resolvePluginCatalog(this.host.workspace, this.host.repo, true), prefs = catalog.prefs;
    const providers = await this.host.nativeProviders(this.host.repo, this.host.workspace, false);
    const presentation = await this.host.nativeProviders(this.host.repo, this.host.workspace, true);
    const freshness = (await resolvedHostFreshness(this.host.repo, this.host.workspace)).plugins;
    const sourceRevision = await this.pluginSourceRevision(catalog);
    const plugins = await Promise.all(catalog.plugins.map(async (plugin) => {
      const meta = plugin.meta;
      if (meta.hidden) return null;
      const selected = catalog.selected.some(item => item.key === plugin.key);
      let problem = selected ? plugin.nativeProblem : 'Plugin origin is conflicting or not selected';
      const id = plugin.origin === 'workspace' && !catalog.plugins.some(item => item.id === plugin.id && item.origin !== plugin.origin) ? plugin.id : plugin.key;
      const listed = pluginEnabled(plugin, prefs) ? providers : presentation;
      const ownProviders = listed.providers.filter((p) => p.path && pluginOwnsPath(plugin, p.path));
      const presentedProviders = ownProviders.map((provider) => {
        const presentedName = meta.panelProviderNames?.[provider.name] ?? provider.name;
        return { name: presentedName, role: provider.role, version: provider.version, ...(presentedName !== provider.name ? { runtimeName: provider.name } : {}),
          ...(meta.panelHiddenProviders?.includes(provider.name) ? { hidden: true } : {}) };
      });
      const native = freshness.filter((p) => p.key === plugin.key);
      problem ??= native.find(p => p.problem)?.problem ?? null;
      if (pluginEnabled(plugin, prefs) && providers.blockedBins?.includes(plugin.binaryRoot)) problem ??= 'Native provider conflict or invalid DLL; see provider diagnostics';
      const packages = await Promise.all((await pluginPackageDirs(plugin)).map(async (dir) => {
        const decl = await fs.readFile(path.join(dir, 'package.json'), 'utf8').catch(() => '{}');
        try { return JSON.parse(decl); } catch { return null; }
      }));
      const packager = packages.find(pkg => pkg?.xrBuild?.packager !== undefined);
      const isPackager = !!packager;
      const ownPublishers = this.publishers.found.filter(item => item.plugin?.key === plugin.key);
      const publisher = ownPublishers[0]?.publisher;
      // Identity for presentation can also be declared as package data; never import a disabled publisher for its icon.
      const publisherNames = [...new Set([...ownPublishers.map(item => item.publisher.name), ...packages.flatMap(pkg => {
        const config = pkg?.xrBuild;
        return Array.isArray(config?.publishers) ? config.publishers.map((item: { name?: string }) => item?.name)
          : typeof config?.publisher === 'string' ? [config.publisherName] : [];
      })].filter((name): name is string => typeof name === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(name)))];
      const loadedPackager = this.packagers.found.find(item => item.plugin?.key === plugin.key);
      const packagerLabel = loadedPackager?.packager.label;
      const declaredPackager = packager?.xrBuild?.packagerName;
      const packagerName = loadedPackager?.packager.name ?? (typeof declaredPackager === 'string' ? declaredPackager
        : !isPackager ? null
        : ['station', 'platform-station'].includes(plugin.id) ? 'station'
        : plugin.key === 'bundled:platform-headset' ? 'headset' : null);
      const enabled = selected && pluginEnabled(plugin, prefs), built = !native.length || native.every(p => p.built && !p.outdated);
      const values = effectiveSettings(meta.settings ?? [], pluginPreferenceValues(plugin, prefs));
      const panelPart = !!meta.exports?.['panel-extension'];
      const publisherPart = packages.some(pkg => {
        const config = pkg?.xrBuild;
        return config?.publisher !== undefined || config?.publishers !== undefined && (!Array.isArray(config.publishers) || !config.publishers.length || config.publishers.some((item: any) => !item?.setting || values[item.setting] !== false));
      });
      const needsService = panelPart || isPackager || publisherPart;
      const unavailable = panelPart && !this.host.extensions.has(plugin.key) || isPackager && !loadedPackager || publisherPart && !publisher;
      const restart = unavailable && ((panelPart && this.host.extensions.needsRestart(plugin.key)) || this.pluginServiceStatus().recovery === 'restart');
      const availability = enabled && !problem && built && needsService ? unavailable
        ? { state: 'unavailable' as const, recovery: restart ? 'restart' as const : null, reason: restart ? 'Restart the panel to use this plugin.' : 'Reconnecting.' }
        : { state: 'ready' as const } : undefined;
      const name = meta.name ?? presentedProviders[0]?.name ?? (isPackager ? plugin.id.replace(/^platform-/, '') : plugin.id);
      const derivedType = publisher ? 'publisher' : ownProviders[0]?.role ?? (isPackager ? 'platform' : 'plugin');
      return {
        id, key: plugin.key, logicalId: plugin.id.toLowerCase(), origin: plugin.origin, readOnly: plugin.readOnly, selected,
        sourceRevision, selectedOrigin: Object.hasOwn(prefs.origins ?? {}, plugin.id.toLowerCase()) ? prefs.origins![plugin.id.toLowerCase()] : null,
        availableOrigins: [...new Set(catalog.plugins.filter(item => item.id.toLowerCase() === plugin.id.toLowerCase()).map(item => item.origin))], name, title: meta.title ?? meta.name ?? packagerLabel ?? publisher?.label ?? name, type: meta.handMesh ? 'hand mesh' : meta.type ?? derivedType,
        label: packagerLabel ?? publisher?.label,
        description: meta.description ?? ownProviders[0]?.description ?? (typeof packager?.description === 'string' ? packager.description : ''),
        settingsDescription: meta.settingsDescription ?? '',
        version: meta.version ?? null,
        enabled, ...(availability ? { availability } : {}), icon: await pluginIcon(plugin.workspaceRoot, plugin.id).catch(() => null) ? `/api/plugins/manage/${encodeURIComponent(id)}/icon` : null,
        glyph: meta.glyph ?? null, glyphDetail: meta.glyphDetail === true, providesHands: !!meta.handProviders?.length,
        inputRecordingReader: !!meta.exports?.['input-recording-reader'],
        problem, providers: presentedProviders,
        debugTopics: meta.debugTopics, warnings: meta.debugWarnings ?? [],
        packager: isPackager, packagerName, publisherNames, built,
        settings: meta.settings?.map(field => field.inUse ? { ...field, inUseText: this.host.settingInUse(`${plugin.key}\u0000${field.key}`) ?? null } : field), values,
        ...await this.pluginConfigView(plugin),
        // Per enabling setting: whether the publisher it turns on still needs configuration.
        // A publisher without an enabling setting is listed under '' (the plugin's general configuration).
        // Prerequisite and sign-in come from discovery; `publisher` names the target of Install, Sign in and Sign out.
        destinationStatus: Object.fromEntries(ownPublishers.map(item => {
          const problem = publisherUnconfigured(item.publisher);
          return [item.setting ?? '', { ...(problem ? { configured: false, problem } : { configured: true, origin: item.publisher.origin }), publisher: item.publisher.name,
            ...(item.setup ? { setup: item.setup } : {}), ...(item.account ? { account: item.account } : item.publisher.account ? { account: null } : {}) }];
        })),
        panelSettings: meta.panelSettings, panelValues: effectiveSettings(meta.panelSettings ?? [], pluginPreferenceValues(plugin, prefs, 'panelSettings')),
        samples: (meta.panelSamples ?? []).map(({ id: sampleId, name: sampleName, kind, description }) => ({ id: sampleId, name: sampleName, kind, description })),
        dir: `${plugin.origin === 'bundled' ? 'embedded/' : ''}plugins/${plugin.id}`,
      };
    }));
    return plugins.filter((plugin) => plugin !== null);
  }

  /** Installs the bundled services as a job, then reloads them; the explicit recovery path for a failed snapshot. */
  setupBundledServices(): Job {
    this.host.refuseCaptureConflict();
    if (this.host.handsBusy() || this.host.changingPlugins() || this.host.pluginConsumers() > 0 || this.host.preparingNativeRun() || this.host.preparingPreview() || this.host.runnerBusy() || this.host.activeJobs().length || this.host.settingsWritesBusy())
      throw new HttpError(409, 'Stop apps/jobs and wait for preparation before setting up bundled services');
    // Setup is the explicit recovery path for a failed/stale installed service snapshot.
    this.host.refuseRestartFileWrite();
    this.servicesPending = false;
    return this.host.startJob('tool-setup', null, 'Set up bundled services', async ctx => {
      this.host.markWarmActivity('plugin-change'); this.host.setChangingPlugins(true);
      try {
        const result = await setupEmbeddedServices(this.host.repo, this.host.workspace, ctx);
        await this.refreshPluginServices();
        this.host.events.emit('plugins-changed', {}); this.host.events.emit('projects-changed', {});
        return result;
      } catch (error) {
        if (!ctx.signal?.aborted) { this.servicesPending = true; this.servicesProblem = (error as Error).message; }
        throw error;
      } finally { this.host.setChangingPlugins(false); }
    });
  }

  async selectPluginSource(reference: string, origin: unknown, revision: unknown): Promise<void> {
    if (origin !== 'bundled' && origin !== 'workspace') throw new HttpError(400, 'Select bundled or workspace origin');
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) throw new HttpError(409, 'Reload plugin sources before selecting an origin');
    await this.withPluginMutation(async check => {
      let expected: string | undefined;
      await updatePluginPrefs(this.host.workspace, async prefs => {
        const catalog = await resolvePluginCatalog(this.host.workspace, this.host.repo, true);
        if (revision !== await this.pluginSourceRevision(catalog)) throw new HttpError(409, 'Plugin sources or preferences changed; reload before selecting an origin');
        const plugin = pluginByReference(catalog, reference);
        if (!plugin) throw new HttpError(404, 'Plugin source is unavailable or ambiguous');
        const id = plugin.id.toLowerCase();
        prefs.origins = { ...prefs.origins, [id]: origin };
        const candidate = await resolvePluginCatalog(this.host.workspace, this.host.repo, true, prefs);
        if (!candidate.selected.some(item => item.id.toLowerCase() === id && item.origin === origin)) throw new HttpError(409, 'The selected plugin origin is missing, invalid or ambiguous');
        expected = await this.catalogFingerprint(candidate);
      }, this.host.repo, () => this.refreshPluginServices(expected), check);
      this.host.events.emit('plugins-changed', { reference }); this.host.events.emit('projects-changed', {});
    });
  }

  private async acceptExplicitServiceLoad(): Promise<void> {
    const snapshot = await pluginDiscoverySnapshot(this.host.repo, this.host.workspace);
    if (snapshot.problem || this.codeChanged(snapshot)) {
      this.servicesPending = true; this.servicesNeedRestart = !snapshot.problem; this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel'; return;
    }
    this.servicesRevision = snapshot.revision; this.servicesPending = false; this.servicesNeedRestart = false; this.servicesProblem = null;
    this.rememberPluginCode(snapshot); this.servicesCheckedMs = Date.now();
  }

  /** Finds the packager plugins; problems are logged, never fatal. */
  async loadPackagers(): Promise<void> {
    this.packagers = await discoverPackagers(this.host.repo, this.host.workspace);
    await this.acceptExplicitServiceLoad();
    for (const f of this.packagers.found) log(`[panel] packager ${f.packager.name} from ${f.dir}`);
    for (const problem of this.packagers.problems) log(`[panel] packager problem: ${problem}`);
  }

  async loadPublishers(): Promise<void> {
    this.publishers = await discoverPublishers(this.host.workspace, this.host.repo);
    await this.acceptExplicitServiceLoad();
    for (const f of this.publishers.found) log(`[panel] publisher ${f.publisher.name} from ${f.dir}`);
    for (const problem of this.publishers.problems) log(`[panel] publisher not loaded: ${problem}`);
  }

  // ---- Plugin configuration --------------------------------------------------------------------------------------------
  /** Options of a plugin's `choice` config field for the given values of the fields it depends on. */
  async pluginConfigChoices(pluginKey: string, fields: PluginSetting[], key: unknown, values: unknown): Promise<{ options: Array<{ value: string; label: string; detail?: string }>; problem?: string }> {
    const field = fields.find(item => item.key === key && item.type === 'choice');
    if (!field) throw new HttpError(400, 'key must name a choice field');
    if (values !== undefined && (!values || typeof values !== 'object' || Array.isArray(values))) throw new HttpError(400, 'values must be an object');
    const given = Object.fromEntries(Object.entries((values ?? {}) as Record<string, unknown>).filter(([name]) => field.dependsOn?.includes(name)));
    let dependencies: Record<string, SettingValue>;
    try { dependencies = validateSettings(fields, given); } catch { throw new HttpError(400, 'values must be valid configuration values'); }
    // The Recorder's video formats come from the display host's GPU probe, which the panel itself runs.
    const core = this.host.coreConfigChoices?.(pluginKey, field.key) ?? null;
    const source = core ? null : this.publishers.found.find(item => item.plugin?.key === pluginKey && item.configChoices);
    if (!core && !source) return { options: [], problem: 'Turn the plugin on to load these options.' };
    let raw: unknown;
    try { raw = core ? await core : await source!.configChoices!(field.key, dependencies); }
    catch (error) { log(`[panel] ${pluginKey} options for ${field.key} unavailable: ${(error as Error).message}`); return { options: [], problem: 'The options could not be loaded. Try again.' }; }
    return normalizeConfigChoices(raw);
  }

  /**
   * A changed `choice` value must be one the plugin offers now for the values it depends on (as they will be saved). An
   * unchanged value, also one no longer offered, and an empty value are kept: Settings flags those instead.
   */
  async checkChoiceValues(plugin: { key: string; id: string }, fields: PluginSetting[], changes: unknown, revision: unknown): Promise<void> {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !fields.some(field => field.type === 'choice')) return;
    const current = await readUserPluginConfigState(this.host.workspace, plugin.id, fields).catch(() => null);
    if (!current || current.revision !== revision) return; // the save itself reports the conflict
    const next = { ...current.values, ...(changes as Record<string, SettingValue>) };
    for (const field of fields.filter(item => item.type === 'choice' && Object.hasOwn(changes, item.key))) {
      const value = (changes as Record<string, unknown>)[field.key];
      if (value === '' || value === current.values[field.key]) continue;
      if (typeof value !== 'string') continue; // the save rejects it with the field's name
      const dependencies = Object.fromEntries((field.dependsOn ?? []).filter(key => next[key] !== undefined).map(key => [key, next[key]]));
      const { options } = await this.withPluginServices(() => this.pluginConfigChoices(plugin.key, fields, field.key, dependencies));
      if (!options.some(option => option.value === value)) throw new HttpError(400, `${field.label}: choose one of the offered options`, { fields: [{ field: field.key, message: `${field.label}: choose one of the offered options` }] });
    }
  }

  /** Declared user configuration for Settings; a malformed file is reported, never replaced. */
  async pluginConfigView(plugin: { id: string; meta: { config?: PluginSetting[] } }): Promise<{ config?: PluginSetting[]; configValues?: Record<string, SettingValue>; configRevision?: string; configProblem?: string }> {
    const fields = plugin.meta.config;
    if (!fields?.length) return {};
    try {
      const state: UserPluginConfigState = await readUserPluginConfigState(this.host.workspace, plugin.id, fields);
      return { config: fields, configValues: state.values, configRevision: state.revision };
    } catch (error) { return { config: fields, configProblem: (error as Error).message }; }
  }

  // ---- Timing seams the panel sets (tests replace them through Panel) ---------------------------------------------------
  statusDrainMs = STATUS_DRAIN_MS;
  serviceCloseMs = 5_000;
}
