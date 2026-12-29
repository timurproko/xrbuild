import { HttpError } from '../../http.ts';
import { pluginEnabled, pluginPreferenceValues, type PluginCatalog } from '../../extension-catalog.ts';
import { effectiveSettings, type PluginSetting, type SettingValue } from '../../plugin-manager.ts';
import { isRunHandsId, type HandsRunOverrides } from '../../hands-run-overrides.ts';
import { copyIntoAppPreset, detachHandPreset, presetOwner, readHandPreset, readSelectedHandPreset, writeHandPresetState } from '../../hands-presets-state.ts';
import type { HandSessions } from '../../hand-session.ts';
import type { HandMeshRegistry } from '../../hand-mesh-plugins.ts';
import type { HandMeshRun } from '../../hand-mesh-run.ts';
import { meshChoice, meshKey } from '../../hand-mesh-state.ts';
import type { HandsState } from '../../hands-state.ts';

export interface HandsServicePorts {
  repo: string;
  workspace: string;
  handSessions: HandSessions;
  runner: { busy: boolean };
  activeHandPresetId(): string;
  sessionHandPresetId(): string;
  setSessionHandPresetId(value: string): void;
  currentRunHands(): HandsRunOverrides | null;
  requireRunHands(id: unknown): HandsRunOverrides;
  settingsInUse: Map<string, string>;
  meshRun(): HandMeshRun | null;
  setMeshRun(run: HandMeshRun | null): void;
  meshStatus(value: string): void;
  meshRetirement: { retire(run: HandMeshRun): Promise<boolean>; drain(): Promise<boolean> };
}

export class HandsService {
  private readonly ports: HandsServicePorts;
  constructor(ports: HandsServicePorts) { this.ports = ports; }

  activeMeshRun(): HandMeshRun | null { return this.ports.handSessions?.meshRun ?? this.ports.meshRun(); }

  applyMeshChoice(state: Pick<HandsState, 'raw' | 'revision'>, registry: HandMeshRegistry, run = this.activeMeshRun()): boolean {
    if (!run) return false;
    try {
      const choice = meshChoice(state.raw.postprocessing);
      const selected = choice.enabled === false ? null : choice.selected;
      const plugin = selected ? registry.plugins.find(p => meshKey(p) === meshKey(selected)) : null;
      const saved = selected ? choice.settings[meshKey(selected)] : null;
      if (selected && (!plugin?.available || !saved || saved.version !== plugin.declaration.settingsVersion)) {
        run.unavailable(state.revision); return false;
      }
      run.configure(plugin ?? null, saved?.values ?? {}, state.revision); return true;
    } catch { run.unavailable(state.revision); return false; }
  }

  async stopMesh(): Promise<void> {
    const run = this.ports.meshRun(); this.ports.setMeshRun(null);
    const drained = await (run ? this.ports.meshRetirement.retire(run) : this.ports.meshRetirement.drain());
    if (!drained) this.ports.meshStatus('Skeleton fallback: mesh child cleanup failed; retry cleanup before using mesh');
  }

  async handsPreset(id?: unknown) {
    if (isRunHandsId(id)) return this.ports.requireRunHands(id).read();
    return id === undefined ? readSelectedHandPreset(this.ports.repo, this.ports.workspace) : readHandPreset(this.ports.repo, this.ports.workspace, id);
  }

  async customHandsEdit<P extends { id: string }>(req: import('node:http').IncomingMessage, preset: P, body: { revision?: unknown }): Promise<P> {
    if (req.headers['x-ds-preset-edit'] !== 'custom' || isRunHandsId(preset.id) || this.ports.currentRunHands()) return preset;
    const app = req.headers['x-ds-preset-app'];
    if (typeof app === 'string' && app) {
      const owner = decodeURIComponent(app);
      if (await presetOwner(this.ports.repo, this.ports.workspace, preset.id) === owner) return preset;
      const id = await copyIntoAppPreset(this.ports.repo, this.ports.workspace, preset.id, owner, body.revision);
      const own = await this.handsPreset(id) as unknown as P & { state: { revision: string } };
      body.revision = own.state.revision;
      return own;
    }
    if (preset.id === 'default') return preset;
    const base = await detachHandPreset(this.ports.repo, this.ports.workspace, preset.id, body.revision);
    if (this.ports.sessionHandPresetId() === preset.id) this.ports.setSessionHandPresetId('default');
    body.revision = base.revision;
    return await this.handsPreset('default') as unknown as P;
  }

  presetWriter(id: string): typeof import('../../hands-state.ts').writeHandsState {
    return async (core, workspace, revision, update) => {
      if (isRunHandsId(id)) return this.ports.requireRunHands(id).write(revision, update);
      if (this.ports.currentRunHands()) throw new HttpError(409, 'Hands is controlling the running app; reload before editing');
      return writeHandPresetState(core, workspace, id, revision, update);
    };
  }

  meshRunForPreset(id: string): HandMeshRun | null {
    if (isRunHandsId(id)) { this.ports.requireRunHands(id); return this.ports.meshRun(); }
    return this.ports.handSessions.busy && this.ports.sessionHandPresetId() === id ? this.ports.handSessions.meshRun : this.ports.runner.busy && this.ports.activeHandPresetId() === id ? this.ports.meshRun() : null;
  }

  handsInUse(catalog: PluginCatalog): Array<{ text: string; running: boolean }> {
    const prefs = catalog.prefs;
    return catalog.selected.filter(plugin => pluginEnabled(plugin, prefs)).flatMap(plugin => {
      const fields = plugin.meta?.settings ?? [], values = effectiveSettings(fields, pluginPreferenceValues(plugin, prefs));
      return fields.filter(field => field.inUse && values[field.key] !== undefined && values[field.key] !== '').map(field => {
        const reported = this.ports.settingsInUse.get(`${plugin.key}\u0000${field.key}`);
        return reported ? { text: reported, running: true } : { text: field.inUse!.text.replace('{1}', selectedInUseValue(field, values[field.key])), running: false };
      });
    });
  }
}

function selectedInUseValue(field: PluginSetting, value: SettingValue): string {
  const text = String(value), label = field.options?.find(option => option.value === value)?.label.replace(/\s*\([^()]*\)$/, '');
  return label !== undefined && label.toLowerCase() === text.toLowerCase() ? label : text;
}
