// The app's Run settings as the panel serves them: one view per app with its receipt, and one scoped, revision-checked action
// per edit. The service finds the app again in the current catalog for every call, so a moved or replaced folder is noticed.
import { copyControllerSchemasToRunPresets } from './controller-presets-copy.ts';
import type { DebugOperationState } from './debug-layouts.ts';
import { discoverProjectCatalog, scopedProjectFolder } from './extension-catalog.ts';
import type { HandRegistry } from './hand-providers.ts';
import { HttpError } from './http.ts';
import type { EventBus } from './platform/events.ts';
import type { Monitor } from './monitors.ts';
import { buildChoice, manifestOn } from '../ui/shared/models/portable-run-adapter.ts';
import { isRunPlatform } from './portable-run-plugins.ts';
import { checkPortableRunAppScope, copyPortableRunPresetToWorkingCopy, mutatePortableRunLibrary, readPortableRunWorkingCopy, resetReplacedPortableRunApp, writePortableRunWorkingCopy, type LibraryEdit, type PortableRunAppScope, type PortableRunLibrary, type PortableRunReset } from './portable-run-store.ts';
import type { MonitorChoice, PortableRunValues, RunPlatform } from './portable-run-values.ts';
import { liveId, type Manifest, type Project } from './projects.ts';
import { readAppAiSettings, resolveAppAiStorage, saveAppAiSettings, type AppAiSettingsView } from './app-ai-settings.ts';
import { aiPackagingWarning } from './app-ai.ts';
import type { AgentsServiceV1, AiAvailability, AppAiSettings } from './agents-contract.ts';
import { firstRoute } from '../ui/shared/models/app-ai-choices.ts';
import type { PluginServicesAvailability } from './plugin-services-availability.ts';
import type { RunRegistry } from './run-declarations.ts';
import { bindMonitor, MonitorHandles, readMonitorBindings, type MonitorOption } from './run-local-bindings.ts';
import { readActiveRunSlot, readRunLocalSettings, RUN_LOCAL_COMPANIONS, runSlotSeed, saveActiveRunSlot, saveRunLocalSettings, type ActiveRunSlot } from './run-local-settings.ts';
import { captureRunOperation, readRunIntentView, type RunSurface, readSavedRunManifest, recheckRunCapabilities, type AdmittedRunSettings, type RunDisplay, type RunOperation, type RunOperationSources, type RunSettingsReceipt, type RunSettingsView } from './run-operation-snapshot.ts';

const effectiveAiSettings = (settings: AppAiSettings, offers: AiAvailability, storageChosen: boolean) =>
  offers.storeOffers ? { ...settings, ...firstRoute(settings, offers.storeOffers, storageChosen) } : settings;

/** How many chosen Debug layouts still exist; null while the Debug library is unavailable (nothing is known deleted then). */
function debugLayoutCount(view: RunSettingsView): number | null {
  if (view.missingLayouts === null) return null;
  const ids = (view.values as { debug?: { layoutIds?: string[] } }).debug?.layoutIds ?? [];
  return ids.filter(id => !view.missingLayouts!.includes(id)).length;
}

const layoutIdsOf = (values: unknown): unknown => (values as { debug?: { layoutIds?: unknown } } | null)?.debug?.layoutIds;
type DebugValues = { debug?: { layoutIds?: unknown; overlay?: unknown } };
/** The values with Desktop's stored Debug overlay switched to `enabled`, every other choice kept. */
const withOverlay = (values: unknown, enabled: boolean): DebugValues => ({ ...values as DebugValues, debug: { ...(values as DebugValues).debug, overlay: enabled } });
/** Whether a write or an Apply over the shown library names Debug layouts; other actions never choose any. */
function choosesLayouts(view: RunSettingsView, action: string, request: Record<string, unknown>): boolean {
  const named = (ids: unknown) => Array.isArray(ids) && ids.length > 0;
  if (action === 'write') return named(layoutIdsOf(request.values));
  if (action !== 'apply' || request.libraryRevision !== view.libraryRevision) return false;
  return named(layoutIdsOf(view.presets.find(preset => preset.id === request.presetId)?.values));
}

/** What the panel knows of the machine; each is asked for again whenever it decides something. */
export interface RunCapabilitySources {
  owners(): RunRegistry;
  hands(): Promise<HandRegistry>;
  displays(): Promise<RunDisplay[]>;
  monitors(): Promise<Monitor[]>;
  debug(): Promise<DebugOperationState | null>;
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Run settings request must be an object');
  return value as Record<string, unknown>;
};
/** The request's fields, all of them named by the action. */
function fields(value: unknown, allowed: string[]): Record<string, unknown> {
  const body = object(value);
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new HttpError(400, 'Run settings request contains an unsupported field');
  return body;
}
const text = (value: unknown, label: string): string => { if (typeof value !== 'string') throw new HttpError(400, `${label} required`); return value; };
const surfaceOf = (value: unknown): RunSurface => { if (value === undefined || value === 'run') return 'run'; if (value === 'build') return 'build'; throw new HttpError(400, 'Run settings surface is invalid'); };
const platformOf = (value: unknown): RunPlatform => { if (!isRunPlatform(value)) throw new HttpError(400, 'Run platform is invalid'); return value; };

export class RunSettings {
  private readonly core: string;
  private readonly workspace: string;
  private readonly projects: string;
  private readonly hub: EventBus;
  private readonly machine: RunCapabilitySources;
  private readonly handles = new MonitorHandles();
  /** Whether this app runs now: its saved overlay switch then stays as it is. */
  private readonly running: (projectId: string) => boolean;
  private readonly agents: () => AgentsServiceV1 | null;
  /** Whether the panel's plugin services are away (a reload, or a rebuild they wait for): the AI plugin then cannot be asked. */
  private readonly pluginServicesAvailability: () => PluginServicesAvailability;
  constructor(options: { core: string; workspace: string; projects: string; hub: EventBus; machine: RunCapabilitySources; running: (projectId: string) => boolean; agents: () => AgentsServiceV1 | null; pluginServicesAvailability: () => PluginServicesAvailability }) {
    ({ core: this.core, workspace: this.workspace, projects: this.projects, hub: this.hub, machine: this.machine, running: this.running, agents: this.agents, pluginServicesAvailability: this.pluginServicesAvailability } = options);
  }
  private async app(id: string, scoped = false) {
    const catalog = await discoverProjectCatalog(this.core, this.workspace, this.projects, scoped ? scopedProjectFolder(id) : undefined), selected = catalog.projects.find(entry => entry.key === id || entry.project.id === id);
    if (!selected) throw new HttpError(404, `no project ${id}`);
    return { scope: await checkPortableRunAppScope(this.core, this.projects, selected, catalog), key: liveId(selected.key), project: selected.project };
  }
  private sources(p: Project, scoped = false): RunOperationSources {
    return { core: this.core, workspace: this.workspace, app: () => this.app(p.key ?? p.id, scoped), ...this.machine };
  }
  private changed(p: Project) { this.hub.emit('run-settings-changed', { projectId: p.id }); }

  view(p: Project, surface: RunSurface = 'run'): Promise<RunSettingsView> { return readRunIntentView(this.sources(p), surface); }
  /** Paint a Run platform before it is selected. No preview authorizes an operation or changes the slot. */
  async preview(p: Project, platform: RunPlatform): Promise<Omit<RunSettingsView, 'receipt'>> {
    const { receipt: _receipt, ...shown } = await readRunIntentView(this.sources(p), 'run', platform);
    return shown;
  }
  /** The app with its saved Run choices, for a page opened without a launch. */
  savedManifest(p: Project): Promise<Manifest> { return readSavedRunManifest(this.sources(p)); }
  /** Admit one operation over exactly what `receipt` showed; callers inside the server have none. */
  capture(p: Project, operation: RunOperation, receipt?: RunSettingsReceipt): Promise<AdmittedRunSettings> { return captureRunOperation(this.sources(p, operation === 'headset-run'), operation, receipt); }
  recheck(snapshot: AdmittedRunSettings): Promise<void> { return recheckRunCapabilities(snapshot, this.machine); }

  /** The app on the platform Build makes, with its own settings there. */
  async deliveryManifest(p: Project): Promise<Manifest> {
    const manifest = p.manifest!;
    return manifestOn(manifest, buildChoice(manifest));
  }
  async slot(p: Project): Promise<ActiveRunSlot> {
    const { scope, project } = await this.app(p.key ?? p.id);
    return readActiveRunSlot(this.workspace, scope, runSlotSeed(project.manifest));
  }
  async saveSlot(p: Project, body: unknown): Promise<ActiveRunSlot> {
    const { platform, revision } = fields(body, ['platform', 'revision']), { scope, project } = await this.app(p.key ?? p.id);
    const saved = await saveActiveRunSlot(this.workspace, scope, platform, revision, runSlotSeed(project.manifest));
    this.changed(p);
    return saved;
  }

  /** One edit of one platform's own values. A named preset is only ever copied from, never written here. */
  async edit(p: Project, body: unknown): Promise<RunSettingsView> {
    const { action } = object(body), keys: Record<string, string[]> = { write: ['values'], clear: [], apply: ['presetId', 'libraryRevision'], monitor: ['handle'] };
    if (typeof action !== 'string' || !Object.hasOwn(keys, action)) throw new HttpError(400, 'Run settings action is invalid');
    const request = fields(body, ['action', 'platform', 'surface', 'revision', ...keys[action]]), platform = platformOf(request.platform), revision = text(request.revision, 'App Run settings revision'), surface = surfaceOf(request.surface);
    const { scope } = await this.app(p.key ?? p.id), before = platform === 'desktop' ? await this.view(p, surface) : null;
    // An unknown library (null) is not an empty one.
    const shown = (view: RunSettingsView | null) => view?.platform === 'desktop' ? debugLayoutCount(view) : null;
    // With no layout shown the overlay must be Off: it shows again only when switched on with layouts chosen. The rule holds for
    // the overlay stored with the values and for the app's own choice that earlier versions kept on this computer
    // (`defaults.overlay`). That one is saved Off before a current edit that chooses layouts, so a refused or interrupted
    // selection never leaves a new choice with the overlay On. A stale request is left to be refused untouched.
    if (before?.defaults.overlay && shown(before) === 0 && revision === before.workingRevision && choosesLayouts(before, action, request)) {
      await this.overlayOff(scope, before.localRevision);
      this.changed(p);
    }
    if (action === 'apply') await copyPortableRunPresetToWorkingCopy(this.workspace, scope, platform, { presetId: text(request.presetId, 'Run preset'), libraryRevision: text(request.libraryRevision, 'Run preset library revision') }, revision);
    else if (action === 'clear') await writePortableRunWorkingCopy(this.workspace, scope, platform, revision, { action: 'clear' });
    else {
      const entry = (await readPortableRunWorkingCopy(this.workspace, scope)).entries[platform];
      let values = action === 'monitor' ? await this.withMonitor(platform, entry?.values ?? {}, request.handle) : request.values;
      // A stored overlay On is written Off with the edit that leaves no layout shown, or that chooses layouts after none was.
      if (action === 'write' && before && (values as DebugValues | null)?.debug?.overlay === true && (shown(before) === 0 || await this.layoutsShown(values) === 0)) values = withOverlay(values, false);
      await writePortableRunWorkingCopy(this.workspace, scope, platform, revision, { action: 'write', values, ...(entry?.previousPresetId ? { previousPresetId: entry.previousPresetId } : {}) });
    }
    const after = await this.view(p, surface);
    // An edit that leaves no Debug layout, or chooses one after there was none, turns the app's own overlay Off before it is
    // answered. A preset that stores the overlay On with its layouts turns it on; with none of them shown it draws nothing.
    if (after.defaults.overlay && before && (shown(after) === 0 || shown(before) === 0 && shown(after) !== null)) {
      await this.overlayOff(scope, after.localRevision);
      this.changed(p);
      return this.view(p, surface);
    }
    this.changed(p);
    return after;
  }
  /** Saves the overlay Off; a local revision changed meanwhile (another write of the switch) is read again, twice at most. */
  private async overlayOff(scope: PortableRunAppScope, revision: string): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try { await saveRunLocalSettings(this.workspace, scope, false, revision); return; }
      catch (error) {
        if (!(error instanceof HttpError && error.status === 409) || attempt >= 2) throw error;
        const current = await readRunLocalSettings(this.workspace, scope);
        if (!current.debugOverlayEnabled) return;
        revision = current.revision;
      }
    }
  }
  /** The values with a screen picked from this panel's list. The screen is remembered first, so a saved slot always means one. */
  private async withMonitor(platform: RunPlatform, saved: PortableRunValues, handle: unknown): Promise<PortableRunValues> {
    if (platform === 'headset') throw new HttpError(400, 'A headset has no monitor choice');
    const monitor = handle === 'primary' ? 'primary' : (await bindMonitor(this.core, this.workspace, this.handles.resolve(handle, await this.machine.monitors()))).slotId;
    const values = saved as PortableRunValues<'desktop'>;
    return { ...values, general: { ...values.general, ...(platform === 'desktop' ? { display: 'desktop' as const } : {}), monitor: monitor as MonitorChoice } };
  }
  /** How many of the values' Debug layouts exist; null while the Debug library is unavailable. */
  private async layoutsShown(values: unknown): Promise<number | null> {
    const library = await this.machine.debug(), ids = layoutIdsOf(values);
    if (!library) return null;
    return Array.isArray(ids) ? ids.filter(id => library.layouts.some(layout => layout.id === id)).length : 0;
  }
  /** Desktop's Debug overlay switch: a Run value like the others, written over the working revision `revision`. */
  async saveOverlay(p: Project, body: unknown): Promise<RunSettingsView> {
    const { enabled, revision, surface: shown } = fields(body, ['enabled', 'revision', 'surface']), surface = surfaceOf(shown);
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'The Debug overlay switch must be on or off');
    if (this.running(p.id)) throw new HttpError(409, 'The app is running; its saved Debug overlay changes only while it is stopped');
    const view = await this.view(p, surface);
    if (view.platform !== 'desktop') throw new HttpError(409, 'The Debug overlay is a Desktop Run setting; choose Desktop to change it');
    if (enabled && debugLayoutCount(view) === 0) throw new HttpError(409, 'Choose a Debug preset to turn the overlay on');
    return this.edit(p, { action: 'write', platform: 'desktop', revision, ...(shown === undefined ? {} : { surface: shown }), values: withOverlay(view.values, enabled) });
  }
  /** The app's AI settings by project id; the app route reads them on every call, so a save applies to the run at once. */
  async appAiSettings(id: string, effective = false): Promise<AppAiSettings> {
    const saved = await readAppAiSettings(this.workspace, (await this.app(id)).scope), service = this.agents();
    const settings = await resolveAppAiStorage(saved.settings, service);
    if (!effective || !settings.enabled || !service) return settings;
    const offer = await service.availability(settings.storage ?? 'this-pc');
    return effectiveAiSettings(settings, offer, saved.storageChosen);
  }
  /**
   * The settings and what the AI plugin offers to fill their choices; unavailable carries the reason. `servicesAbsent`
   * marks an answer without the plugin that says nothing about it: the page keeps what it knew of the providers.
   */
  async aiView(p: Project, saved?: AppAiSettingsView) {
    const view = saved ?? await readAppAiSettings(this.workspace, (await this.app(p.key ?? p.id)).scope);
    const services = this.pluginServicesAvailability();
    if (services.servicesAbsent) return { ...view, providers: [], available: false, reason: 'The AI plugin is off or unavailable.', ...services };
    const service = this.agents();
    if (!service) return { ...view, providers: [], available: false, storeProviders: { 'this-pc': false, cloudflare: false }, reason: 'The AI plugin is off or unavailable.', ...this.pluginServicesAvailability() };
    try {
      const settings = await resolveAppAiStorage(view.settings, service);
      await service.reconcileCloudflareOffers?.();
      const offer = await service.availability(settings.storage ?? 'this-pc');
      const effective = effectiveAiSettings(settings, offer, view.storageChosen);
      return { ...view, settings, ...offer, packagingWarning: aiPackagingWarning(effective, () => !!service.relay?.address()) };
    } catch (error) {
      if ((error as Error).name !== 'Refusal' && !(error instanceof HttpError && error.status === 409)) throw error;
      return { ...view, providers: [], available: false, reason: (error as Error).message,
        storeProviders: { 'this-pc': null, cloudflare: null }, storeOffers: { 'this-pc': null, cloudflare: null } };
    }
  }
  async saveAi(p: Project, body: unknown) {
    const { settings, revision, selectRoute } = fields(body, ['settings', 'revision', 'selectRoute']);
    const saved = await saveAppAiSettings(this.workspace, (await this.app(p.key ?? p.id)).scope, settings, revision, this.agents(), selectRoute === true);
    this.changed(p);
    return this.aiView(p, saved);
  }
  /**
   * After the app's folder was replaced by another of the same name: removes only the Run documents that folder left, never this
   * folder's own. Needs the explicit confirmation and a stopped app.
   */
  async resetReplaced(p: Project, body: unknown): Promise<PortableRunReset> {
    const { confirm } = fields(body, ['confirm']);
    if (confirm !== 'replaced-app') throw new HttpError(400, 'Confirm the reset of Run settings left by a replaced app folder');
    if (this.running(p.id)) throw new HttpError(409, 'The app is running; reset its Run settings while it is stopped');
    const reset = await resetReplacedPortableRunApp(this.workspace, (await this.app(p.key ?? p.id)).scope, RUN_LOCAL_COMPANIONS);
    this.changed(p);
    return reset;
  }
  /** The Debug layout library changed: every Desktop receipt binds its revision, so every open page reads its Run settings again. */
  debugLibraryChanged(): void { this.hub.emit('run-settings-changed', {}); }
  /** Copies the workspace's controller schemas into its Headset Run presets once; open pages then read their Run settings again. */
  async copyControllerSchemas(): Promise<string[]> {
    const added = await copyControllerSchemasToRunPresets(this.core, this.workspace);
    if (added.length) this.hub.emit('run-settings-changed', {});
    return added;
  }
  async editLibrary(body: unknown): Promise<PortableRunLibrary & { createdId?: string }> {
    const { platform, revision, edit } = fields(body, ['platform', 'revision', 'edit']);
    const saved = await mutatePortableRunLibrary(this.core, this.workspace, platformOf(platform), text(revision, 'Run preset library revision'), object(edit) as unknown as LibraryEdit);
    this.hub.emit('run-settings-changed', {});
    return saved;
  }
  async monitors(): Promise<MonitorOption[]> {
    const [monitors, { bindings }] = await Promise.all([this.machine.monitors(), readMonitorBindings(this.core, this.workspace)]);
    return this.handles.options(monitors, bindings);
  }

  /** Routes under /api/projects/<id>/; undefined when this is not one of them. */
  async projectRoute(method: string, p: Project, rest: string[], body: () => Promise<unknown>): Promise<unknown> {
    const route = `${method} ${rest.join('/')}`;
    if (route === 'GET active-run-slot') return this.slot(p);
    if (route === 'PUT active-run-slot') return this.saveSlot(p, await body());
    if (route === 'GET portable-run') return this.view(p);
    if (route === 'GET portable-run/build') return this.view(p, 'build');
    if (method === 'GET' && rest[0] === 'portable-run' && rest[1] === 'platform' && rest.length === 3) return this.preview(p, platformOf(rest[2]));
    if (route === 'PUT portable-run') return this.edit(p, await body());
    if (route === 'PUT portable-run/overlay') return this.saveOverlay(p, await body());
    if (route === 'GET ai') return this.aiView(p);
    if (route === 'PUT ai') return this.saveAi(p, await body());
    if (route === 'POST portable-run/reset') return this.resetReplaced(p, await body());
    return undefined;
  }
}
