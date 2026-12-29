// Packager plugins (design D5): how a platform turns a built app into a package for its stations.
// The panel knows no platform: a packager is any package in the core (packages/*) or in the user's
// workspace (plugins/*, plugins/*/*) whose package.json names its module in
// "xrBuild": { "packager": "./src/packager.ts" }. Without one the panel still builds and runs every
// project and shows packaging as unavailable.
import { installedCatalog } from './service-artifacts.ts';
import { declarationKey, type DeclarationOutcome } from './plugin-reload.ts';
import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { containedModule, containedPath, pluginDeclarationDir, pluginPackageDirs, resolvePluginCatalog, type PluginCatalog, type ResolvedPlugin } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext, type PluginServiceContext } from './plugin-service.ts';
import { loadedFrom, type LoadedFrom } from './plugin-reload.ts';
import { admitRunDeclaration, type CheckedRunDeclarationV1, type PlatformRunDeclarationV1 } from './run-declarations.ts';

/** One identity field the packager needs per project (stored in the manifest's `plugins.<platform>` section). */
export interface IdentityField {
  key: string;
  label: string;
  /** 'version': dotted numbers, raised after each package; 'text': free text */
  kind: 'text' | 'version';
  required: boolean;
  /** cannot change once the project was packaged (e.g. the id stations know the app by) */
  fixed?: boolean;
  /** Hide a generated field from the project form (it remains in the manifest). */
  hidden?: boolean;
  /** Optional title-to-ID rule supplied by the packager, not the panel. */
  deriveStyle?: 'filename' | 'package';
  /** Derive the ID from the package title at every build instead of keeping an ID saved earlier. */
  followsTitle?: boolean;
  prefix?: string;
  hint?: string;
}

export interface IdentityError {
  /** the identity key, e.g. "id" */
  field: string;
  message: string;
}

/**
 * What a project is built for: `host` = app-host on a display, with display, input and platform providers;
 * `webxr` = a standalone headset running the app in its browser engine through WebXR (no host, no providers).
 */
export type BuildTarget = 'host' | 'webxr';
export const BUILD_TARGETS: readonly BuildTarget[] = ['host', 'webxr'];

/** Which provider runs each role (the project's selection). */
export interface RoleSelection {
  handMeshAdmission?: import('./published-mesh-admission.ts').PublishedMeshAdmission;
  handMesh?: { version: 1; manifest: 'hand-mesh/mesh.json'; prerequisite?: { version: 1; id: string; view: 'prerequisites/index.html' } };
  debug?: import('@app/runtime/core').DebugOverlayConfig;
  handProfile?: import('@app/runtime/core').HandProfile;
  handProfileRun?: import('@app/runtime/core').HandProfileEnvelope;
  /** Legacy first host input; packaged hosts use inputs when present. */
  input: string;
  inputs?: string[];
  display: string;
  /** "" when the app runs standalone */
  platform: string;
}

/** A pipeline-owned immutable inventory. Filesystem access is read-only during target execution. */
export interface StagedTree {
  readonly root: string;
  readonly fingerprint: string;
  readonly files: Readonly<Record<string, string>>;
}

/** No workspace, plugin source, dependency store or second writable working folder. */
export interface TargetBuildOptions {
  readonly built: StagedTree;
  readonly source?: StagedTree;
  readonly project: Readonly<Pick<PackagerBuildOptions, 'projectName' | 'identity' | 'selection' | 'config' | 'embed' | 'launchUrl' | 'iconColor'>>;
  readonly out: string;
  readonly tools?: import('./target-access.ts').TargetTools;
  readonly signal?: AbortSignal;
  log(msg: string): void;
}

export interface PipelineTarget {
  name: string;
  prerequisites?: { version: 1 };
  /**
   * Opt-in: receive a packaged mesh runtime as one stored archive, `runtime/hand-mesh/runtime.zip`, next to its
   * `mesh.json` (which records the archive's SHA-256), instead of the loose runtime tree. Copy both byte for byte.
   */
  meshArchive?: { version: 1 };
  artifact?: import('./hosted-artifact.ts').HostedArtifactAdapter;
  needs: { built: true; source?: boolean };
  /** Resolve reviewed machine resources before entering the target boundary; setup hooks are unchanged. */
  prepare?(o: TargetBuildOptions): Promise<Readonly<Record<string, import('./target-access.ts').PreparedTargetTool>>>;
  build(o: TargetBuildOptions): Promise<PackagerBuildResult>;
}

export interface LegacyTarget {
  name: string;
  prerequisites?: { version: 1 };
  artifact?: import('./hosted-artifact.ts').HostedArtifactAdapter;
  needs?: undefined;
  build(o: PackagerBuildOptions): Promise<PackagerBuildResult>;
}

export type DeliveryTarget = PipelineTarget | LegacyTarget;

export interface PackagerBuildOptions {
  /** Resolve-time only: actual integration workspace, including settings and output author roots. */
  workspace?: string;
  /** Resolve-time only: shared source-export producer options. Never forwarded to targets. */
  source?: import('./source-staging.ts').SourceDeliveryOptions;
  /** Pipeline-owned neutral tree. Targets must treat it as read-only. */
  stagedTree?: Readonly<{ root: string; fingerprint: string; files: Readonly<Record<string, string>> }>;
  /** built web app (index.html at its root) */
  app: string;
  /** app-host build output: the exe and CEF ("" for a `webxr` packager: a headset package carries no host) */
  runtimeDir: string;
  /**
   * Where each selected plugin's built files are: plugin name -> folder (a workspace plugin's bin/).
   * Ship each into the package's plugins/<name>/. Unset (an older caller): `<runtimeDir>/plugins/<name>`.
   */
  pluginDirs?: Record<string, string>;
  /** Resolve-time only: committed mesh selection and catalog; never forwarded to targets. */
  mesh?: import('./hand-mesh-package.ts').MeshPackageInput;
  /** Resolve-time only: owning plugin sources and pinned dependency storage. Never forwarded to targets. */
  pluginPayloads?: Record<string, { sourceRoot: string; dependencyRoot: string; owner?: string }>;
  /** Resolve-time committed hand snapshot; never a live correction handle. */
  handCorrection?: unknown;
  handSelection?: { presetId: string; revision: string };
  deliveryContext?: import('./delivery-prerequisites.ts').DeliveryContext;
  /** Resolve-time only: stage a packaged mesh runtime as one archive (the target declared `meshArchive`). */
  meshArchive?: boolean;
  signal?: AbortSignal;
  /** plugin names to ship (the selected ones that are plugins, not built-ins); empty for a `webxr` packager */
  plugins: string[];
  selection: RoleSelection;
  /** Resolved SDK source policy frozen into the staged web output. */
  handPolicy?: 'off' | 'native' | 'webxr';
  handProfile?: import('@app/runtime/core').HandProfile;
  /** A headset build's declared hands and controllers inputs, stamped into its page; absent on other targets. */
  headsetInputs?: import('./hand-policy-document.ts').XrInputs;
  /** The app's rendering settings (Runtime > Rendering), stamped into its page as `__APP_RENDERING__`; absent: runtime defaults. */
  rendering?: import('@app/runtime').RenderingChoice;
  /** Effective saved app-owned settings, only for a locally delivered page or a new publication. */
  appSettings?: import('@app/runtime').AppSettingValues;
  /** The app's close X (Debug > Close button), stamped into its page as `__APP_SHELL__`; absent: the app's own option. */
  closeButton?: boolean;
  /** The relay address and app id stamped into the page as `__APP_AI__`, so the app can use AI with no key; absent: no AI. */
  ai?: import('@app/runtime').AppAiConfig;
  /** A headset build's resolved controller mapping, stamped into its page; absent on other targets. */
  controllerMapping?: import('./controller-mapping-document.ts').StampedControllerMapping;
  /** Checked extra input snapshot for hosted debug overlays; omitted for None and WebXR. */
  debug?: { config: import('@app/runtime/core').DebugOverlayConfig; cardsDir: string; chartsDir: string };
  /** Project display name, available for package metadata defaults. */
  projectName: string;
  /** the manifest's `plugins.<platform>` section: the declared identity fields, version included */
  identity: Record<string, string>;
  /** Complete frozen host configuration, identical to staged config.json; never serialize selection instead. */
  config?: RoleSelection & { plugins: Record<string, unknown>; url?: string; debugTopics?: import('./debug-topic-contract.ts').PluginDebugConfig; inUse?: import('./debug-topic-contract.ts').InputInUseConfig };
  /** Include and run the built app; omitted by older callers means true. Ignored for a published-only target. */
  embed?: boolean;
  /** Resolve-time content policy of a `content: 'published'` target: the package opens launchUrl and its target input has no embed member. */
  content?: 'published';
  /** Canonical published app route, required when embed is false or content is published. */
  launchUrl?: string;
  /** Resolve-time only: selected publication identity, never inferred from package title. */
  publication?: import('./published-mesh-admission.ts').PublicationSnapshot;
  /** PNG icon; a default one when absent */
  icon?: string;
  iconColor?: string;
  /** Output folder for this package channel, builds/<channel>/<version>, for example `builds/cx/1.0.0`. */
  out: string;
  /** Staging folder for this package channel, for example `build/cx`. */
  workDir: string;
  log(msg: string): void;
}

export interface PackagerSetupStatus {
  state: 'ready' | 'setup-required' | 'unavailable';
  reason?: string;
  /** HTTPS terms to acknowledge explicitly before installing third-party tools. */
  termsUrl?: string;
  /** Optional per-prerequisite checklist shown in the setup dialog, in display order. */
  steps?: PackagerSetupStep[];
}

export interface PackagerSetupStep {
  id: string;
  label: string;
  state: 'ready' | 'missing' | 'blocked';
  detail?: string;
  /** A missing step the packager can install on its own through `setup({ step })`. */
  installable?: boolean;
  /** HTTPS license to acknowledge before installing this step. */
  termsUrl?: string;
}

const httpsUrl = (value: unknown) => { if (typeof value !== 'string') return false; try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; } };
const validSetupStep = (step: unknown): step is PackagerSetupStep => {
  if (!step || typeof step !== 'object') return false;
  const s = step as Partial<PackagerSetupStep>;
  return typeof s.id === 'string' && /^[a-z0-9-]{1,40}$/.test(s.id) && typeof s.label === 'string' && s.label.length > 0 && s.label.length <= 80
    && ['ready', 'missing', 'blocked'].includes(s.state ?? '') && (s.detail === undefined || typeof s.detail === 'string' && s.detail.length <= 300)
    && (s.installable === undefined || typeof s.installable === 'boolean') && (s.termsUrl === undefined || httpsUrl(s.termsUrl));
};

/** Untrusted plugin status is checked before it reaches the browser or the build gate. */
export function validSetupStatus(value: unknown): value is PackagerSetupStatus {
  if (!value || typeof value !== 'object') return false;
  const status = value as Partial<PackagerSetupStatus>;
  if (!['ready', 'setup-required', 'unavailable'].includes(status.state ?? '')) return false;
  if (status.reason !== undefined && (typeof status.reason !== 'string' || status.reason.length > 500)) return false;
  if (status.steps !== undefined && (!Array.isArray(status.steps) || status.steps.length > 12 || !status.steps.every(validSetupStep)
    || new Set(status.steps.map(step => step.id)).size !== status.steps.length)) return false;
  if (status.termsUrl !== undefined) {
    if (status.state !== 'setup-required' || typeof status.termsUrl !== 'string') return false;
    try {
      const url = new URL(status.termsUrl);
      if (url.protocol !== 'https:' || url.username || url.password) return false;
    } catch { return false; }
  }
  return true;
}

export interface PackagerBuildResult {
  /** the package file */
  file: string;
  sizeBytes: number;
}

export interface HeadsetDevelopmentRuntime {
  termsUrl: string;
  identity(root: string): Promise<{ packageId: string; fingerprint: string; version: number } | null>;
  inspect(apk: string, signal?: AbortSignal): Promise<string>;
  prepare(root: string, options: { acceptTerms: boolean; log(msg: string): void; signal?: AbortSignal }): Promise<{ packageId: string; fingerprint: string; apk: string }>;
}

export interface PackagerMetadata {
  /** platform name, as projects select it (e.g. "station") */
  name: string;
  /** Optional display-only plugin label; never persisted as a project/platform identity. */
  label?: string;
  /** the target its packages run on; unset: `host` (it ships app-host and the selected plugins) */
  target?: BuildTarget;
  /** Packages the target's standalone choice without adding another Platform option. */
  standalone?: boolean;
  /** Its packages present the desktop display fullscreen (a kiosk station), whatever the author last ran with. */
  fullscreen?: boolean;
  /**
   * Fixed content policy. `published`: every package opens the app's current published HTTPS page; the platform
   * offers no Embed choice and its target input carries no `embed` member. Absent: Embed stays the person's choice.
   */
  content?: 'published';
  /**
   * What the platform supports; settings show a feature's section only where it is declared. Absent: its target's
   * (host: the in-app Debug overlay; webxr: none). `debugOverlay`: the app's Debug overlay takes effect on this platform.
   */
  capabilities?: { debugOverlay?: boolean };
  /**
   * Optional version-one Run declaration: the platform's Run parameters, capabilities and feature tabs as passive data.
   * Checked at discovery; an invalid one is reported and ignored, and absence keeps the target's behavior.
   */
  run?: PlatformRunDeclarationV1;
  /** Optional, owner-reviewed Headset Run launcher; separate from Build and its setup. */
  developmentRuntime?: HeadsetDevelopmentRuntime;
  identityFields: IdentityField[];
  validate(identity: Record<string, unknown>): IdentityError[];
  /** Job-only machine preparation before content staging. Never runs from status/discovery or accepts target paths. */
  prepareBuild?(o: { identity: Readonly<Record<string, string>>; log(msg: string): void; signal?: AbortSignal }): Promise<void>;
  /** Read-only check; never installs tools or generates signing keys. Required when setup is exposed. */
  setupStatus?(options?: { identity: Readonly<Record<string, string>> }): Promise<PackagerSetupStatus>;
  /** Explicit opt-in tool installation. Must be idempotent and keep secrets out of log output. */
  /** `step` installs one checklist step; without it, the packager's whole setup runs. */
  setup?(o: { log(msg: string): void; acceptTerms: boolean; step?: string; signal?: AbortSignal }): Promise<void>;
  /** reproduces the station's install in a folder, for local testing */
  install?(file: string, dir: string): Promise<{ files: number }>;
}

/** Absence of needs selects the previous-contract shim for one release only. */
export type Packager = PackagerMetadata & DeliveryTarget & { context?: PluginServiceContext }; 

export interface FoundPackager {
  packager: Packager;
  /** The declaration that produced it (see declarationKey). */
  declaration?: string;
  /** folder of the package.json that declared it */
  dir: string;
  plugin?: ResolvedPlugin;
  /** Where it was loaded from: the plugin folder inside an application component generation, or null from source. */
  loaded?: LoadedFrom;
  /** Its checked Run declaration; absent when it declares none or its declaration was refused. */
  run?: Readonly<CheckedRunDeclarationV1>;
}

export interface PackagerDiscovery {
  found: FoundPackager[];
  /** What became of each declaration the plugins made, so a swap tells a failed load from a removed declaration. */
  declarations?: DeclarationOutcome[];
  /** declared packagers that failed to load: shown, never fatal */
  problems: string[];
}

/** The folder of one plugin to ship (PackagerBuildOptions.pluginDirs, with its default). */
export function pluginDirOf(o: Pick<PackagerBuildOptions, 'runtimeDir' | 'pluginDirs'>, name: string): string {
  return o.pluginDirs?.[name] ?? path.join(o.runtimeDir, 'plugins', name);
}

function isPackager(p: unknown): p is Packager {
  const o = p as Partial<Packager> | null;
  return !!o && typeof o.name === 'string' && !!o.name && (o.label === undefined || (typeof o.label === 'string' && !!o.label.trim() && o.label.length <= 80))
    && Array.isArray(o.identityFields) && typeof o.validate === 'function' && typeof o.build === 'function'
    && (o.prerequisites === undefined || !!o.prerequisites && typeof o.prerequisites === 'object' && !Array.isArray(o.prerequisites)
      && Object.keys(o.prerequisites).every(key => key === 'version') && o.prerequisites.version === 1)
    && (o.artifact === undefined || !!o.artifact && typeof o.artifact.plan === 'function' && typeof o.artifact.inspect === 'function')
    && (o.needs === undefined || !!o.needs && typeof o.needs === 'object' && !Array.isArray(o.needs)
      && Object.keys(o.needs).every(key => key === 'built' || key === 'source') && o.needs.built === true
      && (o.needs.source === undefined || typeof o.needs.source === 'boolean'))
    && (!('prepare' in o) || o.needs !== undefined && typeof o.prepare === 'function')
    && (o.target === undefined || BUILD_TARGETS.includes(o.target)) && (o.standalone === undefined || typeof o.standalone === 'boolean')
    && (o.fullscreen === undefined || typeof o.fullscreen === 'boolean')
    && (o.content === undefined || o.content === 'published')
    && (o.prepareBuild === undefined || typeof o.prepareBuild === 'function')
    && (o.developmentRuntime === undefined || o.name === 'headset' && !!o.developmentRuntime
      && /^https:\/\//.test(o.developmentRuntime.termsUrl) && typeof o.developmentRuntime.identity === 'function'
      && typeof o.developmentRuntime.prepare === 'function' && typeof o.developmentRuntime.inspect === 'function')
    && ((o.setup === undefined && o.setupStatus === undefined) || (typeof o.setup === 'function' && typeof o.setupStatus === 'function'));
}

/** Whether a packager's packages always open the app's published page (no Embed choice). */
export const publishedOnly = (p: Pick<PackagerMetadata, 'content'> | null | undefined): boolean => p?.content === 'published';

/** The target a packager builds for (`host` when it declares none). */
export function targetOf(p: Packager): BuildTarget {
  return p.target ?? 'host';
}

/** Finds and loads every declared packager. A module exports the contract as `packager` (or default). */
export async function discoverPackagers(repo: string, workspace: string): Promise<PackagerDiscovery> {
  return discoverPackagersWithCatalog(repo, workspace);
}

export async function discoverPackagersWithCatalog(repo: string, workspace: string, prepared?: PluginCatalog): Promise<PackagerDiscovery> {
  const catalog = prepared ?? await installedCatalog(workspace, repo);
  const found: FoundPackager[] = [], problems = [...catalog.problems];
  const packages = path.join(repo, 'packages');
  const coreDirs = existsSync(packages) ? readdirSync(packages, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.isSymbolicLink() && entry.name !== 'node_modules').map(entry => path.join(packages, entry.name)) : [];
  const candidates: Array<{ dir: string; plugin?: ResolvedPlugin }> = [
    ...coreDirs.map(dir => ({ dir })),
    ...(await Promise.all(catalog.selected.map(async plugin => (await pluginPackageDirs(plugin)).map(dir => ({ dir, plugin }))))).flat(),
  ];
  const conflicts = new Set<string>(), standaloneConflicts = new Set<BuildTarget>(), declarations: DeclarationOutcome[] = [];
  for (const { dir, plugin } of candidates) {
    let decl: unknown, xrBuild: unknown;
    try {
      xrBuild = (JSON.parse(await fs.readFile(await containedPath(plugin ? pluginDeclarationDir(plugin, dir) : dir, 'package.json'), 'utf8')) as { xrBuild?: { packager?: unknown } }).xrBuild;
      decl = (xrBuild as { packager?: unknown } | undefined)?.packager;
    } catch {
      continue;  // no package.json
    }
    if (decl === undefined) continue;
    const where = plugin ? `${plugin.origin}:${path.relative(plugin.workspaceRoot, dir)}` : path.relative(repo, dir);
    const declaration = plugin ? declarationKey(plugin, dir) : undefined;
    if (typeof decl !== 'string') {
      problems.push(`${where}: xrBuild.packager must be a module path`);
      if (declaration) declarations.push({ key: declaration, outcome: 'failed' });
      continue;
    }
    try {
      const resolved = plugin ? await resolvePluginModule(plugin, dir, decl, workspace, repo, catalog) : { file: await containedModule(dir, dir, decl), runtimeRoot: null };
      const file = resolved.file;
      const mod = (await import(pathToFileURL(file).href)) as { packager?: unknown; default?: unknown; createPackager?: (context: PluginServiceContext) => unknown };
      if (plugin?.meta.config !== undefined && typeof mod.createPackager !== 'function') throw new Error('a packager with user config must export createPackager(context)');
      const legacy = mod.packager ?? mod.default;
      const useFactory = plugin?.meta.config !== undefined || legacy === undefined;
      if (useFactory && typeof mod.createPackager === 'function' && !plugin) throw new Error('a packager factory must belong to a plugin');
      const p = useFactory && typeof mod.createPackager === 'function' ? await mod.createPackager(await pluginServiceContext(plugin!, workspace, repo, resolved.runtimeRoot)) : legacy;
      if (!isPackager(p)) throw new Error(`the module does not export a packager (name, identityFields, validate, build; target ${BUILD_TARGETS.join(' or ')} when set)`);
      if (!useFactory && plugin) p.context = await pluginServiceContext(plugin, workspace, repo, resolved.runtimeRoot);
      const run = admitRunDeclaration(p.run, { pluginKey: plugin?.key ?? null, platform: p.name, where }, p);
      if (run.problem) problems.push(run.problem);
      found.push({ packager: p, dir, ...(declaration ? { declaration } : {}), ...(run.declaration ? { run: run.declaration } : {}), ...(plugin ? { plugin, loaded: loadedFrom(plugin, dir, resolved.runtimeRoot, xrBuild) } : {}) });
    } catch (e) {
      problems.push(`${where}: ${(e as Error).message}`);
      if (declaration) declarations.push({ key: declaration, outcome: 'failed' });
    }
  }
  for (const { packager } of found) {
    if (found.filter(item => item.packager.name === packager.name).length > 1) conflicts.add(packager.name);
    if (packager.standalone && found.filter(item => item.packager.standalone && targetOf(item.packager) === targetOf(packager)).length > 1) standaloneConflicts.add(targetOf(packager));
  }
  for (const name of conflicts) problems.push(`conflicting packagers named "${name}": all implementations are unavailable`);
  for (const target of standaloneConflicts) problems.push(`conflicting standalone ${target} packagers: all implementations are unavailable`);
  const kept = found.filter(item => !conflicts.has(item.packager.name) && !(item.packager.standalone && standaloneConflicts.has(targetOf(item.packager))));
  for (const item of found) if (item.declaration) declarations.push({ key: item.declaration, outcome: kept.includes(item) ? 'loaded' : 'failed' });
  return { found: kept, declarations, problems };
}

/** The packager for a platform; null when the project runs standalone or no plugin packages for it. */
export function packagerFor(d: PackagerDiscovery, platform: string): FoundPackager | null {
  return platform ? (d.found.find((f) => f.packager.name === platform) ?? null) : null;
}

/** Platform names a project of `target` can select (the packagers building for that target). */
export function platformsFor(d: PackagerDiscovery, target: BuildTarget): string[] {
  return d.found.filter((f) => !f.packager.standalone && targetOf(f.packager) === target).map((f) => f.packager.name);
}
