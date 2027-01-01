import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError, readJson, sendJson } from '../../http.ts';
import type { EventBus } from '../../platform/events.ts';
import type { Job, JobRunner } from '../../jobs.ts';
import type { RunState } from '../../host-runner.ts';
import { controllerMappingsPayload } from '../../controller-mappings-state.ts';
import { correctionChoice, liveCorrectionRegistry, saveCorrectionChoice } from '../../hand-correction-state.ts';
import { HandCorrectionArtifacts } from '../../hand-correction-artifacts.ts';
import { discoverHandProviders, handProviderKey, sameHandProvider, type HandProviderKey } from '../../hand-providers.ts';
import { discoverHandMeshPlugins } from '../../hand-mesh-plugins.ts';
import { meshChoice, meshKey, saveMeshChoice } from '../../hand-mesh-state.ts';
import { HAND_APPEARANCE_DEFAULTS } from '@app/runtime/core';
import { handPresetsList, mutateHandPresets, readHandPresetsState, readHandPreset } from '../../hands-presets-state.ts';
import { saveHandsState, saveHandAdjustments, selectedHandProvider, validHandProviderKey, type HandsState } from '../../hands-state.ts';
import { installMeshSetup, meshSetupNeeded, meshSetupOwners, meshSetupPlan, MeshSetupUnavailable, receiveMeshSetupInput } from '../../hand-mesh-setup.ts';
import { handPackageSupport } from '../../hand-package-support.ts';
import { setupHelpLink, type SetupHelpLink } from '../../../ui/shared/models/setup-help.ts';
import { pluginEnabled, pluginPreferenceValues, type PluginCatalog } from '../../extension-catalog.ts';
import { effectiveSettings, type PluginSetting, type SettingValue } from '../../plugin-manager.ts';
import { isRunHandsId, type HandsRunOverrides } from '../../hands-run-overrides.ts';
import { copyIntoAppPreset, detachHandPreset, presetOwner, readSelectedHandPreset, writeHandPresetState } from '../../hands-presets-state.ts';
import type { HandSessions } from '../../hand-session.ts';
import type { LiveHands } from '../../hands-live.ts';
import type { HandMeshRegistry } from '../../hand-mesh-plugins.ts';
import type { HandMeshRun } from '../../hand-mesh-run.ts';

export interface HandsServicePorts {
  repo: string;
  workspace: string;
  handSessions: HandSessions;
  runner: { busy: boolean; state(): RunState };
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
  events: EventBus;
  jobs: Pick<JobRunner, 'active'>;
  nativeProviders: Parameters<typeof discoverHandProviders>[2];
  preparingNativeRun(): boolean;
  preparingPreview(): boolean;
  pluginConsumers(): number;
  changingPlugins(): boolean;
  savingHands(): boolean;
  setSavingHands(value: boolean): void;
  liveHands(): LiveHands | null;
  handRuntimeStates: Map<string, unknown>;
  correctionArtifacts: HandCorrectionArtifacts;
  correctionDelivery(id: string): { runId: string; [key: string]: unknown } | null;
  deliverCorrection(presetId: string, state: HandsState): Promise<void>;
  handsDelivery(presetId?: string): Record<string, unknown>;
  deliverRunHands(live: LiveHands): Promise<void>;
  runHandsForDiagnostics(): HandsRunOverrides | null;
  meshSetupInputs: Map<string, { owner: string; file: string }>;
  meshSetupAbort(): AbortController | null;
  setMeshSetupAbort(value: AbortController | null): void;
  designSetupHelp?: () => Promise<SetupHelpLink | undefined>;
  openSetupHelp(url: string): Promise<void>;
  startJob(...args: Parameters<JobRunner['start']>): Job;
}

export class HandsService {
  private readonly ports: HandsServicePorts;
  constructor(ports: HandsServicePorts) { this.ports = ports; }

  private get repo(): string { return this.ports.repo; }
  private get workspace(): string { return this.ports.workspace; }
  private get activeHandPresetId(): string { return this.ports.activeHandPresetId(); }
  private get sessionHandPresetId(): string { return this.ports.sessionHandPresetId(); }
  private set sessionHandPresetId(value: string) { this.ports.setSessionHandPresetId(value); }
  private get runner(): HandsServicePorts['runner'] { return this.ports.runner; }
  private get handSessions(): HandSessions { return this.ports.handSessions; }
  private get events(): EventBus { return this.ports.events; }
  private get jobs(): HandsServicePorts['jobs'] { return this.ports.jobs; }
  private get nativeProviders(): HandsServicePorts['nativeProviders'] { return this.ports.nativeProviders; }
  private get preparingNativeRun(): boolean { return this.ports.preparingNativeRun(); }
  private get preparingPreview(): boolean { return this.ports.preparingPreview(); }
  private get pluginConsumers(): number { return this.ports.pluginConsumers(); }
  private get changingPlugins(): boolean { return this.ports.changingPlugins(); }
  private get savingHands(): boolean { return this.ports.savingHands(); }
  private set savingHands(value: boolean) { this.ports.setSavingHands(value); }
  private get liveHands(): LiveHands | null { return this.ports.liveHands(); }
  private get handRuntimeStates(): Map<string, unknown> { return this.ports.handRuntimeStates; }
  private get correctionArtifacts(): HandCorrectionArtifacts { return this.ports.correctionArtifacts; }
  private get meshSetupInputs(): HandsServicePorts['meshSetupInputs'] { return this.ports.meshSetupInputs; }
  private get meshSetupAbort(): AbortController | null { return this.ports.meshSetupAbort(); }
  private set meshSetupAbort(value: AbortController | null) { this.ports.setMeshSetupAbort(value); }
  private get designSetupHelp(): HandsServicePorts['designSetupHelp'] { return this.ports.designSetupHelp; }
  private get openSetupHelp(): HandsServicePorts['openSetupHelp'] { return this.ports.openSetupHelp; }
  private startJob(...args: Parameters<JobRunner['start']>): Job { return this.ports.startJob(...args); }
  private correctionDelivery(id: string) { return this.ports.correctionDelivery(id); }
  private handsDelivery(id?: string) { return this.ports.handsDelivery(id); }
  private deliverCorrection(id: string, state: HandsState) { return this.ports.deliverCorrection(id, state); }
  private deliverRunHands(live: LiveHands) { return this.ports.deliverRunHands(live); }
  private runHandsForDiagnostics() { return this.ports.runHandsForDiagnostics(); }
  private get meshRun(): HandMeshRun | null { return this.ports.meshRun(); }
  private set meshRun(run: HandMeshRun | null) { this.ports.setMeshRun(run); }

  private currentRunHands(): HandsRunOverrides | null { return this.ports.currentRunHands(); }
  private requireRunHands(id: unknown): HandsRunOverrides { return this.ports.requireRunHands(id); }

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

  /** Resolves with whether the mesh child's cleanup was confirmed; a failed one also sets the mesh notice. */
  async stopMesh(): Promise<boolean> {
    const run = this.ports.meshRun(); this.ports.setMeshRun(null);
    const drained = await (run ? this.ports.meshRetirement.retire(run) : this.ports.meshRetirement.drain());
    if (!drained) this.ports.meshStatus('Skeleton fallback: mesh child cleanup failed; retry cleanup before using mesh');
    return !!drained;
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


  async pageRoute(method: string, routePath: string, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const api = routePath.split('/');
    const key = `${method} ${api.join('/')}`;
    if (api[0] === 'controllers' && api[1] === 'mappings') {
      if (method === 'GET' && api.length === 2) { sendJson(res, 200, await controllerMappingsPayload(this.repo, this.workspace)); return true; }
      return false;
    }
    if (api[0] === 'hands' && api[1] === 'presets') {
      if (method === 'GET' && api.length === 2) { sendJson(res, 200, handPresetsList(await readHandPresetsState(this.repo, this.workspace))); return true; }
      const action = api.length === 2 && method === 'POST' ? 'add' : api.length === 3 && api[2] === 'selected' && method === 'PUT' ? 'select'
        : api.length === 3 && api[2] === 'order' && method === 'PUT' ? 'reorder'
        : api.length === 3 && api[2] === 'import' && method === 'POST' ? 'import' : api.length === 4 && api[3] === 'values' && method === 'PUT' ? 'overwrite' : api.length === 3 && method === 'PATCH' ? 'rename' : api.length === 3 && method === 'DELETE' ? 'delete' : null;
      if (!action) return false;
      if (this.currentRunHands()) throw new HttpError(409, 'Stop the app before editing workspace presets');
      if (this.savingHands || this.handSessions.preparing || this.preparingNativeRun || this.preparingPreview) throw new HttpError(409, 'Wait for Hands preparation before saving presets');
      this.savingHands = true;
      try {
        const previous = await readHandPresetsState(this.repo, this.workspace);
        const saved = await mutateHandPresets(this.repo, this.workspace, action, action === 'rename' || action === 'delete' || action === 'overwrite' ? api[2] : undefined, await readJson<Record<string, unknown>>(req));
        if (previous.selected !== saved.selected && this.handSessions.live) {
          const selected = await readHandPreset(this.repo, this.workspace, saved.selected);
          this.sessionHandPresetId = selected.id;
          await this.deliverCorrection(selected.id, selected.state);
          this.applyMeshChoice(selected.state, await discoverHandMeshPlugins(this.repo, this.workspace), this.handSessions.meshRun);
        }
        this.events.emit('hands-changed', {}); this.events.emit('projects-changed', {});
        sendJson(res, 200, { ...handPresetsList(saved), ...(saved.created ? { created: saved.created } : {}), ...(saved.kept ? { kept: saved.kept } : {}) });
      } finally { this.savingHands = false; }
      return true;
    }
    if (method === 'GET' && api[0] === 'hands' && api[1] === 'correction' && api[2] === 'module' && api.length === 5) {
      const runs = [this.liveHands?.envelope.runId, this.handSessions.live?.envelope.runId].filter((v): v is string => !!v);
      const bytes = this.correctionArtifacts.read(api[3], api[4].replace(/\.js$/, ''), runs);
      if (!bytes) throw new HttpError(404, 'Correction artifact retired or unavailable');
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end(bytes); return true;
    }
    switch (key) {
      case 'GET hands/correction': {
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined), registry = await liveCorrectionRegistry(this.repo, this.workspace);
        const delivery = this.correctionDelivery(preset.id);
        sendJson(res, 200, { presetId: preset.id, revision: preset.state.revision, registryRevision: registry.revision,
          plugins: registry.plugins.map(({ closure: _closure, ...p }) => ({ ...p, declaration: { ...p.declaration, module: undefined } })),
          choice: correctionChoice(preset.state.raw.correction), delivery, running: !!delivery, problem: null }); return true;
      }
      case 'PUT hands/correction':
      case 'POST hands/correction/retry': {
        if (this.savingHands || this.handSessions.preparing || this.preparingNativeRun || this.preparingPreview || this.changingPlugins || this.jobs.active().length) throw new HttpError(409, 'Wait for Hands preparation before saving');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; selected?: unknown; layer?: unknown; order?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown; runId?: unknown }>(req);
          let preset = await this.handsPreset(body.presetId); if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          if (method === 'PUT') preset = await this.customHandsEdit(req, preset, body);
          const registry = await liveCorrectionRegistry(this.repo, this.workspace);
          let saved = preset.state;
          if (method === 'PUT') {
            const initial = saved.exists ? saved.provider : selectedHandProvider(saved, await discoverHandProviders(this.repo, this.workspace, this.nativeProviders), 'native').key;
            saved = await saveCorrectionChoice(this.repo, this.workspace, registry, body, initial, this.presetWriter(preset.id));
          }
          else if (body.revision !== saved.revision || body.runId !== this.correctionDelivery(preset.id)?.runId) throw new HttpError(409, 'Correction run or saved settings changed');
          await this.deliverCorrection(preset.id, saved);
          this.events.emit('hands-changed', { revision: saved.revision });
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, choice: correctionChoice(saved.raw.correction), delivery: this.correctionDelivery(preset.id) });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'GET hands/runtime': {
        const run = this.currentRunHands();
        sendJson(res, 200, { presetId: run?.id ?? null }); return true;
      }
      case 'POST hands/drawing': {
        const body = await readJson<{ presetId?: unknown; drawing?: unknown }>(req);
        const run = this.requireRunHands(body.presetId), saved = run.setDrawing(body.drawing);
        const drawing = structuredClone(run.drawing);
        run.live.update(saved.profile, saved.revision, undefined, drawing);
        this.meshRun?.bindRevision(saved.revision);
        await this.deliverRunHands(run.live);
        sendJson(res, 200, { presetId: run.id, revision: saved.revision, drawing, ...this.handsDelivery(run.id) }); return true;
      }
      case 'GET hands/postprocessing': {
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined);
        const [registry, state] = await Promise.all([discoverHandMeshPlugins(this.repo, this.workspace), Promise.resolve(preset.state)]);
        let choice; let problem: string | null = null;
        try { choice = meshChoice(state.raw.postprocessing); } catch (e) { problem = (e as Error).message; }
        const run = this.meshRunForPreset(preset.id), delivery = run?.state() ?? null;
        const active = delivery?.owner && delivery.id ? { owner: delivery.owner, id: delivery.id,
          label: registry.plugins.find(p => p.owner === delivery.owner && p.id === delivery.id)?.label ?? delivery.id } : null;
        let packageSupport;
        try {
          // A run: editor is volatile; packageability always belongs to its persisted launch preset.
          const savedId = isRunHandsId(preset.id) ? this.requireRunHands(preset.id).context.presetId : preset.id;
          const savedPreset = await readHandPreset(this.repo, this.workspace, savedId);
          packageSupport = handPackageSupport(savedPreset.state.raw.postprocessing, registry.plugins);
        } catch { packageSupport = { reason: 'Hand preset package support could not be checked. Reload the preset before building.', meshEnabled: false }; }
        const setups = await meshSetupOwners(this.repo, this.workspace);
        // A selected plugin with a setup reports which declared runtime its saved settings still need (for example GPU).
        const needed = new Map(await Promise.all(registry.plugins.filter(p => setups.has(p.owner) && p.available).map(async p => [p.owner, await meshSetupNeeded(this.repo, this.workspace, p.owner)] as const)));
        // Apps reads the saved launch preset, but its badge needs the running app's volatile choice and delivery together.
        const managed = this.runHandsForDiagnostics(), app = this.runner.state(), runEpoch = app.capture?.epoch;
        const liveMesh = managed && preset.id === app.handPresetId && preset.id === managed.context.presetId &&
          managed.context.projectId === app.projectId && managed.live.envelope.runId === runEpoch
          ? { runEpoch, choice: managed.read().postprocessing, running: !!this.meshRun, delivery: this.meshRun?.state() ?? null } : null;
        sendJson(res, 200, { plugins: registry.plugins.map(({ program, launch, ...p }) => ({ ...p, setup: setups.has(p.owner), setupNeeded: needed.get(p.owner) ?? null, declaration: { ...p.declaration, program: undefined, args: undefined } })),
          presetId: preset.id, revision: state.revision, registryRevision: registry.revision, choice, problem, packageSupport, status: run?.status ?? 'Saved for next launch',
          running: !!run, active, delivery, liveMesh });
        return true;
      }
      case 'POST hands/postprocessing/setup-plan': {
        const body = await readJson<{ owner?: unknown }>(req);
        if (typeof body.owner !== 'string') throw new HttpError(400, 'Choose a post-processing plugin');
        try { sendJson(res, 200, await meshSetupPlan(this.repo, this.workspace, body.owner)); }
        catch (e) { if (e instanceof MeshSetupUnavailable) throw new HttpError(404, e.message); throw e; }
        return true;
      }
      case 'POST hands/postprocessing/setup-help': {
        const body = await readJson<{ owner?: unknown }>(req);
        if (!body || Array.isArray(body) || Object.keys(body).some(key => key !== 'owner')
          || typeof body.owner !== 'string' || !body.owner || body.owner.length > 256) throw new HttpError(400, 'Choose a post-processing plugin');
        const declared = body.owner === 'design:prerequisite-setup' && this.designSetupHelp ? await this.designSetupHelp()
          : (await meshSetupPlan(this.repo, this.workspace, body.owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; })).input?.helpLink;
        const link = setupHelpLink(declared);
        if (!link) throw new HttpError(404, 'This setup has no help link');
        await this.openSetupHelp(link.url);
        sendJson(res, 200, { opened: true }); return true;
      }
      case 'POST hands/postprocessing/setup-input': {
        const owner = String(req.headers['x-ds-setup-owner'] ?? ''), name = String(req.headers['x-ds-setup-name'] ?? '');
        const plan = await meshSetupPlan(this.repo, this.workspace, owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; });
        const extension = path.extname(name).toLowerCase();
        if (!plan.input || !plan.input.accept.split(',').includes(extension)) throw new HttpError(400, plan.input ? `Choose a ${plan.input.accept} file` : 'This install needs no file');
        for (const [id, entry] of this.meshSetupInputs) if (entry.owner === owner) { this.meshSetupInputs.delete(id); await fs.rm(entry.file, { force: true }); }
        const received = await receiveMeshSetupInput(req, extension).catch(e => { throw new HttpError(400, (e as Error).message); });
        this.meshSetupInputs.set(received.id, { owner, file: received.file });
        sendJson(res, 200, { input: received.id }); return true;
      }
      case 'POST hands/postprocessing/setup': {
        const body = await readJson<{ owner?: unknown; consent?: unknown; input?: unknown }>(req);
        if (typeof body.owner !== 'string' || typeof body.consent !== 'string') throw new HttpError(400, 'Setup needs a plugin and its consent code');
        if (this.jobs.active().some(job => job.kind === 'mesh-setup')) throw new HttpError(409, 'A post-processing install is already running');
        const owner = body.owner, consent = body.consent;
        const plan = await meshSetupPlan(this.repo, this.workspace, owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; });
        if (plan.consent !== consent) throw new HttpError(409, 'The setup plan changed; review it again');
        const input = typeof body.input === 'string' ? this.meshSetupInputs.get(body.input) : undefined;
        if (plan.input && (!input || input.owner !== owner)) throw new HttpError(400, `Choose ${plan.input.label} first`);
        if (input) this.meshSetupInputs.delete(body.input as string);
        const kind = plan.kind;
        const abort = new AbortController(); this.meshSetupAbort = abort;
        const job = this.startJob('mesh-setup', null, `Install prerequisites for ${plan.pluginName}`, async ctx => {
          try { await installMeshSetup(this.repo, this.workspace, owner, consent, ctx, abort.signal, kind, plan.refresh, input?.file ?? null, plan.python, plan.steps); }
          catch (error) {
            if (abort.signal.aborted) { ctx.line('Install cancelled. Downloaded files are kept, so Install continues where it stopped.'); throw new Error('Install cancelled'); }
            throw error;
          } finally {
            if (this.meshSetupAbort === abort) this.meshSetupAbort = null;
            if (input) await fs.rm(input.file, { force: true }); // The private copy of the chosen file never outlives its install.
          }
          this.events.emit('hands-changed', {});
        });
        sendJson(res, 200, job); return true;
      }
      case 'POST hands/postprocessing/setup/cancel': {
        if (!this.meshSetupAbort) throw new HttpError(409, 'No post-processing install is running');
        this.meshSetupAbort.abort(); sendJson(res, 200, { cancelled: true }); return true;
      }
      case 'POST hands/postprocessing/retry': {
        const body = await readJson<{ presetId?: unknown; runId?: unknown; revision?: unknown }>(req);
        const preset = await this.handsPreset(body.presetId), state = preset.state, run = this.meshRunForPreset(preset.id);
        if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
        if (!run || !run.descriptor || body.runId !== run.state().runId || body.revision !== state.revision) throw new HttpError(409, 'Mesh run or saved configuration changed');
        const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
        if (run !== this.meshRunForPreset(preset.id) || !run.descriptor || (await this.handsPreset(preset.id)).state.revision !== body.revision) throw new HttpError(409, 'Mesh run or saved configuration changed');
        const available = this.applyMeshChoice(state, registry, run);
        if (available && run === this.meshRunForPreset(preset.id) && run.state().phase === 'Failed'
          && (run.state().owner || run.state().reason === 'mesh view disconnected')) run.retry();
        sendJson(res, 200, { delivery: run.state() }); return true;
      }
      case 'PUT hands/postprocessing': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.changingPlugins || this.pluginConsumers || this.jobs.active().length) throw new HttpError(409, 'Wait for Hands preparation before saving');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; selected?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
          const state = preset.state;
          const initial = state.exists ? state.provider : selectedHandProvider(state, await discoverHandProviders(this.repo, this.workspace, this.nativeProviders), 'native').key;
          const saved = await saveMeshChoice(this.repo, this.workspace, registry, body, initial, this.presetWriter(preset.id));
          this.events.emit('hands-changed', { revision: saved.revision });
          if (this.handSessions.busy && this.sessionHandPresetId === preset.id) this.applyMeshChoice(saved, registry, this.handSessions.meshRun);
          if (this.runner.busy && (this.activeHandPresetId === preset.id || isRunHandsId(preset.id))) this.applyMeshChoice(saved, registry, this.meshRun);
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, choice: meshChoice(saved.raw.postprocessing), delivery: this.meshRunForPreset(preset.id)?.state() ?? null });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'GET hands': {
        const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined), state = preset.state;
        const selected = selectedHandProvider(state, registry, 'native');
        const runningHands = isRunHandsId(preset.id) ? this.requireRunHands(preset.id) : null;
        const run = this.runner.state();
        const handState = runningHands && run.projectId === runningHands.context.projectId && run.handPresetId === runningHands.context.presetId
          ? run.status?.handState ?? null : null;
        sendJson(res, 200, { ...registry, providers: registry.providers.map(p => ({ ...p, runtimeState: this.handRuntimeStates.get(handProviderKey(p)) ?? null })), registryRevision: registry.revision, selected: selected.key, initial: selected.initial, revision: state.revision,
          presetId: preset.id, presetProblem: 'problem' in preset ? preset.problem ?? null : null, choiceRequired: !selected.key, applies: runningHands ? 'runtime' : 'next-launch',
          runtime: !!runningHands, runningApp: runningHands?.context ?? null, handState,
          drawing: runningHands?.drawing ?? null,
          profile: state.profile, appearanceDefaults: HAND_APPEARANCE_DEFAULTS, ...this.handsDelivery(preset.id) });
        return true;
      }
      case 'POST hands/apply': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.pluginConsumers || this.changingPlugins || this.jobs.active().length)
          throw new HttpError(409, 'Wait for launch, package or provider preparation before applying Hands');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; profile?: unknown; revision?: string; registryRevision?: string }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const state = preset.state;
          let initial = null;
          if (!state.exists) {
            const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
            if (body.registryRevision !== registry.revision) throw new HttpError(409, 'Hand providers changed; reload before applying');
            initial = selectedHandProvider(state, registry, 'native').key;
          }
          if (!body.profile) throw new HttpError(400, 'Hands adjustment profile required');
          const saved = await saveHandAdjustments(this.repo, this.workspace, body.profile, body.revision, initial, this.presetWriter(preset.id));
          if (this.sessionHandPresetId === preset.id) this.handSessions.live?.update(saved.profile, saved.revision);
          const live = isRunHandsId(preset.id) ? this.requireRunHands(preset.id).live : this.activeHandPresetId === preset.id ? this.liveHands : null;
          if (live && this.runner.busy) {
            live.update(saved.profile, saved.revision);
            if (isRunHandsId(preset.id)) this.meshRun?.bindRevision(saved.revision);
          }
          this.events.emit('hands-changed', { revision: saved.revision });
          if (live && this.runner.busy) await this.deliverRunHands(live);
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, profile: saved.profile, ...this.handsDelivery(preset.id) });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'PUT hands': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.pluginConsumers || this.changingPlugins || this.jobs.active().length)
          throw new HttpError(409, 'Wait for launch, package or provider preparation before saving Hands');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; provider?: unknown; revision?: string; registryRevision?: string }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
          if (body.registryRevision !== registry.revision) throw new HttpError(409, 'Hand providers changed; reload before saving');
          if (body.provider !== null && (!validHandProviderKey(body.provider) || !registry.providers.some(p => p.available && sameHandProvider(p, body.provider as HandProviderKey))))
            throw new HttpError(400, 'Choose an installed enabled hand provider');
          const saved = await saveHandsState(this.repo, this.workspace, body.provider, body.revision, this.presetWriter(preset.id));
          this.events.emit('hands-changed', { revision: saved.revision });
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, selected: saved.provider });
        } finally { this.savingHands = false; }
        return true;
      }
      return false;
    }
    return false;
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
