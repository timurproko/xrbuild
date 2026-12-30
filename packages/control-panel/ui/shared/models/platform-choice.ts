// UI-only platform choices. The project manifest still stores target and platform separately.
export interface PlatformManifest { target?: string; platform?: string; display?: string; input?: string; inputs?: string[]; plugins?: Record<string, unknown>; platformSettings?: Record<string, object> }
export interface PlatformPluginFacts {
  disabled?: Array<{ role: string; name: string }>;
  providers?: Array<{ role: string; name?: string }>;
  packagers?: string[];
  headsetPlatforms?: string[];
  packagerLabels?: Record<string, string>;
  standaloneTargets?: string[];
}
export interface PlatformChoices { options: string[]; labels: Record<string, string>; selected: string; warning: string }

const labelOf = (name: string): string => name.length <= 2 ? name.toUpperCase() : name[0]!.toUpperCase() + name.slice(1);
const valueOf = (target: string, name = ''): string => `${target}:${name}`;

/**
 * A packager's name as its platform button shows it, for every text that names one: also before /api/plugins answers,
 * when there is no plugin label yet. The core desktop packager is the default host target, whose button reads Desktop.
 */
export function packagerLabel(name: string, plugins: PlatformPluginFacts | null | undefined): string {
  if (name === 'desktop-package') return 'Desktop';
  return plugins?.packagerLabels?.[name] || labelOf(name);
}


/** The platform tab a manifest selects ("host:", "host:<platform>", "webxr:", "webxr:<platform>"). */
export function platformChoiceOf(manifest: Pick<PlatformManifest, 'target' | 'platform'> | null | undefined): string {
  return valueOf(manifest?.target === 'webxr' ? 'webxr' : 'host', manifest?.platform ?? '');
}

export function platformChoices(manifest: PlatformManifest, plugins: PlatformPluginFacts | null = {}, surface = 'all'): PlatformChoices {
  plugins ??= {}; // Not loaded yet, or unavailable while the panel restarts.
  const disabled = new Set((plugins.disabled ?? []).filter((p) => p.role === 'platform').map((p) => p.name));
  const runtime = new Set((plugins.providers ?? []).filter((p): p is { role: string; name: string } => p.role === 'platform' && !!p.name && p.name !== 'standalone').map((p) => p.name));
  const packagers = new Set(plugins.packagers ?? []);
  const webxrPackagers = new Set(plugins.headsetPlatforms ?? []);
  const hostPackagers = new Set([...packagers].filter((name) => !webxrPackagers.has(name)));
  const host = surface === 'display' ? new Set<string>() : surface === 'build' ? hostPackagers : new Set([...runtime, ...hostPackagers]);
  // Headset is configurable on Run even though transport launch remains unavailable.
  const webxr = webxrPackagers;
  const label = (name: string): string => packagerLabel(name, plugins);
  const standaloneTargets = new Set(plugins.standaloneTargets ?? []);
  // The core desktop packager makes the default host target distributable as well as runnable.
  const options = [valueOf('host')];
  // Browser is a Develop-only local preview. Build lists only package-capable targets.
  if (standaloneTargets.has('webxr') && surface !== 'build') options.push(valueOf('webxr'));
  const labels: Record<string, string> = { 'host:': 'Desktop', 'webxr:': 'Browser' };
  for (const [target, names] of [['host', host], ['webxr', webxr]] as const) {
    for (const name of [...names].sort()) {
      if (disabled.has(name)) continue;
      const value = valueOf(target, name);
      options.push(value);
      labels[value] = label(name) + (host.has(name) && webxr.has(name) ? ` (${target === 'host' ? 'Desktop' : 'WebXR'})` : '');
    }
  }
  const target = manifest.target === 'webxr' ? 'webxr' : 'host';
  const name = disabled.has(manifest.platform as string) ? '' : manifest.platform ?? '';
  const selected = valueOf(target, name);
  let warning = '';
  if (!options.includes(selected)) {
    if (name) {
      const other = target === 'host' ? webxr : host;
      warning = other.has(name) ? `${label(name)} requires ${target === 'host' ? 'WebXR' : 'Desktop'}` : `${label(name)} unavailable`;
      labels[selected] = `${label(name)} (unavailable)`;
    } else {
      warning = `${labels[selected] ?? target} unavailable`;
      labels[selected] = `${labels[selected] ?? target} (unavailable)`;
    }
    if (surface === 'all') options.push(selected); // The unfiltered editor keeps unavailable identities readable.
  }
  return { options, labels, selected, warning };
}

export function selectPlatform<T extends PlatformManifest>(manifest: T, choice: string): T {
  const match = /^(host|webxr):([a-z0-9-]*)$/.exec(choice);
  if (!match) throw new Error('Invalid platform choice');
  const next: PlatformManifest = { ...manifest, platform: match[2] || undefined, target: match[1] === 'webxr' ? 'webxr' : undefined };
  if (!next.platform) delete next.platform;
  if (!next.target) delete next.target;
  return next as T;
}

/** A platform tab's own run settings: display, input(s) and the desktop monitor. */
interface RunSettings { display?: string; input?: string; inputs?: string[]; monitor?: unknown }

function runSettingsOf(manifest: PlatformManifest): RunSettings {
  const settings: RunSettings = { display: manifest.display, input: manifest.input, inputs: manifest.inputs, monitor: (manifest.plugins?.desktop as { monitor?: unknown } | undefined)?.monitor };
  for (const key of Object.keys(settings) as Array<keyof RunSettings>) if (settings[key] === undefined) delete settings[key];
  return structuredClone(settings);
}

function applyRunSettings(manifest: PlatformManifest, settings: RunSettings): void {
  for (const key of ['display', 'input', 'inputs'] as const) {
    if (settings[key] === undefined) delete manifest[key];
    else (manifest as Record<string, unknown>)[key] = structuredClone(settings[key]);
  }
  if (settings.monitor !== undefined) manifest.plugins = { ...manifest.plugins, desktop: { ...(manifest.plugins?.desktop as object | undefined), monitor: settings.monitor } };
}

/**
 * Switching platform tab keeps each tab's Display and Input: the previous tab's settings are saved under
 * `platformSettings`, and the chosen tab's come back (a tab never used starts from the current settings).
 */
export function switchRunSettings<T extends PlatformManifest>(previous: T, next: T, choice: string): T {
  const settings: Record<string, RunSettings> = { ...(previous.platformSettings ?? {}) as Record<string, RunSettings>, [platformChoiceOf(previous)]: runSettingsOf(previous) };
  if (settings[choice]) applyRunSettings(next, settings[choice]);
  next.platformSettings = settings as Record<string, object>;
  return next;
}
