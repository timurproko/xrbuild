// Shared, synthetic trace/oracle data. No production consumer, device or file reader.
import { recordedInputCopy, type RecordedInputEvent, type RecordedInputTrack } from '../src/recorded-input.ts';
const modifiers = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
const track = (kind: string, schema: string): RecordedInputTrack => ({ trackId: kind, kind, schema, mode: 'default', units: kind === 'hands' ? 'panel-metres' : kind === 'mouse' ? 'normalized-surface' : 'physical-and-text', stage: 'accepted-app-input', source: { owner: 'fixture', id: kind, epoch: 'source-1' }, clock: { domain: 'fixture-monotonic', mappingOffsetMs: 0, uncertaintyMs: 0 } });
const tracks = [track('mouse', 'app-mouse-v1'), track('keyboard', 'app-keyboard-v1'), track('hands', 'provider-hands-v1')];
const key = (action: 'up' | 'down', repeat = false, transactionId: number | null = null) => ({ type: 'key' as const, action, code: 'KeyA', key: 'a', location: 0, repeat, modifiers, transactionId, route: 'text' as const });
const mouse = (action: 'down' | 'up' | 'move') => ({ type: 'pointer' as const, action, pointerId: 1, button: action === 'move' ? -1 : 0, buttons: action === 'up' ? 0 : 1, modifiers, x: .5, y: .5, width: 800, height: 600, scale: 1, mapping: 'canvas', mode: 'absolute' as const, wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel' as const, captureGeneration: 1 });
const event = (trackId: string, clipSequence: number, offsetMs: number, data: RecordedInputEvent['data'], trackSequence = 1): RecordedInputEvent => ({ trackId, trackSequence, clipSequence, offsetMs, sourceSequence: trackSequence, originalCaptureMs: offsetMs, originalPublishMs: offsetMs, arrivalMs: offsetMs, uncertaintyMs: 0, origin: 'source', data });
export interface RecordedInputConformanceStep { operation?: string; payload?: unknown; advanceWallMs?: number; expect?: unknown }
export interface RecordedInputConformanceCase { id: string; subset: 'common' | 'keyboard' | 'mouse' | 'hands'; steps: readonly RecordedInputConformanceStep[] }
const emptyHands = { type: 'hands' as const, frame: { type: 2 as const, version: 2, seq: 1, hostTimeMs: 0, captureTimeMs: 0, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [] } };
const cases: RecordedInputConformanceCase[] = [
  { id: 'global-equal-time-order', subset: 'common', steps: [
    { operation: 'event', payload: event('mouse', 1, 0, mouse('down')), expect: { delivered: ['mouse:1'] } },
    { operation: 'event', payload: event('keyboard', 2, 0, key('down')), expect: { delivered: ['mouse:1','keyboard:2'] } },
    { operation: 'event', payload: event('hands', 3, 0, emptyHands), expect: { delivered: ['mouse:1','keyboard:2','hands:3'] } },
  ] },
  { id: 'idle-and-focus-gap', subset: 'common', steps: [
    { operation: 'boundary', payload: { type: 'boundary', action: 'blur' }, expect: { heldKeys: [], buttons: 0 } },
    { advanceWallMs: 1000, expect: { paused: false } },
    { operation: 'boundary', payload: { type: 'boundary', action: 'focus' }, expect: { paused: false } },
  ] },
  { id: 'pause-digital-neutral', subset: 'common', steps: [
    { operation: 'key', payload: key('down'), expect: { heldKeys: ['KeyA'] } },
    { operation: 'mouse', payload: mouse('down'), expect: { buttons: 1 } },
    { operation: 'capture', payload: 1, expect: { captures: [1] } },
    { operation: 'pause', expect: { heldKeys: [], buttons: 0, captures: [], modifiers } },
    { advanceWallMs: 60000, expect: { heldKeys: [], buttons: 0, captures: [] } },
    { operation: 'resume', expect: { heldKeys: [], buttons: 0 } },
    { operation: 'key', payload: key('down', true), expect: { heldKeys: [] } },
    { operation: 'key', payload: key('up'), expect: { heldKeys: [] } },
    { operation: 'key', payload: key('down'), expect: { heldKeys: ['KeyA'] } },
  ] },
  { id: 'seek-minute-long-hold', subset: 'keyboard', steps: [
    { operation: 'checkpoint', payload: { known: true, keys: ['KeyA','ControlLeft'], buttons: 1, captures: [1], modifiers: { ...modifiers, ctrl: true }, focused: true }, expect: { heldKeys: [], buttons: 0, modifiers } },
    { advanceWallMs: 180000, expect: { heldKeys: [], buttons: 0 } },
    { operation: 'key', payload: key('down', true), expect: { heldKeys: [] } },
    { operation: 'key', payload: key('up') },
    { operation: 'key', payload: key('down'), expect: { heldKeys: ['KeyA'] } },
  ] },
  { id: 'typing-once-including-editable-secure-fixture', subset: 'keyboard', steps: [
    { operation: 'key', payload: key('down', false, 1) },
    { operation: 'text', payload: { type: 'text', phase: 'commit', transactionId: 1, text: 'synthetic-only', inputType: 'insertText', compositionId: null, route: 'text' }, expect: { text: 'synthetic-only' } },
    { operation: 'text', payload: { type: 'text', phase: 'commit', transactionId: 1, text: 'synthetic-only', inputType: 'insertText', compositionId: null, route: 'text' }, expect: { text: 'synthetic-only' } },
  ] },
  { id: 'pointer-cancel-no-click', subset: 'mouse', steps: [
    { operation: 'mouse', payload: mouse('down') }, { operation: 'capture', payload: 1 },
    { operation: 'release', expect: { buttons: 0, captures: [], clicks: 0 } },
    { operation: 'mouse', payload: mouse('up'), expect: { buttons: 0, clicks: 0 } },
  ] },
];
cases.push(
  { id: 'atomic-supported-track-refusal', subset: 'common', steps: [
    { operation: 'make-unavailable', payload: 'keyboard' },
    { operation: 'try-adopt', expect: { error: 'kind-unavailable', delivered: [] } },
  ] },
  { id: 'keyup-under-backpressure', subset: 'common', steps: [
    { operation: 'block-consume' }, { operation: 'stage-event', payload: event('mouse', 1, 0, mouse('down')) },
    { operation: 'try-event', payload: event('keyboard', 2, 0, key('up')), expect: { error: 'credit-exhausted', delivered: [] } },
    { operation: 'unblock-consume', expect: { delivered: ['mouse:1'] } },
    { operation: 'event', payload: event('keyboard', 2, 0, key('up')), expect: { delivered: ['mouse:1','keyboard:2'] } },
  ] },
  { id: 'derived-origin-refusal', subset: 'common', steps: [
    { operation: 'try-event', payload: { ...event('mouse', 1, 0, mouse('down')), origin: 'derived' }, expect: { error: 'origin-refused', delivered: [] } },
  ] },
  { id: 'consumer-retirement', subset: 'common', steps: [
    { operation: 'retire-consumer', expect: { phase: 'failed', credit: 0, delivered: [] } },
  ] },
);
for (const shape of ['volume','poke','modal-poke']) cases.push({ id: `contact-rearm-after-discontinuity/${shape}`, subset: 'hands', steps: [
  { operation: 'contact-reset', payload: { shape, actions: ['adopt','seek','range','return-live'], target: { centre: [0,0,0], radius: .05, top: 0, travel: .01 } }, expect: { activations: 0 } },
  { operation: 'contact', payload: { visible: true, capture: 1, point: [0,0,-.02], pinching: false, grabbing: false }, expect: { activations: 0 } },
  { operation: 'contact', payload: { visible: false, capture: 2, point: [1,1,1], pinching: false, grabbing: false }, expect: { activations: 0 } },
  { operation: 'contact', payload: { visible: true, capture: 1, point: [0,0,-.02], pinching: false, grabbing: false }, expect: { activations: 0 } },
  { operation: 'contact', payload: { visible: true, capture: 3, point: [1,1,1], pinching: false, grabbing: false }, expect: { activations: 0 } },
  { operation: 'contact', payload: { visible: true, capture: 4, point: [0,0,-.02], pinching: false, grabbing: false }, expect: { activations: 1 } },
] });
export const recordedInputConformanceV1 = recordedInputCopy({ version: 1, tracks, cases });
export interface RecordedInputConformanceDriver { dispatch(operation: string, payload: unknown): void | Promise<void>; drive(): void | Promise<void>; snapshot(): unknown }
/** Explicit wall advancement and consumer driving are separate. No fake ACKs or global clock patch. */
export function createRecordedInputConformanceHarness(driver: RecordedInputConformanceDriver) {
  let wall = 1000;
  const match = (actual: any, expected: any): boolean => Array.isArray(expected) ? Array.isArray(actual) && actual.length === expected.length && expected.every((v, i) => match(actual[i], v)) : expected && typeof expected === 'object' ? !!actual && Object.entries(expected).every(([k,v]) => match(actual[k], v)) : Object.is(actual, expected);
  return Object.freeze({ now: () => wall, advanceWall(ms: number) { if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid conformance clock'); wall += ms; },
    async run(trace: RecordedInputConformanceCase) {
      for (let i = 0; i < trace.steps.length; i++) {
        const step = trace.steps[i];
        if (step.advanceWallMs !== undefined) { if (!Number.isFinite(step.advanceWallMs) || step.advanceWallMs < 0) throw new Error('Invalid conformance clock'); wall += step.advanceWallMs; }
        if (step.operation) await driver.dispatch(step.operation, recordedInputCopy(step.payload ?? null));
        await driver.drive();
        if (step.expect !== undefined && !match(driver.snapshot(), step.expect)) throw new Error(`Conformance mismatch: ${trace.id}, step ${i + 1}`);
      }
    },
  });
}
