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
  headset?: { hands?: boolean; controllers?: boolean; controllerModels?: ControllerModelsMode; controllerRay?: boolean; handRay?: boolean; pointer?: Partial<PointerLook>; mode?: HeadsetModeRequest; modeProbe?: HeadsetModeProbe; modeGeneration?: string; confirmedMode?: HeadsetModeProbe & { mode: 'mr' | 'vr' };
    /** this Run's temporary Environment color, shown after a frame drew it; `confirmedEnvironment` is the last one that did */
    environment?: HeadsetEnvironmentRequest; confirmedEnvironment?: HeadsetEnvironmentRequest;
    /** counts this page's immersive sessions: a request belongs to the one it was made in; `environmentOutput` is only read (GET), naming the Output and session a request must carry */
    environmentSession?: number; environmentOutput?: string };
}

export interface HeadsetModeProbe {
  requestId: string;
  document: string;
}

export interface HeadsetEnvironmentRequest extends HeadsetModeProbe {
  /** the panel's send order: a request older than the one held is refused */
  sent?: number;
  /** the Output and immersive session the pick was made in (see `environmentOutput`) */
  output?: string;
  /** when the panel admitted it: an unconfirmed request serves, draws and confirms only for a short while */
  admitted?: number;
  color: string;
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
