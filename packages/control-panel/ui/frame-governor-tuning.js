// Sync render with tracking's steppers, in the order Render shows them. Each is a desktop Run value, carried to the host
// config under the same key (native/host/src/host_config.cpp). The defaults equal the host's own (frame_governor.h), which
// applies them when unset.
export const GOVERNOR_TUNING = Object.freeze([
  Object.freeze({ key: 'frameGovernorTargetHz', label: 'Tracking target', unit: 'fps', min: 20, max: 60, step: 5, default: 45,
    tooltip: 'Lower the page frame rate only while busy hand tracking runs below this rate. Higher keeps tracking readier at more cost to the frame rate.' }),
  Object.freeze({ key: 'frameGovernorMinFps', label: 'Render target', unit: 'fps', min: 20, max: 60, step: 5, default: 30,
    tooltip: 'Sync render never lowers the page frame rate below this.' }),
  Object.freeze({ key: 'frameGovernorStepFps', label: 'Rate step', unit: 'fps', min: 5, max: 15, step: 5, default: 15,
    tooltip: 'How far each cut lowers the page frame rate. Smaller steps cut more gently and take longer to settle.' }),
]);

/** Whether `value` is one of the stepper's positions. */
export const isGovernorTuning = (setting, value) => Number.isInteger(value) && value >= setting.min && value <= setting.max && (value - setting.min) % setting.step === 0;

/** A typed or stepped number as the stepper position nearest to it, or undefined when it is not a number. */
export function governorTuningPosition(setting, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const bounded = Math.min(setting.max, Math.max(setting.min, value));
  return setting.min + Math.round((bounded - setting.min) / setting.step) * setting.step;
}
