import {
  CURSOR_SCALE, appSettingValueErrors, isCursorScale, isCursorStyle, isQualityPreset, renderingChoiceErrors,
  selectRendering, isUpscalerType, isEyeWidthReport, isFoveationReport, UPSCALE_APPLIED, resolveCursorStyle,
  type RenderingChoice, type AppSettingValues,
} from '@app/runtime';
import { OutputChoiceLog } from './output-choice-log.ts';
import path from 'node:path';
import { patchRenderIntent, renderForRuntime, renderIntent, withRenderIntent, type RenderBaseline, type RenderEdit, type RenderIntent } from '../../../ui/shared/models/render-settings.ts';
import { CONTROLLER_MODES, buildTargetOf, ManifestConflictError, pointerErrors, projectManifest, readProject, saveManifest, type ControllerModelsMode, type Manifest, type Project } from '../../projects.ts';
import { readProjectRunSettings, saveProjectRunSettings, withRunSettings, type ProjectRunSettings } from '../../project-run-settings.ts';
import { withEmbeddedProjectLock } from '../../embedded-project-state.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { resolveAppControllerMapping, type ResolvedControllerMapping } from '../../controller-mappings-state.ts';
import { stampedControllerMapping, type StampedControllerMapping } from '../../controller-mapping-document.ts';
import { isEnvironmentColor, isMrLook, type PointerLook } from '@app/runtime/core';
import { HttpError } from '../../http.ts';
import type { HeadsetEnvironmentRequest, RuntimeSettings } from './contracts.ts';
import { RuntimeSettingsStore } from './runtime.ts';

/** How long an unconfirmed Environment request stays live after admission; the panel warns earlier and the runtime drops it sooner. */
export const ENVIRONMENT_LIFETIME_MS = 8_000;

export interface SettingsServicePorts {
  core: string;
  workspace: string;
  projects: string;
  runningManifest(project: Project): Manifest;
  run(): { busy: boolean; projectId: string | null; startedMs: number | null; phase?: string; frameDocument?: string; nativeOutput?: boolean; environmentOutput?: string };
  previewScope(): { token: string; session: string; route: string } | null;
  nativeRunId(): string | null;
  isHeadsetRun(projectId: string): boolean;
  emitRenderingBaseline(projectId: string, startedMs: number | null, baseline: RenderBaseline): void;
  assertRunSettingsWritable(project: Project): void;
  withSettingsWrite<T>(projectId: string, work: () => Promise<T>): Promise<T>;
  saveProjectRunSettings(project: Project, overrides: unknown, revision: unknown): Promise<ProjectRunSettings>;
  projectSettingsSaved(projectId: string): void;
  assertProjectIdle(project: Project): void;
  activeJobs(): Array<{ kind: string; projectId: string | null; title: string; state: string }>;
  settingsWriteActive(projectId: string): boolean;
  runnerProjectId(): string | null;
  prepareProject(project: Project): Promise<Project>;
  writableRoot(project: Project): string;
  projectSettingsChanged(projectId: string): void;
  log(line: string): void;
}

export interface AppCursor { cursor?: string; cursorScale?: number }

export function renderEdit(body: unknown): RenderEdit {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'rendering must be an object');
  const { preset, ...fields } = body as RenderEdit;
  if (Object.hasOwn(body, 'preset') && (preset !== null && !isQualityPreset(preset) || Object.keys(fields).length)) throw new HttpError(400, 'Choose one rendering preset or reset rendering');
  const errors = renderingChoiceErrors(fields, true);
  if (errors.length) throw new HttpError(400, errors[0].message, errors);
  return body as RenderEdit;
}

export class SettingsService {
  private readonly ports: SettingsServicePorts;
  readonly outputLog: OutputChoiceLog;
  private readonly runtime: RuntimeSettingsStore;

  constructor(ports: SettingsServicePorts) {
    this.outputLog = new OutputChoiceLog(line => ports.log(line));
    this.ports = ports;
    this.runtime = new RuntimeSettingsStore({ run: () => ports.run(), running: () => ports.run().busy });
  }

  runtimeSettings(projectId: string): RuntimeSettings | null { return this.runtime.read(projectId); }
  setRuntimeSettings(projectId: string, values: RuntimeSettings): RuntimeSettings { return this.runtime.write(projectId, values); }
  /** Names the Output the headset draws now and its immersive session; null while no frame is ready. An Environment pick is valid only for the one it was made in. */
  environmentOutput(_projectId: string): string | null { return this.ports.run().environmentOutput ?? null; }
  /** One deadline from the pick (`sent`), in the Output and session it was made in: the panel admits, the page serves and the headset draws and confirms it only until then. */
  environmentLive(projectId: string, request: { output?: string; sent?: number }): boolean {
    return request.output === this.environmentOutput(projectId) && this.environmentRemaining(request) > 0;
  }
  environmentRemaining(request: { sent?: number }): number { return (request.sent ?? 0) + ENVIRONMENT_LIFETIME_MS - Date.now(); }
  clear(): void { this.runtime.clear(); this.outputLog.clear(); }

  async saveRunSettings(project: Project, overrides: unknown, revision: unknown): Promise<ProjectRunSettings> {
    this.ports.assertRunSettingsWritable(project);
    return this.ports.withSettingsWrite(project.id, async () => {
      const settings = await this.ports.saveProjectRunSettings(project, overrides, revision);
      this.ports.projectSettingsSaved(project.id);
      return settings;
    });
  }

  withAppSettingsWrite<T>(project: Project, write: () => Promise<T>): Promise<T> {
    this.ports.assertProjectIdle(project);
    return this.ports.withSettingsWrite(project.id, write);
  }

  async saveAppCursor(project: Project, body: { cursor?: unknown; cursorScale?: unknown }): Promise<AppCursor> {
    if (!isCursorStyle(body.cursor)) throw new HttpError(400, 'cursor must be one of the cursor styles');
    if (body.cursorScale !== undefined && !isCursorScale(body.cursorScale)) throw new HttpError(400, `cursorScale must be ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`);
    if (!project.manifest) throw new HttpError(409, 'Project manifest unavailable');
    const jobs = this.ports.activeJobs();
    if (jobs.some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
    const job = jobs.find(item => item.projectId === project.id && item.kind !== 'voice-model-download');
    if (job) throw new HttpError(409, `${job.title} is ${job.state} for this project`);
    if (this.ports.settingsWriteActive(project.id)) throw new HttpError(409, 'Settings are being saved; retry');
    const cursor = body.cursor, cursorScale = body.cursorScale as number | undefined;
    return this.ports.withSettingsWrite(project.id, async () => {
      if (project.readOnly && project.origin === 'bundled') {
        const current = await readProjectRunSettings(this.ports.core, this.ports.workspace, project);
        const overrides: Record<string, unknown> = { ...current.overrides, cursor };
        if (cursorScale === undefined) delete overrides.cursorScale; else overrides.cursorScale = cursorScale;
        await saveProjectRunSettings(this.ports.core, this.ports.workspace, project, overrides, current.revision);
      } else {
        const write = async () => {
          const fresh = await readProject(project.dir, project.id, project.section);
          if (!fresh?.manifest) throw new HttpError(409, 'Project manifest unavailable');
          const manifest: Manifest = { ...fresh.manifest, cursor };
          if (cursorScale === undefined) delete manifest.cursorScale; else manifest.cursorScale = cursorScale;
          const result = await saveManifest(project.dir, manifest, fresh.manifestMtimeMs).catch(error => {
            if (error instanceof ManifestConflictError) throw new HttpError(409, error.message, { stale: 'manifest' });
            throw error;
          });
          if (result.errors.length) throw new HttpError(400, 'invalid settings', result.errors);
        };
        // A running bundled app's own run holds its operation lock; this panel is that holder, so its save is atomic inside the run.
        if (this.ports.runnerProjectId() === project.id) await write();
        else await withEmbeddedProjectLock(this.ports.core, this.ports.projects, project, write);
      }
      this.ports.projectSettingsChanged(project.id);
      return { cursor, cursorScale };
    });
  }

  async saveAppRendering(project: Project, body: unknown): Promise<RenderIntent> {
    const patch = renderEdit(body);
    if (!project.manifest) throw new HttpError(409, 'Project manifest unavailable');
    if (project.readOnly) this.ports.assertProjectIdle(project);
    const jobs = this.ports.activeJobs();
    if (jobs.some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
    const job = jobs.find(item => item.projectId === project.id && item.kind !== 'voice-model-download');
    if (job) throw new HttpError(409, `${job.title} is ${job.state} for this project`);
    if (this.ports.settingsWriteActive(project.id)) throw new HttpError(409, 'Settings are being saved; retry');
    return this.ports.withSettingsWrite(project.id, async () => {
      const write = async () => {
        const editable = project.readOnly ? await this.ports.prepareProject(project) : project;
        assertEditableProject(this.ports.core, this.ports.projects, editable);
        const fresh = await readProject(editable.dir, editable.id, editable.section);
        if (!fresh?.manifest) throw new HttpError(409, 'Project manifest unavailable');
        assertWritablePath(this.ports.core, this.ports.writableRoot(editable), path.join(editable.dir, projectManifest(fresh)));
        const rendering = patchRenderIntent(fresh.manifest, renderIntent(fresh.manifest), patch);
        const manifest = withRenderIntent(fresh.manifest, rendering);
        const result = await saveManifest(editable.dir, manifest, fresh.manifestMtimeMs).catch(error => {
          if (error instanceof ManifestConflictError) throw new HttpError(409, error.message, { stale: 'manifest' });
          throw error;
        });
        if (result.errors.length) throw new HttpError(400, 'invalid settings', result.errors);
        return rendering;
      };
      const saved = this.ports.runnerProjectId() === project.id ? await write() : await withEmbeddedProjectLock(this.ports.core, this.ports.projects, project, write);
      this.ports.projectSettingsChanged(project.id);
      return saved;
    });
  }

  appCursor(project: Project): AppCursor {
    const cursor = this.runtimeSettings(project.id)?.cursor ?? this.ports.runningManifest(project);
    return { cursor: resolveCursorStyle(cursor.cursor), cursorScale: isCursorScale(cursor.cursorScale) ? cursor.cursorScale : CURSOR_SCALE.default };
  }

  appRendering(project: Project): RenderingChoice {
    return renderForRuntime(this.ports.runningManifest(project), this.runtimeSettings(project.id)?.rendering);
  }

  componentSettingsScope(query: URLSearchParams): boolean {
    const run = this.ports.run();
    if (!run.busy || query.get('project') !== this.ports.runnerProjectId()) return false;
    const preview = this.ports.previewScope();
    if (preview) return query.get('token') === preview.token && query.get('session') === preview.session && query.get('route') === preview.route;
    const nativeRunId = this.ports.nativeRunId();
    return nativeRunId !== null && query.get('run') === nativeRunId;
  }

  async appControllerMapping(manifest: Manifest): Promise<ResolvedControllerMapping | null> {
    return buildTargetOf(manifest) === 'webxr' ? resolveAppControllerMapping(this.ports.core, this.ports.workspace, manifest) : null;
  }

  private refuseMode(headset: Record<string, unknown>, reason: string): HttpError {
    const mode = (headset.mode as { mode?: unknown } | undefined)?.mode;
    if (mode === 'mr' || mode === 'vr') this.outputLog.refused(mode, reason);
    return new HttpError(409, reason);
  }

  async setRunSettings(project: Project, runId: unknown, body: { componentSettings?: unknown; rendering?: unknown; cursor?: unknown; appSettings?: unknown; headset?: unknown }): Promise<RuntimeSettings> {
    const state = this.ports.run();
    if (!state.busy || state.projectId !== project.id || state.startedMs === null || runId !== state.startedMs)
      throw new HttpError(409, 'That run has ended; the change was not applied');
    const current = this.runtimeSettings(project.id) ?? {}, next: RuntimeSettings = {};
    if (body.rendering !== undefined) {
      const manifest = this.ports.runningManifest(project);
      next.rendering = patchRenderIntent(manifest, current.rendering ?? renderIntent(manifest), renderEdit(body.rendering), current.renderingBaseline);
    }
    if (body.cursor !== undefined) {
      const cursor = body.cursor as { cursor?: unknown; cursorScale?: unknown } | null;
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) throw new HttpError(400, 'cursor must be an object');
      if (cursor.cursor !== undefined && !isCursorStyle(cursor.cursor)) throw new HttpError(400, 'cursor must be one of the cursor styles');
      if (cursor.cursorScale !== undefined && !isCursorScale(cursor.cursorScale)) throw new HttpError(400, `cursorScale must be ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`);
      const saved = this.ports.runningManifest(project), base = current.cursor ?? { cursor: saved.cursor, cursorScale: saved.cursorScale };
      next.cursor = { ...base, ...(cursor.cursor !== undefined ? { cursor: cursor.cursor as string } : {}), ...(cursor.cursorScale !== undefined ? { cursorScale: cursor.cursorScale as number } : {}) };
    }
    if (body.headset !== undefined) {
      const headset = body.headset as Record<string, unknown> | null;
      if (!headset || typeof headset !== 'object' || Array.isArray(headset)) throw new HttpError(400, 'headset must be an object');
      if (!this.ports.isHeadsetRun(project.id)) throw new HttpError(409, 'This run is not a headset run');
      for (const key of Object.keys(headset)) if (!['hands', 'controllers', 'controllerModels', 'controllerRay', 'handRay', 'pointer', 'mode', 'modeProbe', 'environment'].includes(key)) throw new HttpError(400, `headset.${key} does not change while the app runs`);
      if (headset.controllerModels !== undefined && !CONTROLLER_MODES.includes(headset.controllerModels as ControllerModelsMode)) throw new HttpError(400, `controllerModels must be one of ${CONTROLLER_MODES.join(', ')}`);
      if (headset.handRay !== undefined && typeof headset.handRay !== 'boolean') throw new HttpError(400, 'handRay must be true or false');
      for (const key of ['hands', 'controllers', 'controllerRay'] as const) if (headset[key] !== undefined && typeof headset[key] !== 'boolean') throw new HttpError(400, `${key} must be true or false`);
      if (headset.pointer !== undefined) { const errors = pointerErrors(headset.pointer); if (errors.length) throw new HttpError(400, errors[0][1], errors.map(([field, message]) => ({ field: `pointer.${field}`, message }))); }
      if (headset.environment !== undefined) {
        const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/, e = headset.environment as Record<string, unknown> | null;
        const valid = !!e && typeof e === 'object' && !Array.isArray(e) && Object.keys(e).every(key => ['requestId', 'document', 'sent', 'output', 'color', 'mr'].includes(key)) && typeof e.sent === 'number' && Number.isFinite(e.sent) && typeof e.output === 'string'
          && typeof e.requestId === 'string' && uuid.test(e.requestId) && typeof e.document === 'string' && uuid.test(e.document) && (e.color !== undefined || e.mr !== undefined) && (e.color === undefined || isEnvironmentColor(e.color)) && (e.mr === undefined || isMrLook(e.mr));
        if (!valid) throw new HttpError(400, 'Invalid Environment request');
        if (state.phase !== 'running' || state.frameDocument !== e!.document) throw new HttpError(409, 'The headset document or run changed; Environment was not applied');
        if (e!.output !== this.environmentOutput(project.id)) throw new HttpError(409, 'The Output or session changed; Environment was not applied');
        if (this.environmentRemaining(e as { sent: number }) <= 0) throw new HttpError(409, 'The choice waited too long; Environment was not applied');
      }
      if (headset.mode !== undefined && headset.modeProbe !== undefined) throw new HttpError(400, 'Choose a Mode or reconcile it, not both');
      const request = (headset.mode !== undefined ? headset.mode : headset.modeProbe) as Record<string, unknown> | null | undefined;
      if (request !== undefined) {
        const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
        if (!request || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).some(key => !['mode', 'requestId', 'document', 'generation', 'supersedes'].includes(key)) || typeof request.requestId !== 'string' || !uuid.test(request.requestId) || typeof request.document !== 'string' || !uuid.test(request.document) || (headset.mode !== undefined ? !['mr', 'vr'].includes(request.mode as string) || typeof request.generation !== 'string' || !uuid.test(request.generation) || request.supersedes !== undefined : request.mode !== undefined || request.generation !== undefined || (request.supersedes !== undefined && (typeof request.supersedes !== 'string' || !uuid.test(request.supersedes))))) throw new HttpError(400, 'Invalid Mode request');
        if (state.phase !== 'running' || state.frameDocument !== request.document) throw this.refuseMode(headset, 'The headset document or run changed; Mode was not applied');
      }
      const held = { ...current.headset };
      const pending = held.mode && held.mode.document === state.frameDocument && held.mode.requestId !== held.confirmedMode?.requestId ? held.mode : undefined;
      if (headset.mode !== undefined) {
        if ((headset.mode as { generation: string }).generation !== held.modeGeneration || (pending && pending.requestId !== (headset.mode as { requestId: string }).requestId)) throw this.refuseMode(headset, 'Mode must be reconciled before changing it');
        delete held.modeProbe;
        this.outputLog.chosen((headset.mode as { mode: 'mr' | 'vr' }).mode, (headset.mode as { requestId: string }).requestId, (headset.mode as { document: string }).document);
      }
      if (headset.modeProbe !== undefined) {
        if (pending && pending.requestId !== (headset.modeProbe as { supersedes?: string }).supersedes) throw this.refuseMode(headset, 'A Mode change is already in progress');
        this.outputLog.replaced((headset.modeProbe as { supersedes?: string }).supersedes);
        delete held.mode;
        held.modeGeneration = (headset.modeProbe as { requestId: string }).requestId;
      }
      const asked = headset.environment as HeadsetEnvironmentRequest | undefined;
      if (asked) {
        // The Output intent of this page: a native VR session (recovery, or no mixed reality) has no switchable Output, so the saved intent governs; otherwise the request in this body, the pending one, the confirmed one, the saved one.
        const saved = this.ports.runningManifest(project).headset?.mode;
        const intent = state.nativeOutput ? saved : (headset.mode as { mode?: string } | undefined)?.mode ?? (held.mode?.document === state.frameDocument ? held.mode?.mode : held.confirmedMode?.document === state.frameDocument ? held.confirmedMode?.mode : saved);
        // A native VR session owns the frame: a Mode request from the switchable session before it no longer changes anything.
        if (pending && !state.nativeOutput) throw new HttpError(409, 'Output is changing; Environment was not applied');
        if (intent === 'mr' && asked.mr === undefined) throw new HttpError(409, 'Environment is hidden while Output is MR; it was not applied');
        if (intent !== 'mr' && asked.color === undefined) throw new HttpError(409, 'The MR look shows only while Output is MR; it was not applied');
        if (held.environment?.document === asked.document && (asked.sent as number) < (held.environment.sent ?? 0)) throw new HttpError(409, 'A newer Environment choice is already held');
      }
      // A switch to MR ends an unconfirmed request, so it cannot draw when VR returns; the last confirmed color stays.
      if ((headset.mode as { mode?: string } | undefined)?.mode === 'mr' && held.environment && held.environment.requestId !== held.confirmedEnvironment?.requestId) delete held.environment;
      next.headset = { ...held, ...(headset.mode !== undefined ? { mode: headset.mode as NonNullable<RuntimeSettings['headset']>['mode'] } : {}), ...(headset.modeProbe !== undefined ? { modeProbe: headset.modeProbe as NonNullable<RuntimeSettings['headset']>['modeProbe'] } : {}), ...(asked ? { environment: asked } : {}), ...(headset.hands !== undefined ? { hands: headset.hands as boolean } : {}), ...(headset.controllers !== undefined ? { controllers: headset.controllers as boolean } : {}), ...(headset.controllerModels !== undefined ? { controllerModels: headset.controllerModels as ControllerModelsMode } : {}), ...(headset.handRay !== undefined ? { handRay: headset.handRay } : {}),
        ...(headset.controllerRay !== undefined ? { controllerRay: headset.controllerRay as boolean } : {}), ...(headset.pointer !== undefined ? { pointer: { ...held.pointer, ...headset.pointer as Partial<PointerLook> } } : {}) };
    }
    if (body.componentSettings !== undefined) next.componentSettings = body.componentSettings as RuntimeSettings['componentSettings'];
    const after = this.ports.run();
    if (!after.busy || after.projectId !== project.id || after.startedMs !== runId) throw new HttpError(409, 'That run has ended; the change was not applied');
    if (body.appSettings !== undefined) {
      const settings = project.manifest?.appSettings ?? [];
      if (!settings.length) throw new HttpError(400, 'This app does not declare settings');
      const live = this.runtimeSettings(project.id)?.appSettings;
      const errors = appSettingValueErrors(settings, body.appSettings, 'appSettings', live, project.manifest?.appSettingValues);
      if (errors.length) throw new HttpError(400, errors[0].message, errors);
      next.appSettings = { ...live, ...body.appSettings as AppSettingValues };
    }
    return this.setRuntimeSettings(project.id, next);
  }

  async previewControllerMapping(project: Project): Promise<StampedControllerMapping | null> {
    const settings = project.readOnly ? await readProjectRunSettings(this.ports.core, this.ports.workspace, project).catch(() => null) : null;
    const manifest = (settings ? withRunSettings(project, settings) : project).manifest;
    const resolved = manifest ? await this.appControllerMapping(manifest) : null;
    return resolved ? stampedControllerMapping(resolved) : null;
  }

  reportRenderingBaseline(query: URLSearchParams, body: unknown): void {
    if (!this.componentSettingsScope(query)) throw new HttpError(404, 'App rendering scope is not active');
    const projectId = query.get('project')!, startedMs = this.ports.run().startedMs;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => k !== 'authored' && k !== 'legacyScale' && k !== 'upscale' && k !== 'eyeWidth' && k !== 'foveation')) throw new HttpError(400, 'Invalid rendering baseline');
    const { authored, legacyScale, upscale, eyeWidth, foveation } = body as Partial<RenderBaseline>;
    if (!authored || renderingChoiceErrors(authored).length || (legacyScale !== undefined && (!Number.isFinite(legacyScale) || legacyScale <= 0 || legacyScale > 16))) throw new HttpError(400, 'Invalid rendering baseline');
    const validUpscale = upscale === undefined || !!upscale && typeof upscale === 'object' && !Array.isArray(upscale)
      && Object.keys(upscale).every(k => k === 'applied' || k === 'types') && (UPSCALE_APPLIED as readonly unknown[]).includes(upscale.applied)
      && Array.isArray(upscale.types) && upscale.types.length <= 8 && upscale.types.every(isUpscalerType);
    if (!validUpscale || eyeWidth !== undefined && !isEyeWidthReport(eyeWidth) || foveation !== undefined && !isFoveationReport(foveation)) throw new HttpError(400, 'Invalid rendering baseline');
    const baseline = { authored: selectRendering(authored), ...(legacyScale !== undefined ? { legacyScale } : {}), ...(upscale ? { upscale: { applied: upscale.applied, types: [...upscale.types] } } : {}),
      ...(eyeWidth ? { eyeWidth: { page: eyeWidth.page, shown: eyeWidth.shown } } : {}), ...(foveation ? { foveation: { supported: foveation.supported, ...(foveation.readback ? { readback: { ...foveation.readback, chosen: { ...foveation.readback.chosen } } } : {}) } } : {}) };
    if (JSON.stringify(this.runtimeSettings(projectId)?.renderingBaseline) === JSON.stringify(baseline)) return;
    this.setRuntimeSettings(projectId, { renderingBaseline: baseline });
    this.ports.emitRenderingBaseline(projectId, startedMs, baseline);
  }
}
