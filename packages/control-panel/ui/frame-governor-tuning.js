// Sync render with tracking's sliders. Each is a desktop Run value, carried to the host config under the same key
// (native/host/src/host_config.cpp). The defaults equal the host's own (frame_governor.h), which applies them when unset.
export const GOVERNOR_TUNING = Object.freeze([
  Object.freeze({ key: 'frameGovernorMinFps', label: 'Lowest render rate', unit: 'fps', min: 20, max: 60, step: 5, default: 30,
    tooltip: 'Sync render never lowers the page frame rate below this.' }),
  Object.freeze({ key: 'frameGovernorTargetHz', label: 'Tracking target', unit: 'Hz', min: 20, max: 60, step: 5, default: 45,
    tooltip: 'Lower the page frame rate only while busy hand tracking runs below this rate. Higher keeps tracking readier at more cost to the frame rate.' }),
]);

/** Whether `value` is one of the slider's positions. */
export const isGovernorTuning = (setting, value) => Number.isInteger(value) && value >= setting.min && value <= setting.max && (value - setting.min) % setting.step === 0;

/** A typed or dragged number as the slider position nearest to it, or undefined when it is not a number. */
export function governorTuningPosition(setting, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const bounded = Math.min(setting.max, Math.max(setting.min, value));
  return setting.min + Math.round((bounded - setting.min) / setting.step) * setting.step;
}
