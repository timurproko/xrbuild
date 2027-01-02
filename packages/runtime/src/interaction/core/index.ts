// Shared hand interaction core: targets + arbiter (design D6).
export { Interactor, MOUSE_ID, FIRST_CONTROLLER_ID, isHandId, nearestSurface, type InteractorOptions, type RayPointerState, type RayDownOptions, type PressEvent } from './interactor.ts';
export { Target, PokeTarget, PinchTarget, GrabTarget, VolumeTarget, isRaySource, type AnyTarget, type TargetKind, type EventSource, type RaySource, type TargetEvent, type TargetState, type TargetListener, type PokeOptions, type PointOptions } from './targets.ts';
export { DEFAULT_TUNING, type InteractionTuning } from './tuning.ts';
export { MouseCursor, type MouseCursorOptions } from './cursor.ts';
