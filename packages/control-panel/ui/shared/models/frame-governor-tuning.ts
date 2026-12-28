// Sync render with tracking's steppers, in the order Render shows them. Each is a desktop Run value, carried to the host
// config under the same key (native/host/src/host_config.cpp). The defaults equal the host's own (frame_governor.h), which
// applies them when unset.

export type GovernorTuningKey = 'frameGovernorMinFps' | 'frameGovernorTargetHz' | 'frameGovernorStepFps';
/** Every stepper's value: what a live change sends the running host. */
export type GovernorTuning = Record<GovernorTuningKey, number>;
export interface GovernorTuningSetting {
  readonly key: GovernorTuningKey;
  readonly label: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
  readonly tooltip: string;
}

export const GOVERNOR_TUNING: readonly GovernorTuningSetting[] = Object.freeze([
  Object.freeze({ key: 'frameGovernorMinFps', label: 'Render', unit: 'fps', min: 20, max: 60, step: 5, default: 30,
    tooltip: 'The lowest page frame rate Sync render may cut to. It is a floor, not a target, and it is not part of one 60 fps budget with Tracking: the page and the cameras each run up to 60 fps and share the GPU.' }),
  Object.freeze({ key: 'frameGovernorTargetHz', label: 'Tracking', unit: 'fps', min: 20, max: 60, step: 5, default: 45,
    tooltip: 'The tracking fps below which Sync render acts: it lowers the page frame rate only while busy hand tracking runs below this. It does not add up with Render to one 60 fps budget. A value above 58 counts as reached at 58 fps, since tracking beside a drawing page gives 55 to 59.5 fps.' }),
  Object.freeze({ key: 'frameGovernorStepFps', label: 'Rate step', unit: 'fps', min: 5, max: 15, step: 5, default: 15,
    tooltip: 'How far each cut lowers the page frame rate. Smaller steps cut more gently and take longer to settle.' }),
]);

/** Whether `value` is one of the stepper's positions. */
export const isGovernorTuning = (setting: GovernorTuningSetting, value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= setting.min && (value as number) <= setting.max && ((value as number) - setting.min) % setting.step === 0;

/** A typed or stepped number as the stepper position nearest to it, or undefined when it is not a number. */
export function governorTuningPosition(setting: GovernorTuningSetting, value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const bounded = Math.min(setting.max, Math.max(setting.min, value));
  return setting.min + Math.round((bounded - setting.min) / setting.step) * setting.step;
}
