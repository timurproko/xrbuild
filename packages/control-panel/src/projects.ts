// Project convention: a project is a folder holding an xrb-project.json manifest, in a section folder of the
// workspace's projects/ (projects/<section>/<project>; projects/unsorted/ for none), or archived in
// projects/archive/<project>. There is no central registry; the folders are the list and the sections.
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ICON_COLORS, ICON_SHAPES, isIconColor, isIconShape, type IconColor, type IconShape } from '@xr-build/app-icon';
import { BUILD_TARGETS, type BuildTarget, type RoleSelection } from './packagers.ts';
import { publicationProblems, type PublicationConfig } from './publication.ts';
import { validAppHandPreset } from './hand-preset-id.ts';
import { heldByAnotherProgram, retryHeldRename } from './held-rename.ts';
import { removeHeldFolder } from './held-folder.ts';
import { log } from './env.ts';
import { checkedDomain } from './package-storage.ts';
import { appSettingSectionErrors, type AppSettingSection } from '../ui/shared/models/app-setting-sections.ts';
import { CURSOR_SCALE, CURSOR_STYLES, isCursorScale, isPointerColor, isPointerDotStyle, POINTER_DOT_STYLES, resolvePointerLook, type PointerLook, isCursorStyle, isStoredCursorScale, isQualityPreset, renderingChoiceErrors, selectRendering, type RenderingChoice, isEnvironmentColor, resolveEnvironment, type EnvironmentChoice } from '@app/runtime';
import { componentMetadataErrors, type ComponentMetadata } from '@app/runtime/core';

import { appActionsErrors, appSettingDeclarationErrors, appSettingValueErrors, isControllerSchemaId, type AppControllerAction, type AppSetting, type AppSettingValues } from '@app/runtime';
export const MANIFEST = 'app.json';
export const LEGACY_MANIFEST = 'xrb-project.json';
/** Prefer the neutral file even when invalid; never silently fall back to older settings. */
export async function manifestFile(dir: string): Promise<string> {
  try { await fs.lstat(path.join(dir, MANIFEST)); return MANIFEST; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  try { await fs.lstat(path.join(dir, LEGACY_MANIFEST)); return LEGACY_MANIFEST; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  return MANIFEST;
}
export const projectManifest = (p: Project) => p.manifestFile ?? MANIFEST;
export type ProjectKind = 'app' | 'test';

export interface Manifest extends ComponentMetadata {
  name: string;
  /** Optional launcher card copy; empty omits the description. */
  description?: string;
  domain?: string;
  kind: ProjectKind;
  /** Explicit run capability: prepare the local library's authored icons before opening this app. */
  catalog?: boolean;
  /** folder served to the host, relative to the project: a build output or a static page folder */
  entry?: string;
  /** script names from the project's package.json */
  scripts?: { build?: string; dev?: string };
  /** PNG, relative to the project; the package thumbnail, window icon and finalized browser favicon */
  icon?: string;
  /** colour and silhouette of the generated default icon while there is no `icon` */
  iconColor?: IconColor;
  iconShape?: IconShape;
  /** what the app is built for: `host` (unset; app-host on a display) or `webxr` (a standalone headset, no host or providers) */
  target?: BuildTarget;
  /** Headset build inputs (`target: "webxr"` only): hands and controllers, each on unless set to `false`. */
  headset?: HeadsetSettings;
  /** providers per role, built in or plugin names (`app-host --list-plugins`); unset: none, desktop, standalone */
  /** Logical methods: mouse, keyboard, hand. Historical provider names are read as hand. */
  inputs?: string[];
  /** Legacy single host input (read when inputs is absent). */
  input?: string;
  handPreset?: string;
  /** headset apps: the controller mapping schema (built-in or workspace id); unset: Default */
  controllerMapping?: string;
  /** headset apps: the app's own controller actions, offered in its mapping menus */
  controllerActions?: AppControllerAction[];
  /** The app's mouse cursor style (the runtime's CURSOR_STYLES); unset: the runtime default. */
  cursor?: string;
  /** The app's cursor size factor (Runtime > Mouse > Scale), 1 to 5 in steps of 0.1; unset: 1 (one stored below 1, from before, reads as 1). */
  cursorScale?: number;
  /** The optional close X in the app's top-right corner (fullscreen desktop runs and station builds); off when absent. */
  closeButton?: boolean;
  /** Stored Render choices; preset defaults and the app's fallback settings are resolved at runtime. */
  rendering?: RenderingChoice;
  renderingPreset?: NonNullable<RenderingChoice['quality']>;
  /** App-owned baseline for managed runs and delivery, separate from user overrides. */
  renderingDefaults?: RenderingChoice;
  appSettings?: AppSetting[];
  /** The APPLICATION card's tabs for the app's own settings, after General (the settings no section names). Panel only. */
  appSettingSections?: AppSettingSection[];
  appSettingValues?: AppSettingValues;
  display?: string;
  /** station runtime; "" or unset: standalone, not packaged */
  platform?: string;
  /** optional WebXR publication identity and selected workspace publisher */
  publication?: PublicationConfig;
  /**
   * Configuration per plugin (`plugins.<name>`), passed to the host as is. The platform's section also holds the
   * package identity: the fields its packager declares, plus `version` (raised after each package) and `lastPackaged`.
   */
  plugins?: Record<string, PluginConfig>;
  /** app-host options for runs from the panel */
  host?: { recordHands?: string; args?: string[] };
  /** each platform tab's own Display and Input ("host:", "host:<platform>"), restored when the tab is chosen again */
  platformSettings?: Record<string, { display?: string; input?: string; inputs?: string[]; monitor?: number }>;
}

export type PluginConfig = Record<string, unknown>;

export interface FieldError {
  field: string;
  message: string;
}

export interface Project {
  /** Catalog ownership; legacy editable discovery may omit these fields. */
  key?: string;
  origin?: 'bundled' | 'workspace';
  readOnly?: boolean;
  /** Installed provenance retained by user-owned effective embedded projects. */
  productDir?: string;
  integrationWorkspace?: string;
  workingRoot?: string;
  stateProblem?: string;
  /** Stable finalized-output namespace retained across working-source generations. */
  workingOutputKey?: string;
  organizationRevision?: string;
  importedRunRevision?: string | null;
  runDefaults?: { flat: boolean; cameraView: boolean };
  /** the project's folder name, e.g. "demo"; "archive/demo" when archived */
  id: string;
  dir: string;
  /** the section folder it is in (UNSORTED for none); null when archived */
  section: string | null;
  manifest: Manifest | null;
  /** Actual file read; legacy files stay untouched until explicit migration. */
  manifestFile?: string;
  /** set when the manifest cannot be used */
  errors: FieldError[];
  /** manifest file time when read, for the changed-on-disk check */
  manifestMtimeMs: number;
}

/** What a headset build declares as input. Unset fields are on: a Meta Quest uses both by default. */
export interface HeadsetSettings {
  hands?: boolean;
  controllers?: boolean;
  /** far pointing with a tracked hand's ray and a pinch; off unless `true` */
  handRay?: boolean;
  /** how tracked controllers are drawn: `realistic` models (unset), a `simple` ray, or `off` (cursor only) */
  controllerModels?: ControllerModelsMode;
  /** a realistic model's ray; on unless `false`, which only the Pointer tab's Controller switch without a ray writes */
  controllerRay?: boolean;
  /** the ray's colour and the dot's look; each field unset reads as today's look (`DEFAULT_POINTER_LOOK`) */
  pointer?: Partial<PointerLook>;
  /** the Color VR shows behind the app when it sets no background of its own, and what MR shows over the room; unset is the app's own look */
  environment?: StoredEnvironment;
  /** what the session shows behind the app: `mr` (unset) the room when the browser can, or `vr` the app's own background */
  mode?: HeadsetMode;
}
/** The saved Headset Environment. An earlier build also saved a View type and an HDR preset; they are accepted and read as Color. */
export interface StoredEnvironment { color?: string; view?: string; preset?: string;
  /** MR only, each left out at its default: Brightness 0 to 100 (100), Tint colour, Tint Strength 0 to 100 (0) */
  brightness?: number; tint?: string; tintStrength?: number }
export const HEADSET_MODES = ['vr', 'mr'] as const;
export type HeadsetMode = typeof HEADSET_MODES[number];
export const CONTROLLER_MODES = ['realistic', 'simple', 'off'] as const;
export type ControllerModelsMode = typeof CONTROLLER_MODES[number];
export interface HeadsetInputs { environment?: EnvironmentChoice; hands: boolean; controllers: boolean; handRay: boolean; controllerModels: ControllerModelsMode; mode: HeadsetMode; pointer: PointerLook;
  /** present only as `false`: a realistic model without its ray */
  controllerRay?: false }
/** The headset inputs of an app: hands, controllers and a model's ray on unless `false`, the hand ray off unless `true`, realistic controller models unless set. */
export function headsetInputsOf(m: Pick<Manifest, 'headset'>): HeadsetInputs {
  const mode = m.headset?.controllerModels;
  return { hands: m.headset?.hands !== false, controllers: m.headset?.controllers !== false, handRay: m.headset?.handRay === true,
    controllerModels: mode && CONTROLLER_MODES.includes(mode) ? mode : 'realistic', ...(m.headset?.controllerRay === false ? { controllerRay: false as const } : {}), mode: m.headset?.mode === 'vr' ? 'vr' : 'mr', pointer: resolvePointerLook(m.headset?.pointer),
    ...(resolveEnvironment(m.headset?.environment) ? { environment: resolveEnvironment(m.headset?.environment) } : {}) };
}

/** Each stored field of `headset.environment` with the reason it is refused; a View type or preset from an earlier build is accepted and ignored. */
export function environmentErrors(value: unknown): [string, string][] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [['', 'headset.environment must be an object']];
  const out: [string, string][] = [];
  for (const [key, v] of Object.entries(value)) {
    if (key === 'color') { if (!isEnvironmentColor(v)) out.push([key, 'headset.environment.color must be a colour like #ffffff']); }
    else if (key === 'brightness' || key === 'tintStrength') { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) out.push([key, `headset.environment.${key} must be a number from 0 to 100`]); }
    else if (key === 'tint') { if (!isEnvironmentColor(v)) out.push([key, 'headset.environment.tint must be a colour like #ffffff']); }
    else if (key !== 'view' && key !== 'preset') out.push([key, `headset.environment.${key} is not an environment setting`]);
  }
  return out;
}

/** Each stored field of `headset.pointer` with the reason it is refused; an unknown field is refused too. */
export function pointerErrors(value: unknown): [string, string][] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [['', 'headset.pointer must be an object']];
  const out: [string, string][] = [];
  for (const [key, v] of Object.entries(value)) {
    if (key === 'rayColor' || key === 'dotColor') { if (!isPointerColor(v)) out.push([key, `headset.pointer.${key} must be a colour like #ffffff`]); }
    else if (key === 'rayDot' || key === 'handDot' || key === 'controllerDot') { if (typeof v !== 'boolean') out.push([key, `headset.pointer.${key} must be true or false`]); }
    else if (key === 'dotStyle') { if (!isPointerDotStyle(v)) out.push([key, `headset.pointer.dotStyle must be one of ${POINTER_DOT_STYLES.join(', ')}`]); }
    else if (key === 'dotScale') { if (!isCursorScale(v)) out.push([key, `headset.pointer.dotScale must be a number from ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`]); }
    else out.push([key, `headset.pointer.${key} is not a pointer setting`]);
  }
  return out;
}

const VERSION = /^\d+(\.\d+){1,3}$/;
const PROVIDER = /^[a-z0-9-]*$/;

/** True when `p` resolves to `dir` or a path inside it. */
export function isInside(dir: string, p: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(dir, p));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function defaultEntry(kind: ProjectKind): string {
  return kind === 'app' ? 'dist' : '.';
}

/** Checks a manifest; every problem names its field. */
export function validateManifest(m: unknown, projectDir: string): FieldError[] {
  const errors: FieldError[] = [];
  const err = (field: string, message: string) => errors.push({ field, message });
  if (!m || typeof m !== 'object' || Array.isArray(m)) return [{ field: '', message: 'manifest must be a JSON object' }];
  const o = m as Record<string, unknown>;
  if (typeof o.name !== 'string' || !o.name.trim()) err('name', 'name is required');
  if (o.domain !== undefined) {
    if (typeof o.domain !== 'string') err('domain', 'Domain must be text');
    else try { checkedDomain(o.domain); } catch (error) { err('domain', (error as Error).message); }
  }
  if (o.handPreset !== undefined && !validAppHandPreset(o.handPreset)) err('handPreset', 'handPreset must be Default, custom or a stable preset id');
  if (o.controllerMapping !== undefined && !isControllerSchemaId(o.controllerMapping)) err('controllerMapping', 'controllerMapping must be a built-in or saved schema id');
  if (o.controllerActions !== undefined) for (const e of appActionsErrors(o.controllerActions)) err(e.path, `${e.path}: ${e.message}`);
  if (o.cursor !== undefined && !isCursorStyle(o.cursor)) err('cursor', `cursor must be one of ${CURSOR_STYLES.join(', ')}`);
  if (o.cursorScale !== undefined && !isStoredCursorScale(o.cursorScale)) err('cursorScale', `cursorScale must be a number from ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`);
  if (o.closeButton !== undefined && typeof o.closeButton !== 'boolean') err('closeButton', 'closeButton must be true or false');
  for (const e of renderingChoiceErrors(o.rendering)) err(e.field, e.message);
  for (const e of renderingChoiceErrors(o.renderingDefaults)) err(e.field.replace(/^rendering/, 'renderingDefaults'), e.message.replace(/^rendering/, 'renderingDefaults'));
  if (o.renderingPreset !== undefined && !isQualityPreset(o.renderingPreset)) err('renderingPreset', 'Choose Low, Medium or High');
  const appSettingsErrors = appSettingDeclarationErrors(o.appSettings);
  errors.push(...appSettingsErrors);
  if (!appSettingsErrors.length && o.appSettingValues !== undefined) errors.push(...appSettingValueErrors((o.appSettings as AppSetting[] | undefined) ?? [], o.appSettingValues));
  if (!appSettingsErrors.length) errors.push(...appSettingSectionErrors(o.appSettingSections, ((o.appSettings as AppSetting[] | undefined) ?? []).map(s => s.id)));
  if (o.catalog !== undefined && typeof o.catalog !== 'boolean') err('catalog', 'catalog must be a boolean');
  if (o.description !== undefined && (typeof o.description !== 'string' || o.description.length > 160)) err('description', 'description must be text up to 160 characters');
  if (o.kind !== 'app' && o.kind !== 'test') err('kind', 'kind must be "app" or "test"');
  for (const field of ['entry', 'icon'] as const) {
    const v = o[field];
    if (v === undefined) continue;
    if (typeof v !== 'string' || !v.trim()) err(field, `${field} must be a path inside the project`);
    else if (!isInside(projectDir, v)) err(field, `${field} "${v}" is outside the project folder`);
    else if (field === 'icon' && !v.toLowerCase().endsWith('.png')) err('icon', 'icon must be a PNG file');
  }
  if (o.iconColor !== undefined && !isIconColor(o.iconColor)) err('iconColor', `iconColor must be one of ${Object.keys(ICON_COLORS).join(', ')}`);
  if (o.iconShape !== undefined && !isIconShape(o.iconShape)) err('iconShape', `iconShape must be one of ${ICON_SHAPES.join(', ')}`);
  if (o.target !== undefined && !BUILD_TARGETS.includes(o.target as BuildTarget)) err('target', `target must be one of ${BUILD_TARGETS.join(', ')}`);
  if (o.headset !== undefined) {
    const h = o.headset as Record<string, unknown>;
    if (!h || typeof h !== 'object' || Array.isArray(h)) err('headset', 'headset must be an object');
    else for (const k of Object.keys(h)) {
      if (k === 'browser' || k === 'runtime') continue; // Old launch preferences are ignored; there is no app-level browser choice.
      if (k === 'controllerModels') { if (!CONTROLLER_MODES.includes(h[k] as ControllerModelsMode)) err(`headset.${k}`, `headset.${k} must be one of ${CONTROLLER_MODES.join(', ')}`); }
      else if (k === 'mode') { if (!HEADSET_MODES.includes(h[k] as HeadsetMode)) err(`headset.${k}`, `headset.${k} must be one of ${HEADSET_MODES.join(', ')}`); }
      else if (k === 'environment') environmentErrors(h[k]).forEach(([field, message]) => err(`headset.environment.${field}`.replace(/\.$/, ''), message));
      else if (k === 'pointer') pointerErrors(h[k]).forEach(([field, message]) => err(`headset.pointer.${field}`, message));
      else if (k !== 'hands' && k !== 'controllers' && k !== 'handRay' && k !== 'controllerRay') err(`headset.${k}`, `headset.${k} is not a headset setting; use hands, controllers, handRay, controllerModels, controllerRay, mode, pointer or environment`);
      else if (typeof h[k] !== 'boolean') err(`headset.${k}`, `headset.${k} must be true or false`);
    }
  }
  if (o.scripts !== undefined) {
    const s = o.scripts as Record<string, unknown>;
    if (!s || typeof s !== 'object') err('scripts', 'scripts must be an object');
    // Names only (they run as `pnpm run <name>` through cmd.exe): no spaces or shell characters.
    else for (const k of ['build', 'dev']) if (s[k] !== undefined && (typeof s[k] !== 'string' || !/^[\w:.-]+$/.test(s[k] as string))) err(`scripts.${k}`, `scripts.${k} must be a script name from package.json`);
  }
  if (o.inputs !== undefined && (!Array.isArray(o.inputs) || o.inputs.some((n) => typeof n !== 'string' || !PROVIDER.test(n) || !n || n === 'none') || new Set(o.inputs).size !== o.inputs.length))
    err('inputs', 'inputs must be a list of distinct input names');
  for (const role of ['input', 'display', 'platform'] as const) {
    const v = o[role];
    if (v !== undefined && (typeof v !== 'string' || !PROVIDER.test(v) || (role !== 'platform' && !v)))
      err(role, `${role} must be a provider name (lower case letters, digits, dashes)`);
  }
  if (o.package !== undefined) err('package', 'package is not a manifest field: the package identity is plugins.<platform>');
  errors.push(...publicationProblems(o.publication));
  if (o.plugins !== undefined) {
    const ps = o.plugins as Record<string, unknown>;
    if (!ps || typeof ps !== 'object' || Array.isArray(ps)) err('plugins', 'plugins must be an object of plugin sections');
    else
      for (const [name, cfg] of Object.entries(ps)) {
        if (!PROVIDER.test(name) || !name) err(`plugins.${name}`, `"${name}" is not a plugin name`);
        else if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) err(`plugins.${name}`, `plugins.${name} must be an object`);
      }
  }
  // The package identity's generic part (the packager checks its own fields): a dotted version.
  const identity = typeof o.platform === 'string' && o.platform ? (o.plugins as Record<string, Record<string, unknown>> | undefined)?.[o.platform] : undefined;
  if (identity && typeof identity === 'object') {
    const at = `plugins.${o.platform as string}`;
    if (identity.version !== undefined && (typeof identity.version !== 'string' || !VERSION.test(identity.version)))
      err(`${at}.version`, `version "${String(identity.version)}" must be dotted numbers, e.g. 1.0.0`);
    if (identity.lastPackaged !== undefined && (typeof identity.lastPackaged !== 'string' || !VERSION.test(identity.lastPackaged)))
      err(`${at}.lastPackaged`, 'lastPackaged must be dotted numbers, e.g. 1.0.0');
  }
  if (o.platformSettings !== undefined) {
    const ps = o.platformSettings;
    const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!isObject(ps) || !Object.values(ps as object).every(isObject)) err('platformSettings', 'platformSettings must map platform tabs to their display and input settings');
  }
  if (o.host !== undefined) {
    const h = o.host as Record<string, unknown>;
    if (!h || typeof h !== 'object') err('host', 'host must be an object');
    else {
      if (h.recordHands !== undefined) {
        if (typeof h.recordHands !== 'string') err('host.recordHands', 'recordHands must be a file path');
        else if (h.recordHands && !isInside(projectDir, h.recordHands)) err('host.recordHands', 'recordHands must be inside the project folder');
      }
      if (h.args !== undefined && (!Array.isArray(h.args) || h.args.some((a) => typeof a !== 'string' || !a.startsWith('--'))))
        err('host.args', 'args must be a list of --name=value options');
    }
  }
  errors.push(...componentMetadataErrors(o as ComponentMetadata));
  return errors;
}

/** Any old concrete hand input means the single globally selected Hand, even if no longer installed. */
export function logicalInputs(inputs: string[]): string[] {
  return [...new Set(inputs.filter(name => name && name !== 'none').map(name => name === 'mouse' || name === 'keyboard' ? name : 'hand'))];
}
export function canonicalInputs(m: Manifest): Manifest {
  const next = structuredClone(m);
  next.inputs = selectionOf(m).inputs;
  delete next.input;
  if (next.platformSettings) for (const settings of Object.values(next.platformSettings)) {
    if (settings.inputs !== undefined || settings.input !== undefined) {
      settings.inputs = logicalInputs(settings.inputs ?? ['mouse', 'keyboard', ...(settings.input && settings.input !== 'none' ? [settings.input] : [])]);
      delete settings.input;
    }
  }
  return next;
}
/** Logical selection; native runtime resolution happens once at managed execution preparation. */
export function selectionOf(m: Manifest): RoleSelection {
  const inputs = logicalInputs(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]);
  return { input: inputs.find((n) => n !== 'mouse' && n !== 'keyboard') ?? 'none', inputs,
    display: m.display ?? 'desktop', platform: m.platform ?? '' };
}

/** What the project is built for (`host` when unset). */
export function buildTargetOf(m: Manifest): BuildTarget {
  return m.target ?? 'host';
}

/** Built for a headset: the WebXR target with a headset platform. The Browser target (no platform) is not a headset. */
export function isHeadsetBuild(m: Pick<Manifest, 'target' | 'platform'>): boolean {
  return buildTargetOf(m as Manifest) === 'webxr' && !!m.platform;
}

/** The package identity: the platform's section of `plugins` (null standalone or without one). */
export function identityOf(m: Manifest): Record<string, unknown> | null {
  return m.platform ? (m.plugins?.[m.platform] ?? null) : null;
}

/** Folder of the workspace that holds every project: projects/<section>/<project>/, projects/archive/<project>/. */
export const PROJECTS = 'projects';
/** projects/archive/<project>: archived projects (flat). Not a section name. */
export const ARCHIVE = 'archive';
/** projects/unsorted/<project>: projects in no section, and new ones. Shown last; not a section of the layout. */
export const UNSORTED = 'unsorted';
/** Folder names that are not sections. */
export const RESERVED_SECTIONS = [ARCHIVE, UNSORTED];

function canonicalRendering(manifest: Manifest): Manifest {
  return { ...manifest,
    ...(manifest.rendering && { rendering: selectRendering(manifest.rendering) }),
    ...(manifest.renderingDefaults && { renderingDefaults: selectRendering(manifest.renderingDefaults) }),
  };
}

/** Reads the project folder `dir` with the given id; null when it holds no manifest. */
export async function readProject(dir: string, id: string, section: string | null): Promise<Project | null> {
  const manifestName = await manifestFile(dir), file = path.join(dir, manifestName);
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch {
    return null;  // not a project
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1)
    return { id, dir, section, manifestFile: manifestName, manifest: null, errors: [{ field: '', message: 'Manifest must be a regular, unlinked file' }], manifestMtimeMs: stat.mtimeMs };
  let manifest: unknown;
  try {
    // Windows tools (PowerShell 5, older Notepad) write UTF-8 with a byte-order mark.
    manifest = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^﻿/, ''));
  } catch (e) {
    return { id, dir, section, manifestFile: manifestName, manifest: null, errors: [{ field: '', message: `${file}: ${(e as Error).message}` }], manifestMtimeMs: stat.mtimeMs };
  }
  const errors = validateManifest(manifest, dir);
  return { id, dir, section, manifestFile: manifestName, manifest: errors.length ? null : canonicalRendering(manifest as Manifest), errors, manifestMtimeMs: stat.mtimeMs };
}

const subdirs = async (dir: string) =>
  (await fs.readdir(dir, { withFileTypes: true }).catch(() => [] as import('node:fs').Dirent[])).filter((e) => e.isDirectory()).map((e) => e.name);

/** The section folders under projects/ (unsorted included, archive not), sorted. */
export async function sectionFolders(ws: string): Promise<string[]> {
  return (await subdirs(path.join(ws, PROJECTS))).filter((n) => n.toLowerCase() !== ARCHIVE).sort((a, b) => a.localeCompare(b));
}

/**
 * Live projects: every projects/<section>/<project> with a manifest, sorted by id. The id is the project's folder
 * name, unique across sections, so it stays the same when the project moves between sections. A second project
 * with a name already taken is listed broken under "<name>@<section>".
 */
export async function discoverProjects(ws: string, folder?: string): Promise<Project[]> {
  const out: Project[] = [];
  const seen = new Map<string, string>();
  for (const section of await sectionFolders(ws)) {
    for (const name of (await subdirs(path.join(ws, PROJECTS, section))).sort()) {
      const key = name.toLowerCase();
      if (folder && key !== folder) continue;
      const taken = seen.get(key);
      const p = await readProject(path.join(ws, PROJECTS, section, name), taken === undefined ? name : `${name}@${section}`, section);
      if (!p) continue;
      if (taken !== undefined) {
        p.manifest = null;
        p.errors = [{ field: '', message: `another project named ${name} is in ${taken}: project folder names must be unique` }];
      } else seen.set(key, section);
      out.push(p);
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Archived projects (projects/archive/<project>); their ids are "archive/<project>". */
export async function discoverArchived(ws: string, folder?: string): Promise<Project[]> {
  const out: Project[] = [];
  for (const name of (await subdirs(path.join(ws, PROJECTS, ARCHIVE))).sort()) {
    if (folder && name.toLowerCase() !== folder) continue;
    const p = await readProject(path.join(ws, PROJECTS, ARCHIVE, name), `${ARCHIVE}/${name}`, null);
    if (p) out.push(p);
  }
  return out;
}

/** Live and archived projects: everything that can be selected, run and built. */
export async function discoverAll(ws: string, folder?: string): Promise<Project[]> {
  if (!folder) return [...(await discoverProjects(ws)), ...(await discoverArchived(ws))];
  const [live, archived] = await Promise.all([discoverProjects(ws, folder), discoverArchived(ws, folder)]);
  return [...live, ...archived];
}

export const isArchivedId = (id: string) => /^(?:(?:bundled|workspace):)?archive\//.test(id);
/** "archive/x" -> "x" (the id it has when live). */
export const liveId = (id: string) => id.replace(/^((?:bundled|workspace):)?archive\//, '$1');

export class MoveRefused extends Error {}

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

/** A section folder name: no path or reserved characters, not reserved. Returns the problem or null. */
export function sectionNameProblem(name: string): string | null {
  if (!name.trim() || name !== name.trim()) return 'a section name cannot be empty or start or end with a space';
  if (/[\\/:*?"<>|]/.test(name) || /\.$/.test(name) || name === '.' || name === '..') return `"${name}" cannot be a folder name`;
  if (RESERVED_SECTIONS.some((r) => r.toLowerCase() === name.toLowerCase())) return `"${name}" is reserved`;
  return null;
}

/**
 * Why a project's folder must stay where it is: it is an active delivery live folder (`.delivery-live` names this
 * folder and has not expired), which work in progress addresses by its path. Null when it may move.
 */
export async function liveFolderRefusal(p: Project, now = Date.now()): Promise<string | null> {
  let marker: { folder?: unknown; expiresAt?: unknown };
  try { marker = JSON.parse(await fs.readFile(path.join(p.dir, '.delivery-live'), 'utf8')); } catch { return null; }
  const expires = typeof marker?.expiresAt === 'string' ? Date.parse(marker.expiresAt) : NaN;
  if (!(expires > now) || typeof marker.folder !== 'string' || path.resolve(marker.folder).toLowerCase() !== path.resolve(p.dir).toLowerCase()) return null;
  const until = new Date(expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${path.basename(p.dir)} cannot be moved: its folder is a live delivery folder until ${until}, and moving it would break the work in progress there. Turn live delivery off for it, or wait until it ends.`;
}

/**
 * Moves a project folder (a plain rename: node_modules links move along unchanged, nothing is copied or deleted).
 * `to` is a section folder name, or ARCHIVE. Refuses when the target exists.
 */
export async function moveProject(ws: string, p: Project, to: string): Promise<string> {
  if (!(await exists(path.join(p.dir, await manifestFile(p.dir))))) throw new MoveRefused(`no project at ${path.relative(ws, p.dir)}`);
  const dest = path.join(ws, PROJECTS, to, path.basename(p.dir));
  if (path.resolve(dest) === path.resolve(p.dir)) return dest;
  if (await exists(dest)) throw new MoveRefused(`${path.relative(ws, dest)} already exists`);
  const live = await liveFolderRefusal(p);
  if (live) throw new MoveRefused(live);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  // The panel's own requests read the manifests inside project folders, so a drop can land during one of those reads.
  try { await retryHeldRename(p.dir, dest); }
  catch (error) {
    // Still held after the bounded retry, such as by a terminal, editor or dev server; the folder is left where it was.
    if (!heldByAnotherProgram(error)) throw error;
    throw new MoveRefused(`${path.basename(p.dir)} cannot be moved: another program is using its folder (a dev server, terminal or editor). Close it and try again.`);
  }
  await removeIfEmpty(path.dirname(p.dir));
  return dest;
}

/**
 * Removes a section folder that holds nothing (or only a .gitkeep); keeps projects/ itself. One another program still
 * uses, such as a terminal working in it, stays where it is and is logged.
 */
export async function removeIfEmpty(dir: string): Promise<void> {
  if (path.basename(path.dirname(dir)) !== PROJECTS) return;
  const left = await fs.readdir(dir).catch(() => null);
  if (!left || left.some((n) => n !== '.gitkeep')) return;
  const kept = await removeHeldFolder(dir);
  if (kept) log(`[projects] Kept the empty section folder ${path.basename(dir)} (${kept.reason})`);
}

/** Folders in a section with a package.json but no manifest ("<section>/<folder>"): candidates for "create manifest". */
export async function unregisteredApps(ws: string): Promise<string[]> {
  const out: string[] = [];
  for (const section of await sectionFolders(ws)) {
    for (const name of await subdirs(path.join(ws, PROJECTS, section))) {
      const dir = path.join(ws, PROJECTS, section, name);
      const has = (f: string) => exists(path.join(dir, f));
      if ((await has('package.json')) && !(await has(MANIFEST)) && !(await has(LEGACY_MANIFEST))) out.push(`${section}/${name}`);
    }
  }
  return out.sort();
}

/** A default manifest for an app folder, from its package.json. */
/**
 * The manifest of a new app. It runs with the same providers as `like` (an existing app of the workspace), and
 * gets an identity for its platform (id and title from the folder, version 0.1.0); without one: standalone.
 */
export async function defaultManifest(dir: string, like?: Manifest | null): Promise<Manifest> {
  const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')) as { name?: string; scripts?: Record<string, string> };
  const name = path.basename(dir);
  const m: Manifest = {
    name,
    kind: 'app',
    entry: 'dist',
    scripts: { ...(pkg.scripts?.build ? { build: 'build' } : {}), ...(pkg.scripts?.dev ? { dev: 'dev' } : {}) },
  };
  if (like?.inputs) m.inputs = [...like.inputs];
  else if (like?.input) m.input = like.input;
  if (like?.display) m.display = like.display;
  if (like?.platform) {
    m.platform = like.platform;
    m.plugins = { [like.platform]: { id: name, title: name, version: '0.1.0' } };
  }
  return m;
}

export class ManifestConflictError extends Error {}

export async function replaceFile(temporary: string, file: string, rename: (from: string, to: string) => Promise<void> = fs.rename, platform = process.platform): Promise<void> {
  return retryHeldRename(temporary, file, rename, platform);
}

/**
 * Validates and writes a manifest. With `expectedMtimeMs`, refuses when the file changed on
 * disk since it was read (hand edits win; the panel reloads instead of overwriting).
 */
export async function saveManifest(dir: string, manifest: Manifest, expectedMtimeMs?: number): Promise<{ errors: FieldError[]; mtimeMs: number }> {
  const errors = validateManifest(manifest, dir);
  if (errors.length) return { errors, mtimeMs: expectedMtimeMs ?? 0 };
  manifest = canonicalInputs(canonicalRendering(manifest));
  const file = path.join(dir, await manifestFile(dir));
  if (expectedMtimeMs !== undefined) {
    const now = await fs.stat(file).then((s) => s.mtimeMs, () => 0);
    if (now !== expectedMtimeMs) throw new ManifestConflictError(`${file} changed on disk; reload the project before saving`);
  }
  const temporary = path.join(dir, `.xrb-manifest-${randomUUID()}.tmp`);
  const handle = await fs.open(temporary, 'wx', 0o600);
  try {
    try { await handle.writeFile(JSON.stringify(manifest, null, 2) + '\n'); await handle.sync(); }
    finally { await handle.close(); }
    if (expectedMtimeMs !== undefined && (await fs.stat(file)).mtimeMs !== expectedMtimeMs) throw new ManifestConflictError(`${file} changed during save; reload the project`);
    await replaceFile(temporary, file);
  } finally { await fs.unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
  return { errors: [], mtimeMs: (await fs.stat(file)).mtimeMs };
}

/** Next patch version after the highest of the given versions (e.g. 0.1.0 -> 0.1.1). */
export function nextVersion(...versions: Array<string | undefined>): string {
  const parsed = versions.filter((v): v is string => !!v && VERSION.test(v)).map((v) => v.split('.').map(Number));
  if (!parsed.length) return '0.1.0';
  parsed.sort(compareParts);
  const top = [...parsed[parsed.length - 1]];
  while (top.length < 3) top.push(0);
  top[top.length - 1]++;
  return top.join('.');
}

export function compareVersions(a: string, b: string): number {
  return compareParts(a.split('.').map(Number), b.split('.').map(Number));
}

function compareParts(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
