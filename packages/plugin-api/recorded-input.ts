// Replay-owned API block. Capture file schemas/readers are exported separately by their owner.
// This entry is browser-bundle-safe; it has no Node dependencies or file access.
export { RecordedHandSource } from '@app/runtime/recorded-hand-source';
export { RecordedInputClock, RecordedDigitalState } from '@app/runtime/recorded-input-source';
export type { RecordedDigitalCheckpoint, RecordedDigitalEffect } from '@app/runtime/recorded-input-source';
export { RECORDED_INPUT_VERSION, RECORDED_INPUT_LIMITS, RECORDED_INPUT_CODECS, RecordedInputError, RecordedInputCodecs,
  recordedInputCopy, recordedInputTrack } from '@app/runtime/recorded-input';
export type { RecordedModifiers, RecordedKeyboard, RecordedMouse, RecordedHands, RecordedInputTrack, RecordedInputEvent, RecordedInputGap, RecordedInputStateRecord,
  RecordedInputCodec, RecordedInputTarget, RecordedInputIdentity, RecordedInputIntegrity, RecordedInputAdopt, RecordedInputSend, RecordedInputControl,
  RecordedInputState, RecordedInputV1 } from '@app/runtime/recorded-input';
