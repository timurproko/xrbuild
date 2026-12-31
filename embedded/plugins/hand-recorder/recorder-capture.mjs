import { createInputCapture } from './input-capture.mjs';
import { handsCaptureAdapter } from './hands-capture.mjs';
import { webxrHandsCaptureAdapter } from './webxr-hands-capture.mjs';
import { mouseCaptureAdapter } from './mouse-capture.mjs';

/** Production registration; adapters own payloads, the coordinator owns the take. */
export function createRecorderCapture(context,deps={}) {
  return createInputCapture(context,{
    adapters:[handsCaptureAdapter(context.capabilities),webxrHandsCaptureAdapter(context.capabilities),mouseCaptureAdapter(context.capabilities)],
    deferredKinds:['keyboard'],
    capabilityReason:'Capture requires compatible input source, target and activity capabilities.',
    unsupportedReason:'No enabled supported capture kind is available. Mouse and Hands (native or WebXR) are supported; keyboard/text is deferred.',
  },deps);
}
