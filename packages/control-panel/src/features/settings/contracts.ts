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
    /** this Run's temporary Environment color and MR look, shown after a frame drew it; `confirmedEnvironment` is the last one that did */
    environment?: HeadsetEnvironmentRequest; confirmedEnvironment?: HeadsetEnvironmentRequest;
    /** only read (GET): the Output receipt and immersive session a request must carry, as the run state shows them */
    environmentOutput?: string };
}

export interface HeadsetModeProbe {
  requestId: string;
  document: string;
}

export interface HeadsetEnvironmentRequest extends HeadsetModeProbe {
  /** when the person picked it: the send order (an older one is refused) and the start of the one deadline it serves, draws and confirms within */
  sent?: number;
  /** the Output and immersive session the pick was made in (see `environmentOutput`) */
  output?: string;
  /** a Color for VR or an MR look for MR (at least one; the panel sends one); the receipt keeps every part the request carried */
  color?: string;
  mr?: import('@app/runtime/core').MrLook;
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
