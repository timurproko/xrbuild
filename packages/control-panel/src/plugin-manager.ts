// Workspace plugin metadata and preferences. Never move or delete a plugin to disable it:
// a disabled folder remains available to rebuild, but is not loaded for runs or packaging.
import { existsSync, readdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { manifestFile as findManifest, replaceFile, validateManifest, type ProjectKind } from './projects.ts';
import { handProviderDeclarations, type HandProviderDeclaration } from './hand-provider-contract.ts';
import { handMeshDeclaration, type HandMeshDeclaration } from './hand-mesh-contract.ts';
import { handCorrectionDeclaration, type HandCorrectionDeclaration } from './hand-correction-contract.ts';
import { pythonDeclaration, type PythonDeclaration } from './python-env.ts';
import { debugTopicDeclarations, type PluginDebugTopic } from './debug-topic-contract.ts';

export const PLUGIN_PREFS = 'xrb-plugins.json';
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const KEY = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const VERSION = /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
const SAMPLE_ID = /^[a-z][a-z0-9-]{0,47}$/;
const SAMPLE_PATH = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*)*$/;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
import { validShortcut } from '../ui/shared/models/shortcut.ts';

export type SettingValue = string | number | boolean;
export interface PluginSettingOption { value: string; label: string }
export interface PluginSetting {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'select' | 'shortcut' | 'choice';
  default?: SettingValue;
  hint?: string;
  section?: string;
  /** Runtime text setting: refers to a file on the target machine, never a bundled author file. */
  targetMachinePath?: boolean;
  /** Config uses a boolean destination key; runtime settings use an exact value on another runtime setting. */
  shownWhen?: string | { key: string; equals: SettingValue };
  /**
   * Runtime settings and config: rarely changed; Settings folds it under Advanced. A runtime setting folds at the end of
   * its own `section`; the manifest's top-level `advancedSettings` list sets it too.
   */
  advanced?: boolean;
  /** Config only: kept in the plugin's config file but not shown in Settings (the plugin's own setup writes it). */
  hidden?: boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: PluginSettingOption[];
  /** Config `choice` only: other config fields whose values the plugin needs to list this field's options. */
  dependsOn?: string[];
  /**
   * Runtime settings only: what the running app actually uses for this field, read from the plugin's hand status line.
   * `pattern` is matched against that line's text; `text` is shown after the field, `{1}` replaced by its first group.
   */
  inUse?: { pattern: string; text: string };
}
export interface PluginSample { id: string; path: string; dir: string; name: string; kind: ProjectKind; description?: string }
export const PLUGIN_TYPES = ['display', 'input', 'platform', 'publisher', 'post-processing', 'plugin'] as const;
export type PluginType = typeof PLUGIN_TYPES[number];
export const PLUGIN_PANEL_TARGETS = ['webxr'] as const;
export type PluginPanelTarget = typeof PLUGIN_PANEL_TARGETS[number];
export interface PluginMeta { /** False: the plugin starts disabled until the user enables it. */ enabledByDefault?: boolean; handCorrection?: HandCorrectionDeclaration; debugTopics?: PluginDebugTopic[]; debugWarnings?: string[]; handMesh?: HandMeshDeclaration; /** Core-provisioned Python environment the plugin's setup may ask for. */ python?: PythonDeclaration; handProviders?: HandProviderDeclaration[]; title?: string; type?: PluginType; version?: string; hidden?: boolean; /** legacy display title */ name?: string; description?: string; settingsDescription?: string; icon?: string; glyph?: string; /** Draw the glyph with its inner detail instead of a flat silhouette tint. */ glyphDetail?: boolean; screenName?: string; displayMode?: string; settings?: PluginSetting[]; panelSettings?: PluginSetting[]; panelTools?: unknown[]; panelTargets?: PluginPanelTarget[]; panelProviderNames?: Record<string, string>; panelHiddenProviders?: string[]; panelSamples?: PluginSample[]; /** User-owned config/plugins/<id>/config.json schema. */ config?: PluginSetting[]; exports?: Record<string, string>; references?: Record<string, { plugin: string; export: string }> }
export interface PluginPrefs { disabled: string[]; /** Plugins off by default that the user turned on. */ enabled?: string[]; settings: Record<string, Record<string, SettingValue>>; panelSettings: Record<string, Record<string, SettingValue>>; origins?: Record<string, 'bundled' | 'workspace'> }
const empty = (): PluginPrefs => ({ disabled: [], settings: {}, panelSettings: {} });

export function pluginFolders(workspace: string): string[] {
  const root = path.join(workspace, 'plugins');
  return existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && ID.test(e.name) && existsSync(path.join(root, e.name, 'xrb-plugin.json'))).map((e) => e.name).sort() : [];
}

async function preferenceBytes(workspace: string): Promise<Buffer | null> {
  const file = path.join(workspace, PLUGIN_PREFS);
  const stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 65536) throw new Error('Plugin preferences are unsafe or oversized; review the user preferences file');
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error('Plugin preferences changed while reading');
    const buffer = Buffer.alloc(65537); let size = 0;
    while (size < buffer.length) { const read = await handle.read(buffer, size, buffer.length - size, null); if (!read.bytesRead) break; size += read.bytesRead; }
    if (size > 65536) throw new Error('Plugin preferences are oversized');
    return buffer.subarray(0, size);
  } finally { await handle.close(); }
}
export async function pluginPrefsRevision(workspace: string): Promise<string> {
  return createHash('sha256').update(await preferenceBytes(workspace) ?? 'missing').digest('hex');
}
function parsePreferences(data: Buffer | null): Record<string, any> {
  let parsed: unknown;
  try { parsed = JSON.parse(data?.toString('utf8') ?? '{}'); }
  catch { throw new Error('Plugin preferences contain invalid JSON; review the user preferences file'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${PLUGIN_PREFS} must contain an object`);
  return parsed as Record<string, any>;
}
const preferenceIds = (value: unknown): string[] => Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && (ID.test(id) || /^(bundled|workspace):[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id))) : [];
export async function readPluginPrefs(workspace: string): Promise<PluginPrefs> {
  const parsed: unknown = parsePreferences(await preferenceBytes(workspace));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${PLUGIN_PREFS} must contain an object`);
  const raw = parsed as Partial<PluginPrefs>;
  if (raw.origins !== undefined && (!raw.origins || typeof raw.origins !== 'object' || Array.isArray(raw.origins)
    || Object.entries(raw.origins).some(([id, origin]) => !ID.test(id) || id !== id.toLowerCase() || !['bundled', 'workspace'].includes(origin))))
    throw new Error(`${PLUGIN_PREFS}: origins must map lowercase plugin IDs to bundled or workspace`);
  return {
    ...(raw.origins ? { origins: raw.origins } : {}),
    disabled: preferenceIds(raw.disabled),
    ...(Array.isArray(raw.enabled) ? { enabled: preferenceIds(raw.enabled) } : {}),
    settings: raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {},
    panelSettings: raw.panelSettings && typeof raw.panelSettings === 'object' && !Array.isArray(raw.panelSettings) ? raw.panelSettings : {},
  };
}

export async function updatePluginPrefs(workspace: string, change: (prefs: PluginPrefs) => void | Promise<void>, core = workspace, afterWrite?: () => Promise<void>, beforeCommit?: () => void): Promise<void> {
  const file = path.join(workspace, PLUGIN_PREFS), lockFile = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file);
  await fs.mkdir(workspace, { recursive: true });
  // The checked preference path shares the lock's parent. Exclusive creation refuses any existing
  // lock leaf (including links); do not realpath a competing writer's transient/deleting lock.
  const lock = await fs.open(lockFile, 'wx', 0o600).catch((error: NodeJS.ErrnoException) => {
    // Windows can report a competing delete-pending lock as EPERM, not EEXIST.
    // Refuse acquisition without inspecting/removing the transient leaf or running the mutation.
    if (error.code === 'EEXIST' || process.platform === 'win32' && error.code === 'EPERM') throw new Error('Plugin preference lock exists or is unavailable; verify the previous writer stopped before recovery', { cause: error });
    throw error;
  });
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
    const before = await pluginPrefsRevision(workspace), raw = parsePreferences(await preferenceBytes(workspace)), prefs = await readPluginPrefs(workspace);
    await change(prefs);
    const text = `${JSON.stringify({ ...raw, ...prefs }, null, 2)}\n`;
    if (Buffer.byteLength(text) > 65536) throw new Error('Plugin preferences are oversized');
    if (before !== await pluginPrefsRevision(workspace)) throw new Error('Plugin preferences changed; reload before saving');
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
    await replaceFile(temp, file, async (from, to) => {
      // A Windows sharing violation can delay the commit. Recheck before each attempt so an outside edit wins.
      assertWritablePath(core, workspace, file);
      if (before !== await pluginPrefsRevision(workspace)) throw new Error('Plugin preferences changed; reload before saving');
      beforeCommit?.();
      await fs.rename(from, to);
    });
    await afterWrite?.();
  } finally {
    await fs.unlink(temp).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    await lock.close(); await fs.unlink(lockFile);
  }
}
export async function savePluginPrefs(workspace: string, prefs: PluginPrefs): Promise<void> {
  await updatePluginPrefs(workspace, current => { Object.assign(current, prefs); });
}

async function sampleProject(workspace: string, pluginId: string, value: unknown): Promise<PluginSample> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${pluginId}: panel.samples must contain objects`);
  const sample = value as Record<string, unknown>;
  if (typeof sample.id !== 'string' || !SAMPLE_ID.test(sample.id)) throw new Error(`${pluginId}: invalid panel sample id`);
  if (typeof sample.path !== 'string' || !SAMPLE_PATH.test(sample.path)) throw new Error(`${pluginId}: invalid panel sample path`);
  if (sample.description !== undefined && (typeof sample.description !== 'string' || sample.description.length > 240 || /[\x00-\x1f\x7f]/.test(sample.description)))
    throw new Error(`${pluginId}: invalid panel sample description`);
  const root = path.join(workspace, 'plugins', pluginId), rootReal = await fs.realpath(root);
  let dir = root;
  for (const segment of sample.path.split('/')) {
    dir = path.join(dir, segment);
    const stat = await fs.lstat(dir).catch(() => null);
    if (!stat) throw new Error(`${pluginId}: panel sample ${sample.id} does not exist`);
    if (stat.isSymbolicLink()) throw new Error(`${pluginId}: panel sample ${sample.id} uses a symbolic link`);
  }
  const dirReal = await fs.realpath(dir), relative = path.relative(rootReal, dirReal);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`${pluginId}: panel sample ${sample.id} escapes its plugin`);
  const manifestName = await findManifest(dirReal), manifestFile = path.join(dirReal, manifestName), manifestStat = await fs.lstat(manifestFile).catch(() => null);
  if (!manifestStat?.isFile() || manifestStat.isSymbolicLink() || manifestStat.nlink !== 1 || manifestStat.size > 65536) throw new Error(`${pluginId}: panel sample ${sample.id} has no regular ${manifestName}`);
  let manifest: unknown;
  try { manifest = JSON.parse((await fs.readFile(manifestFile, 'utf8')).replace(/^﻿/, '')); }
  catch { throw new Error(`${pluginId}: panel sample ${sample.id} has invalid ${manifestName}`); }
  const problems = validateManifest(manifest, dirReal);
  if (problems.length) throw new Error(`${pluginId}: panel sample ${sample.id} has invalid ${manifestName}: ${problems.map((problem) => `${problem.field}: ${problem.message}`).join('; ')}`);
  const project = manifest as { name: string; kind: ProjectKind };
  return { id: sample.id, path: sample.path, dir: dirReal, name: project.name, kind: project.kind,
    ...(typeof sample.description === 'string' && sample.description.trim() ? { description: sample.description.trim() } : {}) };
}

const SETTING_TYPES = ['text', 'number', 'boolean', 'select', 'shortcut', 'choice'] as const;
const SETTING_KEYS = new Set(['key', 'label', 'type', 'default', 'hint', 'section', 'shownWhen', 'advanced', 'hidden', 'min', 'max', 'step', 'options', 'targetMachinePath', 'dependsOn', 'inUse']);
const settingText = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
const settingValueText = (value: unknown): value is string => typeof value === 'string' && value.length <= 1024 && !/[\x00-\x1f\x7f]/.test(value);

function settingFields(pluginId: string, source: 'settings' | 'conditionalSettings' | 'panel.settings' | 'config', value: unknown): PluginSetting[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) throw new Error(`${pluginId}: ${source} must be a list of at most 32 fields`);
  const runtime = source === 'settings' || source === 'conditionalSettings';
  const fields = value.map((entry, index): PluginSetting => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`${pluginId}: ${source}[${index}] must be an object`);
    const raw = entry as Record<string, unknown>;
    for (const key of Object.keys(raw)) if (!SETTING_KEYS.has(key)) throw new Error(`${pluginId}: ${source}[${index}] contains unknown field ${key}`);
    if (typeof raw.key !== 'string' || !KEY.test(raw.key)) throw new Error(`${pluginId}: ${source}[${index}] has an invalid key`);
    if (!settingText(raw.label, 80)) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid label`);
    if (typeof raw.type !== 'string' || !SETTING_TYPES.includes(raw.type as PluginSetting['type'])) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid type`);
    if (raw.hint !== undefined && (typeof raw.hint !== 'string' || raw.hint.length > 240 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw.hint))) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid hint`);
    if (raw.section !== undefined && !settingText(raw.section, 80)) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid section`);
    if (raw.targetMachinePath !== undefined && (!runtime || raw.type !== 'text' || typeof raw.targetMachinePath !== 'boolean')) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid targetMachinePath flag`);
    if (raw.advanced !== undefined && ((!runtime && source !== 'config') || typeof raw.advanced !== 'boolean')) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid advanced flag`);
    if (raw.hidden !== undefined && (source !== 'config' || typeof raw.hidden !== 'boolean')) throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid hidden flag`);
    let shownWhen: PluginSetting['shownWhen'];
    if (raw.shownWhen !== undefined) {
      const invalid = () => new Error(`${pluginId}: ${source}.${raw.key} has an invalid shownWhen`);
      if (source === 'config' && typeof raw.shownWhen === 'string' && KEY.test(raw.shownWhen)) shownWhen = raw.shownWhen;
      else if (runtime && raw.shownWhen && typeof raw.shownWhen === 'object' && !Array.isArray(raw.shownWhen)) {
        const { key, equals } = raw.shownWhen as Record<string, unknown>;
        if (Object.keys(raw.shownWhen).length !== 2 || typeof key !== 'string' || !KEY.test(key)
          || (typeof equals !== 'string' && typeof equals !== 'number' && typeof equals !== 'boolean')) throw invalid();
        shownWhen = { key, equals };
      } else throw invalid();
    }
    // A choice's options come from the plugin at runtime, so only the user's own config can declare one.
    if (raw.type === 'choice' && source !== 'config') throw new Error(`${pluginId}: ${source}.${raw.key}: choice fields are config only`);
    if (raw.dependsOn !== undefined && (raw.type !== 'choice' || !Array.isArray(raw.dependsOn) || raw.dependsOn.length > 8
      || raw.dependsOn.some(key => typeof key !== 'string' || !KEY.test(key) || key === raw.key) || new Set(raw.dependsOn).size !== raw.dependsOn.length))
      throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid dependsOn`);
    if (raw.inUse !== undefined) {
      const inUse = raw.inUse as Record<string, unknown> | null;
      let compiles = false;
      try { compiles = typeof inUse?.pattern === 'string' && new RegExp(inUse.pattern).source.length > 0; } catch { compiles = false; }
      if (!runtime || !inUse || typeof inUse !== 'object' || Array.isArray(inUse) || Object.keys(inUse).some(key => key !== 'pattern' && key !== 'text')
        || !compiles || (inUse.pattern as string).length > 160 || !settingText(inUse.text, 80) || !(inUse.text as string).includes('{1}'))
        throw new Error(`${pluginId}: ${source}.${raw.key} has an invalid inUse`);
    }
    const field: PluginSetting = { key: raw.key, label: raw.label.trim(), type: raw.type as PluginSetting['type'],
      ...(typeof raw.hint === 'string' && raw.hint.trim() ? { hint: raw.hint.trim() } : {}),
      ...(typeof raw.section === 'string' ? { section: raw.section.trim() } : {}),
      ...(shownWhen !== undefined ? { shownWhen } : {}),
      ...(raw.advanced === true ? { advanced: true } : {}),
      ...(raw.hidden === true ? { hidden: true } : {}),
      ...(Array.isArray(raw.dependsOn) && raw.dependsOn.length ? { dependsOn: [...raw.dependsOn as string[]] } : {}),
      ...(typeof raw.targetMachinePath === 'boolean' ? { targetMachinePath: raw.targetMachinePath } : {}),
      ...(raw.inUse ? { inUse: { pattern: (raw.inUse as { pattern: string }).pattern, text: (raw.inUse as { text: string }).text.trim() } } : {}) };
    if (field.type === 'number') {
      for (const key of ['min', 'max', 'step'] as const) if (raw[key] !== undefined && (typeof raw[key] !== 'number' || !Number.isFinite(raw[key]))) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid ${key}`);
      if (typeof raw.min === 'number') field.min = raw.min;
      if (typeof raw.max === 'number') field.max = raw.max;
      if (typeof raw.step === 'number') field.step = raw.step;
      if (field.min !== undefined && field.max !== undefined && field.min > field.max) throw new Error(`${pluginId}: ${source}.${field.key} has invalid limits`);
      if (field.step !== undefined && field.step <= 0) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid step`);
      if (raw.default !== undefined && (typeof raw.default !== 'number' || !Number.isFinite(raw.default) || field.min !== undefined && raw.default < field.min || field.max !== undefined && raw.default > field.max)) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid default`);
    } else if (field.type === 'select') {
      if (!Array.isArray(raw.options) || !raw.options.length || raw.options.length > 32) throw new Error(`${pluginId}: ${source}.${field.key} must have 1–32 options`);
      field.options = raw.options.map((option, optionIndex) => {
        if (!option || typeof option !== 'object' || Array.isArray(option)) throw new Error(`${pluginId}: ${source}.${field.key}.options[${optionIndex}] must be an object`);
        const candidate = option as Record<string, unknown>;
        if (Object.keys(candidate).some((key) => !['value', 'label'].includes(key)) || !settingText(candidate.value, 80) || !settingText(candidate.label, 80)) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid option`);
        return { value: candidate.value as string, label: (candidate.label as string).trim() };
      });
      if (new Set(field.options.map((option) => option.value)).size !== field.options.length) throw new Error(`${pluginId}: ${source}.${field.key} has duplicate options`);
      if (raw.default !== undefined && (typeof raw.default !== 'string' || !field.options.some((option) => option.value === raw.default))) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid default`);
    } else {
      if (raw.options !== undefined || raw.min !== undefined || raw.max !== undefined || raw.step !== undefined) throw new Error(`${pluginId}: ${source}.${field.key} has properties unsupported by ${field.type}`);
      if (raw.default !== undefined && (field.type === 'text' || field.type === 'choice' ? !settingValueText(raw.default) : field.type === 'shortcut' ? !validShortcut(raw.default) : typeof raw.default !== 'boolean')) throw new Error(`${pluginId}: ${source}.${field.key} has an invalid default`);
    }
    if (raw.default !== undefined) field.default = raw.default as SettingValue;
    return field;
  });
  if (new Set(fields.map((field) => field.key)).size !== fields.length) throw new Error(`${pluginId}: ${source} keys must be distinct`);
  for (const field of fields) for (const key of field.dependsOn ?? [])
    if (!fields.some(other => other.key === key)) throw new Error(`${pluginId}: ${source}.${field.key} dependsOn names no field ${key}`);
  // Options reload when a dependency changes: a cycle would never settle.
  const visiting = new Set<string>(), done = new Set<string>();
  const visit = (key: string) => {
    if (done.has(key)) return;
    if (visiting.has(key)) throw new Error(`${pluginId}: ${source} dependsOn must not form a cycle`);
    visiting.add(key); for (const next of fields.find(item => item.key === key)?.dependsOn ?? []) visit(next); visiting.delete(key); done.add(key);
  };
  for (const field of fields) visit(field.key);
  return fields;
}

function runtimeSettingFields(id: string, raw: PluginMeta & { conditionalSettings?: unknown }): PluginSetting[] {
  const ordinary = settingFields(id, 'settings', raw.settings);
  const conditional = settingFields(id, 'conditionalSettings', raw.conditionalSettings);
  if (ordinary.length + conditional.length > 32) throw new Error(`${id}: settings and conditionalSettings must contain at most 32 runtime fields in total`);
  const sections = new Map<string, string | undefined>();
  let section: string | undefined;
  for (const field of ordinary) {
    section = field.section ?? section;
    sections.set(field.key, section);
    const condition = field.shownWhen;
    if (!condition || typeof condition === 'string') continue;
    const controller = ordinary.find(setting => setting.key === condition.key && setting !== field);
    if (!controller) throw new Error(`${id}: settings.${field.key} shownWhen must name another runtime setting`);
    if (!validSettingValue(controller, condition.equals)) throw new Error(`${id}: settings.${field.key} shownWhen equals is not valid for ${controller.key}`);
  }
  const inserts = new Map<string, PluginSetting[]>();
  for (const field of conditional) {
    const label = `${id}: conditionalSettings.${field.key}`, condition = field.shownWhen;
    if (!condition || typeof condition === 'string') throw new Error(`${label} requires shownWhen`);
    const controller = ordinary.find(setting => setting.key === condition.key);
    if (!controller || field.key === condition.key) throw new Error(`${label} shownWhen must name another ordinary runtime setting`);
    if (!validSettingValue(controller, condition.equals)) throw new Error(`${label} shownWhen equals is not valid for ${controller.key}`);
    if (field.section !== undefined && field.section !== sections.get(controller.key)) throw new Error(`${label} section must match its controller's section`);
    const siblings = inserts.get(controller.key) ?? [];
    siblings.push(field);
    inserts.set(controller.key, siblings);
  }
  // An appended field would land in the last section's run, not necessarily its controller's run.
  return ordinary.flatMap(field => [field, ...(inserts.get(field.key) ?? [])]);
}

export async function pluginMeta(workspace: string, id: string): Promise<PluginMeta> {
  if (!pluginFolders(workspace).includes(id)) throw new Error(`no plugin ${id}`);
  const file = path.join(workspace, 'plugins', id, 'xrb-plugin.json'), stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 65536) throw new Error(`${id}: plugin metadata must be a bounded regular unlinked file`);
  const handle = await fs.open(file, 'r'); let data: string;
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error(`${id}: plugin metadata changed while opening`);
    const bytes = Buffer.alloc(65537); let size = 0;
    while (size < bytes.length) { const read = await handle.read(bytes, size, bytes.length - size, null); if (!read.bytesRead) break; size += read.bytesRead; }
    if (size > 65536) throw new Error(`${id}: plugin metadata is oversized`);
    data = bytes.subarray(0, size).toString('utf8');
  } finally { await handle.close(); }
  let raw: PluginMeta;
  try { raw = JSON.parse(data); } catch { throw new Error(`${id}: invalid xrb-plugin.json`); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${id}: invalid xrb-plugin.json`);
  if (raw.title === undefined) throw new Error(`${id}: xrb-plugin.json requires title`);
  if (raw.type === undefined) throw new Error(`${id}: xrb-plugin.json requires type`);
  if (raw.version === undefined) throw new Error(`${id}: xrb-plugin.json requires version`);
  if (raw.title !== undefined && (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.length > 80 || /[\x00-\x1f\x7f]/.test(raw.title))) throw new Error(`${id}: invalid plugin title`);
  if (raw.type !== undefined && !PLUGIN_TYPES.includes(raw.type)) throw new Error(`${id}: invalid plugin type`);
  if (typeof raw.version !== 'string' || !VERSION.test(raw.version)) throw new Error(`${id}: invalid plugin version`);
  if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') throw new Error(`${id}: hidden must be boolean`);
  if (raw.enabledByDefault !== undefined && typeof raw.enabledByDefault !== 'boolean') throw new Error(`${id}: enabledByDefault must be boolean`);
  if (raw.glyph !== undefined && (typeof raw.glyph !== 'string' || !raw.glyph.trim() || raw.glyph !== raw.glyph.trim() || raw.glyph.length > 16 || /[\x00-\x1f\x7f]/.test(raw.glyph) || [...graphemes.segment(raw.glyph)].length !== 1))
    throw new Error(`${id}: glyph must be one bounded visible character`);
  if (raw.glyphDetail !== undefined && typeof raw.glyphDetail !== 'boolean') throw new Error(`${id}: glyphDetail must be boolean`);
  const panel = (raw as PluginMeta & { panel?: unknown }).panel;
  if (panel !== undefined && (!panel || typeof panel !== 'object' || Array.isArray(panel))) throw new Error(`${id}: panel must be an object`);
  const panelTools = (panel as { tools?: unknown } | undefined)?.tools;
  if (panelTools !== undefined && !Array.isArray(panelTools)) throw new Error(`${id}: panel.tools must be a list`);
  const panelSettings = settingFields(id, 'panel.settings', (panel as { settings?: unknown } | undefined)?.settings);
  const settingsDescription = (panel as { settingsDescription?: unknown } | undefined)?.settingsDescription;
  if (settingsDescription !== undefined && (typeof settingsDescription !== 'string' || !settingsDescription.trim() || settingsDescription.length > 240 || /[\x00-\x1f\x7f]/.test(settingsDescription)))
    throw new Error(`${id}: panel.settingsDescription must be bounded text`);
  const panelTargets = (panel as { targets?: unknown } | undefined)?.targets;
  if (panelTargets !== undefined && (!Array.isArray(panelTargets) || panelTargets.length > PLUGIN_PANEL_TARGETS.length ||
    panelTargets.some((target) => typeof target !== 'string' || !PLUGIN_PANEL_TARGETS.includes(target as PluginPanelTarget)) || new Set(panelTargets).size !== panelTargets.length))
    throw new Error(`${id}: panel.targets must contain unique supported targets`);
  const panelProviderNames = (panel as { providerNames?: unknown } | undefined)?.providerNames;
  if (panelProviderNames !== undefined && (!panelProviderNames || typeof panelProviderNames !== 'object' || Array.isArray(panelProviderNames) ||
    Object.keys(panelProviderNames).length > 8 || Object.entries(panelProviderNames).some(([runtimeName, exposedName]) => !ID.test(runtimeName) || typeof exposedName !== 'string' || !ID.test(exposedName)) ||
    new Set(Object.values(panelProviderNames)).size !== Object.keys(panelProviderNames).length))
    throw new Error(`${id}: panel.providerNames must map unique bounded provider IDs`);
  const panelHiddenProviders = (panel as { hiddenProviders?: unknown } | undefined)?.hiddenProviders;
  if (panelHiddenProviders !== undefined && (!Array.isArray(panelHiddenProviders) || panelHiddenProviders.length > 8 ||
    panelHiddenProviders.some((name) => typeof name !== 'string' || !ID.test(name)) || new Set(panelHiddenProviders).size !== panelHiddenProviders.length))
    throw new Error(`${id}: panel.hiddenProviders must contain unique bounded provider IDs`);
  const panelSampleValues = (panel as { samples?: unknown } | undefined)?.samples;
  if (panelSampleValues !== undefined && (!Array.isArray(panelSampleValues) || panelSampleValues.length > 8))
    throw new Error(`${id}: panel.samples must be a list of at most 8 samples`);
  const panelSamples = await Promise.all((panelSampleValues as unknown[] | undefined ?? []).map((sample) => sampleProject(workspace, id, sample)));
  if (new Set(panelSamples.map((sample) => sample.id)).size !== panelSamples.length) throw new Error(`${id}: panel sample IDs must be distinct`);
  const exports: Record<string, string> = {}, references: Record<string, { plugin: string; export: string }> = {};
  for (const kind of ['exports', 'references'] as const) {
    const values = raw[kind];
    if (values === undefined) continue;
    if (!values || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length > 32) throw new Error(`${id}: invalid component declarations`);
    for (const [key, value] of Object.entries(values)) {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(key)) throw new Error(`${id}: invalid component alias`);
      if (kind === 'exports') {
        if (typeof value !== 'string' || value.length > 256 || !/^\.\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.(?:mjs|js|ts)$/.test(value) || value.split('/').includes('..')) throw new Error(`${id}: component exports must be contained module paths`);
        exports[key] = value;
      } else {
        const target = value as Record<string, unknown>;
        if (!target || typeof target !== 'object' || Array.isArray(target) || Object.keys(target).some(key => !['plugin', 'export'].includes(key)) || typeof target.plugin !== 'string' || !/^(bundled|workspace):[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(target.plugin) || typeof target.export !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(target.export)) throw new Error(`${id}: component references require a qualified plugin and export`);
        references[key] = { plugin: target.plugin, export: target.export };
      }
    }
  }
  const settings = runtimeSettingFields(id, raw);
  if (new Set(settings.map(field => field.key)).size !== settings.length)
    throw new Error(`${id}: settings and conditionalSettings keys must be distinct`);
  if (new Set([...settings, ...panelSettings].map((field) => field.key)).size !== settings.length + panelSettings.length)
    throw new Error(`${id}: runtime and panel setting keys must be distinct`);
  // A top-level list folds runtime settings as their own `advanced: true` does. A core older than the per-setting flag
  // ignores unknown top-level keys but refuses that flag on a runtime setting, so a plugin that must still load there
  // folds its settings with this list.
  const advancedSettings = (raw as PluginMeta & { advancedSettings?: unknown }).advancedSettings;
  if (advancedSettings !== undefined) {
    if (!Array.isArray(advancedSettings) || advancedSettings.some(key => typeof key !== 'string') || new Set(advancedSettings).size !== advancedSettings.length)
      throw new Error(`${id}: advancedSettings must be a list of distinct setting keys`);
    for (const key of advancedSettings as string[]) {
      const field = settings.find(setting => setting.key === key);
      if (!field) throw new Error(`${id}: advancedSettings names no runtime setting ${key}`);
      field.advanced = true;
    }
  }
  const config = raw.config === undefined ? undefined : settingFields(id, 'config', raw.config);
  for (const field of config ?? []) if (field.shownWhen && !settings.some(setting => setting.key === field.shownWhen && setting.type === 'boolean'))
    throw new Error(`${id}: config.${field.key} shownWhen must name a boolean runtime setting`);
  return {
    ...debugTopicDeclarations(id, raw.debugTopics),
    title: typeof raw.title === 'string' ? raw.title.trim() : undefined,
    type: raw.type,
    version: raw.version,
    ...(raw.enabledByDefault === false ? { enabledByDefault: false } : {}),
    hidden: raw.hidden === true,
    name: typeof raw.name === 'string' ? raw.name : undefined,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    settingsDescription: typeof settingsDescription === 'string' ? settingsDescription.trim() : undefined,
    icon: typeof raw.icon === 'string' ? raw.icon : undefined,
    glyph: typeof raw.glyph === 'string' ? raw.glyph : undefined,
    ...(raw.glyphDetail === true ? { glyphDetail: true } : {}),
    screenName: typeof raw.screenName === 'string' ? raw.screenName.trim().slice(0, 100) : undefined,
    displayMode: typeof raw.displayMode === 'string' ? raw.displayMode.trim().slice(0, 32) : undefined,
    ...(raw.handProviders === undefined ? {} : { handProviders: handProviderDeclarations(raw.handProviders) }),
    ...(raw.handMesh === undefined ? {} : { handMesh: handMeshDeclaration(raw.handMesh) }),
    ...(raw.handCorrection === undefined ? {} : { handCorrection: handCorrectionDeclaration(raw.handCorrection) }),
    ...(raw.python === undefined ? {} : { python: pythonDeclaration(raw.python) }),
    panelTools: panelTools as unknown[] | undefined,
    panelSettings,
    panelTargets: panelTargets as PluginPanelTarget[] | undefined,
    panelProviderNames: panelProviderNames as Record<string, string> | undefined,
    panelHiddenProviders: panelHiddenProviders as string[] | undefined,
    panelSamples,
    ...(config === undefined ? {} : { config }),
    ...(raw.exports === undefined ? {} : { exports }),
    ...(raw.references === undefined ? {} : { references }),
    settings,
  };
}

/** An icon must be a PNG inside its plugin folder (even after following symlinks). */
export async function pluginIcon(workspace: string, id: string): Promise<string | null> {
  const meta = await pluginMeta(workspace, id);
  if (!meta.icon || path.isAbsolute(meta.icon) || !/\.png$/i.test(meta.icon)) return null;
  const root = await fs.realpath(path.join(workspace, 'plugins', id));
  const { containedPath } = await import('./extension-catalog.ts');
  const file = await containedPath(root, meta.icon).catch(() => null);
  if (!file) return null;
  const stat = await fs.lstat(file);
  return stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 ? file : null;
}

function validSettingValue(field: PluginSetting, value: unknown): value is SettingValue {
  return field.type === 'shortcut' && validShortcut(value) ||
    (field.type === 'text' || field.type === 'choice') && settingValueText(value) ||
    field.type === 'boolean' && typeof value === 'boolean' ||
    field.type === 'select' && typeof value === 'string' && field.options?.some(option => option.value === value) === true ||
    field.type === 'number' && typeof value === 'number' && Number.isFinite(value) &&
      (field.min === undefined || value >= field.min) && (field.max === undefined || value <= field.max);
}

export function validateSettings(fields: PluginSetting[], values: unknown): Record<string, SettingValue> {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('settings must be an object');
  const result: Record<string, SettingValue> = {};
  for (const [key, value] of Object.entries(values)) {
    const field = fields.find((f) => f.key === key);
    if (!field || !validSettingValue(field, value)) throw new Error(`invalid setting ${key}`);
    result[key] = value;
  }
  return result;
}

/**
 * What is stored for a plugin's settings: only values that differ from the field's default. A value left at its default
 * is not written, so a plugin that later changes that default reaches everyone who never chose otherwise.
 */
export function storedSettings(fields: PluginSetting[], values: unknown): Record<string, SettingValue> {
  const valid = validateSettings(fields, values);
  return Object.fromEntries(Object.entries(valid).filter(([key, value]) => {
    const field = fields.find((f) => f.key === key);
    return field?.default === undefined || JSON.stringify(field.default) !== JSON.stringify(value);
  }));
}

/** Schema defaults followed by saved values; per-project config overrides these at launch. */
export function effectiveSettings(fields: PluginSetting[], saved: Record<string, SettingValue> = {}): Record<string, SettingValue> {
  const defaults = Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default!]));
  // Old preferences may outlive a field removed from a plugin's schema.
  const known = Object.fromEntries(Object.entries(saved).filter(([key, value]) => {
    const field = fields.find((f) => f.key === key);
    return field && validSettingValue(field, value);
  }));
  return { ...defaults, ...known };
}

/** The text a field's `inUse` shows for one hand status line, or null when the line does not match. */
export function settingInUseText(field: PluginSetting, statusText: string): string | null {
  if (!field.inUse) return null;
  const match = new RegExp(field.inUse.pattern).exec(statusText);
  return match?.[1] ? field.inUse.text.replace('{1}', match[1]) : null;
}

/** The text of a host hand status log line ("  12.345 [hands] <provider>: <text>"), or null for any other line. */
export function handStatusText(line: string): string | null {
  return /^\s*(?:\d+\.\d+\s+)?\[hands\] [^:]+: (.+?)\s*$/.exec(line)?.[1] ?? null;
}
