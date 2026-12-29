import {
  CURSOR_SCALE, CONTROLLER_MODES, appSettingValueErrors, isCursorScale, isCursorStyle, isQualityPreset, renderingChoiceErrors,
  selectRendering, isUpscalerType, isEyeWidthReport, isFoveationReport, UPSCALE_APPLIED, resolveCursorStyle,
  type RenderingChoice, type AppSettingValues,
} from '@app/runtime';
import { patchRenderIntent, renderForRuntime, renderIntent, type RenderBaseline, type RenderEdit } from '../../../ui/shared/models/render-settings.js';
import { buildTargetOf, pointerErrors, type ControllerModelsMode, type Manifest, type Project } from '../../projects.ts';
import { readProjectRunSettings, withRunSettings, type ProjectRunSettings } from '../../project-run-settings.ts';
import { resolveAppControllerMapping, type ResolvedControllerMapping } from '../../controller-mappings-state.ts';
import { stampedControllerMapping, type StampedControllerMapping } from '../../controller-mapping-document.ts';
import type { PointerLook } from '@app/runtime/core';
import { HttpError } from '../../http.ts';
import type { RuntimeSettings } from './contracts.ts';
import { RuntimeSettingsStore } from './runtime.ts';

export interface SettingsServicePorts {
  core: string;
  workspace: string;
  runningManifest(project: Project): Manifest;
  run(): { busy: boolean; projectId: string | null; startedMs: number | null };
  previewScope(): { token: string; session: string; route: string } | null;
  nativeRunId(): string | null;
  isHeadsetRun(projectId: string): boolean;
  emitRenderingBaseline(projectId: string, startedMs: number | null, baseline: RenderBaseline): void;
  assertRunSettingsWritable(project: Project): void;
  withSettingsWrite<T>(projectId: string, work: () => Promise<T>): Promise<T>;
  saveProjectRunSettings(project: Project, overrides: unknown, revision: unknown): Promise<ProjectRunSettings>;
  projectSettingsSaved(projectId: string): void;
  assertProjectIdle(project: Project): void;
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
  private readonly runtime: RuntimeSettingsStore;

  constructor(private readonly ports: SettingsServicePorts) {
    this.runtime = new RuntimeSettingsStore({ run: () => ports.run(), running: () => ports.run().busy });
  }

  runtimeSettings(projectId: string): RuntimeSettings | null { return this.runtime.read(projectId); }
  setRuntimeSettings(projectId: string, values: RuntimeSettings): RuntimeSettings { return this.runtime.write(projectId, values); }
  clear(): void { this.runtime.clear(); }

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

  appCursor(project: Project): AppCursor {
    const cursor = this.runtimeSettings(project.id)?.cursor ?? this.ports.runningManifest(project);
    return { cursor: resolveCursorStyle(cursor.cursor), cursorScale: isCursorScale(cursor.cursorScale) ? cursor.cursorScale : CURSOR_SCALE.default };
  }

  appRendering(project: Project): RenderingChoice {
    return renderForRuntime(this.ports.runningManifest(project), this.runtimeSettings(project.id)?.rendering);
  }

  componentSettingsScope(query: URLSearchParams): boolean {
    const run = this.ports.run();
    if (!run.busy || query.get('project') !== run.projectId) return false;
    const preview = this.ports.previewScope();
    if (preview) return query.get('token') === preview.token && query.get('session') === preview.session && query.get('route') === preview.route;
    const nativeRunId = this.ports.nativeRunId();
    return nativeRunId !== null && query.get('run') === nativeRunId;
  }

  async appControllerMapping(manifest: Manifest): Promise<ResolvedControllerMapping | null> {
    return buildTargetOf(manifest) === 'webxr' ? resolveAppControllerMapping(this.ports.core, this.ports.workspace, manifest) : null;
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
      for (const key of Object.keys(headset)) if (!['hands', 'controllers', 'controllerModels', 'handRay', 'pointer'].includes(key)) throw new HttpError(400, `headset.${key} does not change while the app runs`);
      if (headset.controllerModels !== undefined && !CONTROLLER_MODES.includes(headset.controllerModels as ControllerModelsMode)) throw new HttpError(400, `controllerModels must be one of ${CONTROLLER_MODES.join(', ')}`);
      if (headset.handRay !== undefined && typeof headset.handRay !== 'boolean') throw new HttpError(400, 'handRay must be true or false');
      for (const key of ['hands', 'controllers'] as const) if (headset[key] !== undefined && typeof headset[key] !== 'boolean') throw new HttpError(400, `${key} must be true or false`);
      if (headset.pointer !== undefined) { const errors = pointerErrors(headset.pointer); if (errors.length) throw new HttpError(400, errors[0][1], errors.map(([field, message]) => ({ field: `pointer.${field}`, message }))); }
      const held = current.headset ?? {};
      next.headset = { ...held, ...(headset.hands !== undefined ? { hands: headset.hands as boolean } : {}), ...(headset.controllers !== undefined ? { controllers: headset.controllers as boolean } : {}), ...(headset.controllerModels !== undefined ? { controllerModels: headset.controllerModels as ControllerModelsMode } : {}), ...(headset.handRay !== undefined ? { handRay: headset.handRay } : {}),
        ...(headset.pointer !== undefined ? { pointer: { ...held.pointer, ...headset.pointer as Partial<PointerLook> } } : {}) };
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
