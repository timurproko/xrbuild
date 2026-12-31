import type { AppSettingValues } from '@app/runtime';
import type { RenderBaseline, RenderIntent } from '../../../ui/shared/models/render-settings.ts';
import type { ControllerModelsMode } from '../../projects.ts';
import type { PointerLook } from '@app/runtime/core';

/** Values changed temporarily by the active app; these never become persisted project settings. */
export interface RuntimeSettings {
  componentSettings?: Record<string, Record<string, string>>;
  appSettings?: AppSettingValues;
  rendering?: RenderIntent;
  renderingBaseline?: RenderBaseline;
  cursor?: { cursor?: string; cursorScale?: number };
  headset?: { hands?: boolean; controllers?: boolean; controllerModels?: ControllerModelsMode; controllerRay?: boolean; handRay?: boolean; pointer?: Partial<PointerLook>; mode?: HeadsetModeRequest; modeProbe?: HeadsetModeProbe; modeGeneration?: string; confirmedMode?: HeadsetModeProbe & { mode: 'mr' | 'vr' } };
}

export interface HeadsetModeProbe {
  requestId: string;
  document: string;
}

export interface HeadsetModeRequest extends HeadsetModeProbe {
  mode: 'mr' | 'vr';
  generation: string;
}

export interface RuntimeSettingsRun {
  projectId: string | null;
  startedMs: number | null;
}

export interface RuntimeSettingsPort {
  run(): RuntimeSettingsRun;
  running(): boolean;
}
