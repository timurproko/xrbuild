// Shared deterministic fixtures, not part of the application API.
export { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
// Actual production mouse model/preflight for capture-owner round trips, never a parallel test oracle.
export { RecordedMouseState, recordedMouseRefusal } from '../src/recorded-mouse-source.ts';
export * from './fixtures.ts';
export { rigidFit, rotate, sub as subPoints, norm as normPoint } from '../src/hand-refiner-math.ts';
export * from './stability.ts';
export { pointerProvenance } from '../src/pointer.ts';
export { readHandsRecording, recordingReaderSource } from './recording.ts';
export * from './hand-provider-fixtures.ts';
// Focused white-box helpers shared by core regression tests, not app APIs.
export * from '../src/hand-calibration.ts';
export * from '../src/hand-bone-lengths.ts';
export * from '../src/hand-mesh-diagnostics.ts';
export * from '../src/debug-overlay-live.ts';
export * from '../src/frame-pause.ts';
export * from '../src/preview-notice.ts';
// The stream a Browser or Headset page reports its WebXR hands through, so a panel test sends exactly what a page sends.
export { WebXrHandStream } from '../src/webxr-hand-stream.ts';
export { VirtualPanel, XR_JOINTS, type XrFrameLike, type XrInputSource } from '../src/webxr.ts';
