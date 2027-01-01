import fs from 'node:fs/promises';
import path from 'node:path';
import { isAppVersion } from '@app/runtime/core';
import { defaultIcon } from '@xr-build/app-icon';
import { projectFile } from '../../embedded-projects.ts';
import { packageIdentityOf } from '../../package-identity.ts';
import type { Packaging } from '../packaging/contracts.ts';
import { projectPreviewRoute } from '../../project-build.ts';
import { assertWritablePath } from '../../project-access.ts';
import { projectStateKey, readProjectRunSettings, withRunSettings } from '../../project-run-settings.ts';
import { log } from '../../env.ts';
import { pluginApiPath } from '../../plugin-api-location.ts';
import { resolvedPluginBinDirs, type listProviders } from '../../host-build.ts';
import { liveRuntimeFor } from '../../runtime-mirror.ts';
import { nativeInputDocumentPolicy, nativeInputKinds } from '../../recorded-input-policy.ts';
import type { ManagedInputRoute } from '../../managed-recorded-input.ts';
import { effectiveSettings } from '../../plugin-manager.ts';
import { discoverProjectCatalog, pluginOwnsPath, pluginPreferenceValues, resolvePluginCatalog } from '../../extension-catalog.ts';
import { HttpError } from '../../http.ts';
import type { RoleSelection } from '../../packagers.ts';
import { buildTargetOf, isArchivedId, selectionOf, type Manifest, type Project } from '../../projects.ts';
import type { MonitorPlacement } from '../../run-local-bindings.ts';
import { projectRunOperation, type AdmittedRunSettings } from '../../run-operation-snapshot.ts';
import type { LaunchState } from '../../launch-blockers.ts';

/** The Panel reads a launch's description takes: each is read when used, so a test that replaces a Panel member is still seen. */
export interface LaunchDescriptionPorts {
  repo: string;
  workspace: string;
  projects: string;
  instanceId: string;
  panelUrl(): string | null;
  nativeProviders(repo: string, workspace: string): ReturnType<typeof listProviders>;
  /** The config of a run the packaging and run descriptions share: Panel's member, so a replaced one answers. */
  runtimeConfig(m: Manifest, selection: RoleSelection, desktop?: { fullscreen: boolean; monitor?: MonitorPlacement }): ReturnType<LaunchDescription['runtimeConfig']>;
  packagingOf(m: Manifest | null): Packaging;
  packagingChoicesOf(m: Manifest | null): Record<string, Packaging>;
  writableRoot(p: Project): string;
  manifestOf(p: Project): Manifest;
  savedManifest(p: Project): Promise<Manifest>;
  activeRun(): { projectId: string; manifest: Manifest } | null;
  runner: { readonly busy: boolean; on(event: 'state', listener: (state: { phase: string }) => void): unknown; off(event: 'state', listener: (state: { phase: string }) => void): unknown };
  retryDeferredRefresh(): void;
  launchReadings(): LaunchReadings;
}

/** What Panel knows about its own preparation work when a launch asks whether anything blocks it. */
export interface LaunchReadings {
  restartPending: boolean;
  changingPlugins: boolean;
  preparingRebuild: boolean;
  maintainingCache: boolean;
  servicesPending: boolean;
  servicesProblem: LaunchState['servicesProblem'];
  servicesNeedRestart: boolean;
  preparingNativeRun: boolean;
  preparingPreview: boolean;
}

/** An app may ask for the microphone when it declares Voice Assistant, the library that listens: on Desktop and in Browser. */
export function declaresMicrophone(m: Manifest): boolean {
  return Object.hasOwn(m.componentLibraries ?? {}, 'bundled:voice-assistant');
}

/**
 * What a launch is made of before the host or the browser starts: the runtime config and host arguments, the app as the
 * launch uses it, the environment of its dev script, and the hold a running host keeps on a project's lock.
 */
export class LaunchDescription {
  private readonly ports: LaunchDescriptionPorts;
  constructor(ports: LaunchDescriptionPorts) { this.ports = ports; }

  async runtimeConfig(m: Manifest, selection: RoleSelection, desktop?: { fullscreen: boolean; monitor?: MonitorPlacement }): Promise<RoleSelection & { plugins: Record<string, unknown>; debugTopics: import('../../debug-topic-contract.ts').PluginDebugConfig; inUse?: import('../../debug-topic-contract.ts').InputInUseConfig; microphone?: true }> {
    const plugins = structuredClone(m.plugins ?? {}) as Record<string, unknown>;
    const catalog = await resolvePluginCatalog(this.ports.workspace, this.ports.repo), prefs = catalog.prefs;
    const providers = await this.ports.nativeProviders(this.ports.repo, this.ports.workspace);
    const chosen = new Set([selection.input, ...selection.inputs ?? [], selection.display, selection.platform]);
    for (const provider of providers.providers.filter((p) => !p.builtin && p.path && chosen.has(p.name))) {
      const plugin = catalog.selected.find(plugin => pluginOwnsPath(plugin, provider.path!));
      if (!plugin) continue;
      const fields = plugin.meta.settings ?? [];
      if (fields.length) plugins[provider.name] = { ...effectiveSettings(fields, pluginPreferenceValues(plugin, prefs)), ...((plugins[provider.name] as Record<string, unknown> | undefined) ?? {}) };
    }
    const desktopSettings = { ...plugins.desktop as Record<string, unknown> | undefined };
    // Only an admitted placement names a screen of this machine; an app never does.
    delete desktopSettings.managedMonitor;
    if (desktop && selection.display === 'desktop')
      plugins.desktop = { ...desktopSettings, fullscreen: desktop.fullscreen, monitor: 0, ...(desktop.monitor?.kind === 'bound' ? { managedMonitor: desktop.monitor.targetKey } : {}) };
    const { selectedPluginDebugTopics, selectedInputInUse } = await import('../../debug-topic-contract.ts');
    const inUse = selectedInputInUse(catalog, providers.providers, [selection.input, ...selection.inputs ?? []]);
    const microphone = declaresMicrophone(m);
    return { ...selection, plugins, debugTopics: selectedPluginDebugTopics(catalog, providers.providers, chosen), ...(Object.keys(inUse).length ? { inUse } : {}), ...(microphone ? { microphone: true as const } : {}) };
  }

  /**
   * app-host options from the manifest: the providers and their plugin sections as a config file
   * (--config; the host reads `{ input, display, platform, plugins }`), the host section and the icon.
   */
  async hostArgs(p: Project, m: Manifest, desktop: { fullscreen: boolean; monitor?: MonitorPlacement } | undefined, selection: RoleSelection, versionFrom?: string): Promise<string[]> {
    const { repo, workspace } = this.ports;
    const h = m.host ?? {};
    if (h.args?.some(arg => /^--plugin\.desktop\.managedMonitor/.test(arg))) throw new HttpError(409, 'Choose the monitor in Run, not in the host arguments');
    if (h.args?.some(arg => /^--(?:input|config)=/.test(arg))) throw new HttpError(409, 'Choose the hand provider in Hands, not host input/config arguments');
    const key = projectStateKey(repo, p);
    const state = path.join(workspace, 'build', 'project-state', key);
    const config = path.join(state, `${this.ports.instanceId}.json`);
    assertWritablePath(repo, workspace, config);
    await fs.mkdir(state, { recursive: true });
    // A run shows the version its package would be built with (host info `appVersion`): the one app.json gives its Build
    // platform, else the version the Build tab shows for it (the packager's default). None when nothing is packaged.
    const packaging = (versionFrom ? this.ports.packagingChoicesOf(m)[versionFrom] : undefined) ?? this.ports.packagingOf(m);
    const appVersion = packaging.available ? packageIdentityOf(m, packaging.platform, packaging.fields, packaging.publishedOnly).version
      : (m.plugins?.[packaging.platform] as Record<string, unknown> | undefined)?.version;
    await fs.writeFile(config, JSON.stringify({ ...await this.ports.runtimeConfig(m, selection, desktop), ...(isAppVersion(appVersion) ? { appVersion } : {}) }, null, 2));
    const providers = await this.ports.nativeProviders(repo, workspace);
    if (providers.unsafe || providers.error && (await resolvedPluginBinDirs(repo, workspace)).length)
      throw new HttpError(409, providers.error ?? 'Native provider discovery is unsafe');
    const args: string[] = [`--config=${config}`, ...(providers.pluginBins ?? []).map((d) => `--plugin-dir=${d}`)];
    if (h.recordHands) {
      const file = p.readOnly ? path.join(state, 'recordings', path.basename(h.recordHands)) : path.resolve(p.dir, h.recordHands);
      assertWritablePath(repo, p.readOnly ? workspace : this.ports.writableRoot(p), file);
      await fs.mkdir(path.dirname(file), { recursive: true });
      args.push(`--record-hands=${file}`);
    }
    const icon = m.icon ? await projectFile(p, m.icon).catch((error: HttpError) => { if (error.status === 404) return null; throw error; }) : null;
    if (icon && (await fs.access(icon).then(() => true, () => false))) args.push(`--icon=${icon}`);
    else if (!m.icon && ((m.iconColor && m.iconColor !== 'blue') || (m.iconShape && m.iconShape !== 'sphere'))) {
      // The host's built-in icon is the blue sphere; any other generated default goes in as a PNG.
      const file = path.join(state, `default-${m.iconColor ?? 'blue'}-${m.iconShape ?? 'sphere'}.png`);
      assertWritablePath(repo, workspace, file);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, defaultIcon(256, m.iconColor, m.iconShape));
      args.push(`--icon=${file}`);
    }
    args.push(...(h.args ?? []));
    return args;
  }

  /**
   * An embedded project's dev server follows the core runtime live: its working generation vendors the runtime as
   * RUNTIME_PACKAGE, and that copy is mirrored from the core while the dev server runs. Custom projects (their own
   * runtime/ copy) and projects without a vendored runtime get nothing.
   */
  liveRuntime(p: Project): Promise<{ source: string; target: string } | undefined> {
    return liveRuntimeFor(this.ports.repo, p.workingRoot);
  }

  /** Environment of an app script: the core source tree supplying its SDK. */
  appEnv(): Record<string, string> {
    return { XRB_CORE: this.ports.repo, XRB_PLUGIN_API: pluginApiPath(this.ports.repo) };
  }

  /** The app as a launch uses it: its own settings, a bundled app's personal ones, and over them the admitted Run choices. */
  async launchManifest(p: Project, settings: AdmittedRunSettings): Promise<Manifest> {
    const manifest = projectRunOperation(this.ports.manifestOf(p), settings);
    if (!p.readOnly) return manifest;
    const personal = await readProjectRunSettings(this.ports.repo, this.ports.workspace, p, { selection: { inputs: manifest.inputs, display: manifest.display, handPreset: settings.hands?.presetId } });
    return projectRunOperation(withRunSettings(p, personal).manifest!, settings);
  }

  /** The running app as it was admitted; another app as it is. */
  runningManifest(p: Project): Manifest {
    const active = this.ports.activeRun();
    return active?.projectId === p.id ? active.manifest : this.ports.manifestOf(p);
  }

  holdProjectRun(release: () => Promise<void>): boolean {
    const { runner } = this.ports;
    if (!runner.busy) return false;
    const idle = (state: { phase: string }) => {
      if (state.phase !== 'idle') return;
      runner.off('state', idle);
      void release().then(() => this.ports.retryDeferredRefresh(), error => log(`[panel] Could not release project lock: ${(error as Error).message}`));
    };
    runner.on('state', idle);
    return true;
  }

  launchState(): LaunchState {
    const r = this.ports.launchReadings();
    return {
      restartPending: r.restartPending, changingPlugins: r.changingPlugins || r.preparingRebuild, maintainingCache: r.maintainingCache,
      servicesPending: r.servicesPending, servicesProblem: r.servicesProblem, servicesNeedRestart: r.servicesNeedRestart,
      preparingNativeRun: r.preparingNativeRun, preparingPreview: r.preparingPreview,
    };
  }

  async nativeRecordedDocument(url: string, root: ManagedInputRoute): Promise<ManagedInputRoute | null> {
    const panelUrl = this.ports.panelUrl();
    if (!panelUrl) return null;
    const origin = new URL(panelUrl).origin;
    const ownRoot = nativeInputDocumentPolicy(url, root, origin, []); if (ownRoot) return ownRoot;
    const page = new URL(url); if (page.origin !== origin || !page.pathname.startsWith('/preview/')) return null;
    const catalog = await discoverProjectCatalog(this.ports.repo, this.ports.workspace, this.ports.projects);
    const children = [];
    for (const { project: p } of catalog.projects) {
      if (isArchivedId(p.id) || !p.manifest || p.stateProblem || buildTargetOf(p.manifest) === 'webxr') continue;
      const prefix = projectPreviewRoute(p);
      let enabledKinds: string[] = [], label = p.manifest.name;
      if (page.pathname.startsWith(prefix)) {
        const m = await this.ports.savedManifest(p); enabledKinds = nativeInputKinds(selectionOf(m).inputs ?? []); label = m.name;
      }
      children.push({ prefix, generations: p.origin === 'bundled', appId: p.id,
        label: label.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 160).trim() || 'App', enabledKinds });
    }
    return nativeInputDocumentPolicy(url, root, origin, children);
  }
}
