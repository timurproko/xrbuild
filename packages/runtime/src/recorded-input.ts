// Browser-safe normalized replay boundary. File formats/readers belong to the capture owner.
import type { HandsMessage } from './protocol.ts';

export const RECORDED_INPUT_VERSION = 1;
export const RECORDED_INPUT_LIMITS = Object.freeze({ tracks: 16, eventBytes: 2 * 1024 * 1024, checkpointBytes: 65536, deadlineMs: 5000 });
export const RECORDED_INPUT_CODECS = Object.freeze({
  hands: Object.freeze({ schema: 'provider-hands-v1', maxBytes: 2 * 1024 * 1024 }),
  mouse: Object.freeze({ schema: 'app-mouse-v1', maxBytes: 8192 }),
  keyboard: Object.freeze({ schema: 'app-keyboard-v1', maxBytes: 65536 }),
});
export type RecordedModifiers = Readonly<{ shift: boolean; ctrl: boolean; alt: boolean; meta: boolean; capsLock: boolean; numLock: boolean }>;
export type RecordedKeyboard =
  | { type: 'key'; action: 'down' | 'up'; code: string; key: string; location: number; repeat: boolean; modifiers: RecordedModifiers; transactionId: number | null; route: 'key' | 'text' }
  | { type: 'text'; phase: 'start' | 'update' | 'commit' | 'cancel'; transactionId: number; text: string; inputType: string; compositionId: string | null; route: 'key' | 'text' }
  | { type: 'boundary'; action: 'focus' | 'blur' | 'cancel' | 'gap' };
export type RecordedMouse = {
  type: 'pointer'; action: 'move' | 'down' | 'up' | 'wheel' | 'cancel' | 'lost-capture' | 'focus' | 'blur';
  pointerId: number; button: number; buttons: number; modifiers: RecordedModifiers;
  x: number; y: number; width: number; height: number; scale: number; mapping: string;
  mode: 'absolute'; wheelX: number; wheelY: number; wheelZ: number; wheelUnit: 'pixel' | 'line' | 'page'; captureGeneration: number;
};
export type RecordedHands = { type: 'hands'; frame: HandsMessage };
export type RecordedInputStateRecord = { type: 'state'; action: 'checkpoint'; state: { known: boolean; held?: string[]; modifiers?: number; focus?: boolean | null; capture?: string | null; composition?: string | null } }
  | { type: 'state'; action: 'focus'; focused: boolean }
  | { type: 'state'; action: 'cancel'; reason: string }
  | { type: 'state'; action: 'clock-segment'; mapping: { segment: number; sourceOriginMs: number; offsetOriginMs: number; scale: 1; uncertaintyMs: number | null } };
export interface RecordedInputGap { type: 'gap'; throughSequence: number; reason: string }
export interface RecordedInputTrack {
  trackId: string; kind: string; schema: string; mode: string; units: string; stage: string;
  /** Required state-record protocol, when present. Old consumers must refuse this admitted track. */
  stateRecords?: 1;
  source: { owner: string; id: string; epoch: string; trackEpoch?: string; sessionId?: string; providerVersion?: string | null };
  fidelity?: string;
  initialState?: Extract<RecordedInputStateRecord, { action: 'checkpoint' }>['state'];
  clock: { domain: string; mappingOffsetMs: number | null; uncertaintyMs: number | null; mappings?: Extract<RecordedInputStateRecord, { action: 'clock-segment' }>['mapping'][] };
}
export interface RecordedInputEvent {
  trackId: string; trackSequence: number; clipSequence: number; offsetMs: number;
  sourceSequence: number | null; originalCaptureMs: number | null; originalPublishMs: number | null; arrivalMs: number | null;
  uncertaintyMs: number | null; origin: 'source' | 'boundary' | 'derived' | 'replay' | 'cleanup'; data: RecordedHands | RecordedMouse | RecordedKeyboard | RecordedInputGap | RecordedInputStateRecord;
}
export interface RecordedInputTarget {
  targetId: string; targetEpoch: string; consumerEpoch: string; surfaceId: string; label: string; kind: string; running: boolean; paused: boolean;
  stateRecords?: 1;
  /** Additive consumer-clock frontier protocol; capability version remains 1. */
  inputFrontiers?: 1;
  /** Independent native kind-result receipts; required for mixed production playback. */
  kindResults?: 1;
  supported: { kind: string; schema: string; mode: string; enabled: boolean; available: boolean; reason: string }[];
}
export interface RecordedInputIdentity { targetId: string; targetEpoch: string; consumerEpoch: string; leaseId: string; timelineEpoch: number }
/** File verification belongs to the sole capture reader; core only validates this normalized frontier. */
export interface RecordedInputIntegrity { complete: boolean; endMs: number; reason: string | null }
export interface RecordedInputAdopt {
  requestId: string; targetId: string; targetEpoch: string; consumerEpoch: string; clipId: string;
  tracks: RecordedInputTrack[]; durationMs: number; inMs: number; outMs: number; positionMs: number;
  /** First admitted event at/after position, or null for a declared empty tail. No reader is called by core. */
  firstOffsetMs: number | null;
  /** Optional complete kind → first unconsumed offset map (empty/exhausted kinds omitted). */
  firstInputOffsets?: Record<string, number>;
  /** Omitted for complete normalized fixtures/legacy clips; never bypass reader verification for files. */
  integrity?: RecordedInputIntegrity;
}
export interface RecordedInputSend { leaseId: string; consumerEpoch: string; timelineEpoch: number; deliverySequence: number; event: RecordedInputEvent; nextOffsetMs: number | null; phase: 'play' | 'reconstruct'; nextInputOffsets?: Record<string, number> }
export interface RecordedInputControl {
  leaseId: string; consumerEpoch: string; timelineEpoch: number; commandId: number;
  action: 'pause' | 'resume' | 'seek' | 'range' | 'reconstructionComplete' | 'end' | 'release';
  positionMs?: number; inMs?: number; outMs?: number; firstOffsetMs?: number | null; firstInputOffsets?: Record<string, number>;
  checkpoints?: { trackId: string; state: unknown }[];
}
/** Shared core consumer boundary. Registration remains core-only, not an extension operation. */
export interface RecordedInputConsumerRequest extends RecordedInputIdentity {
  role: 'adopt' | 'consume' | 'control'; sequence: number; tracks: string[];
  action?: RecordedInputControl['action']; trackDescriptors?: RecordedInputTrack[];
  event?: RecordedInputSend['event']; mappedTimeMs?: number; silent?: boolean;
  positionMs: number; inMs: number; outMs: number; checkpoints?: RecordedInputControl['checkpoints'];
  /** Negotiated inputFrontiers:1. Kind → next due not-yet-consumed offset; absent = no known observation. */
  nextInputOffsets?: Record<string, number>;
}
export interface RecordedInputConsumerAck extends RecordedInputIdentity {
  role: RecordedInputConsumerRequest['role']; sequence: number; tracks: string[];
  trackId?: string; clipSequence?: number; trackSequence?: number;
  trackState?: 'ready' | 'gap' | 'awaiting-resync';
  trackStates?: { trackId: string; status: 'ready' | 'gap' | 'awaiting-resync' }[];
  /** Only a release/resync ACK can claim the actual live producer state is ready. */
  resynced?: boolean;
}
export interface RecordedInputKindResult { kind: string; status: 'pending' | 'applied' | 'awaiting-live-resync' | 'cleanup-unverified' }
/** Core-only applied progress; not event credit or an extension operation. */
export interface RecordedInputConsumer { request(request: RecordedInputConsumerRequest, signal: AbortSignal, progress?: (result: RecordedInputKindResult) => void): Promise<RecordedInputConsumerAck> }
export interface RecordedInputState extends RecordedInputIdentity {
  version: 1; revision: number; phase: 'adopting' | 'reconstructing' | 'playing' | 'paused' | 'buffering' | 'releasing' | 'awaiting-live-resync' | 'realtime' | 'failed';
  reason: string; paused: boolean; positionMs: number; inMs: number; outMs: number; durationMs: number; integrity: RecordedInputIntegrity;
  admitted: string[]; unsupported: string[]; consumedSequence: number; commandId: number; credit: number;
  kindResults?: RecordedInputKindResult[];
  failedKinds?: string[];
  tracks: { trackId: string; sequence: number; clipSequence: number; status: 'reconstructing' | 'ready' | 'gap' | 'awaiting-resync' }[];
}
export interface RecordedInputV1 {
  readonly version: 1;
  targets(): { revision: number; targets: RecordedInputTarget[] };
  subscribe(listener: (state: { revision: number; targets: RecordedInputTarget[] }) => void): () => void;
  adopt(request: RecordedInputAdopt): Promise<RecordedInputState>;
  send(request: RecordedInputSend): Promise<RecordedInputState>;
  control(request: RecordedInputControl): Promise<RecordedInputState>;
  state(leaseId: string): RecordedInputState;
}
export class RecordedInputError extends Error { readonly code: string; constructor(code: string) { super(code); this.code = code; } }
export function recordedInputAssert(value: unknown, code = 'invalid-input'): asserts value { if (!value) throw new RecordedInputError(code); }
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const uint = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const id = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
const obj = (o: unknown): o is Record<string, any> => !!o && Object.getPrototypeOf(o) === Object.prototype;
const keys = (o: Record<string, any>, names: string[]) => Object.keys(o).length === names.length && names.every(k => Object.hasOwn(o, k));
function freeze<T>(value: T): T { if (value && typeof value === 'object') { const items = value as any, names = Object.keys(items); for (let i = 0; i < names.length; i++) { const v = items[names[i]]; if (v && typeof v === 'object') freeze(v); } Object.freeze(value); } return value; }
/**
 * The one tally of the byte bound, shared by the owned copy and the in-place measure so they cannot drift: nodes, depth, the characters
 * of strings and key names (an array element's index is its key name), and the printed size of scalars. Characters may escape to six
 * bytes each; a number prints in at most 25 characters and a string, key or container adds its quotes, colon, comma and brackets. A
 * bound over that skips the exact serialisation, which then only runs near the limit.
 */
function byteBudget(maxBytes: number) {
  let nodes = 0, chars = 0, scalars = 0;
  return {
    node(depth: number) { recordedInputAssert(++nodes <= 150000 && depth <= 32, 'input-bound'); },
    constant() { scalars += 5; },
    number(v: number) { recordedInputAssert(finite(v)); scalars += 26; },
    string(text: string) { chars += text.length; scalars += 2; recordedInputAssert(chars <= maxBytes && text.length <= maxBytes, 'input-bound'); },
    key(name: string) { chars += name.length; scalars += 3; recordedInputAssert(chars <= maxBytes, 'input-bound'); },
    list(length: number) { recordedInputAssert(length <= 150000); },
    done(value: unknown) { if (chars * 6 + scalars + nodes * 4 > maxBytes) recordedInputAssert(new TextEncoder().encode(JSON.stringify(value)).byteLength <= maxBytes, 'input-bound'); },
  };
}
/** Bounded JSON copy before validators: no getters, prototypes, cycles, binary views or nonfinite values. */
export function recordedInputCopy<T>(input: T, maxBytes = RECORDED_INPUT_LIMITS.eventBytes): T {
  const budget = byteBudget(maxBytes); const path: object[] = [];
  function copy(v: any, depth: number): any {
    budget.node(depth);
    if (v === null || typeof v === 'boolean') { budget.constant(); return v; }
    if (typeof v === 'number') { budget.number(v); return v; }
    if (typeof v === 'string') { budget.string(v); return v; }
    recordedInputAssert(v && typeof v === 'object' && (Array.isArray(v) || obj(v)) && !path.includes(v)); path.push(v);
    const list = Array.isArray(v), result: any = list ? [] : {}, names = Object.getOwnPropertyNames(v); let count = 0;
    for (let i = 0; i < names.length; i++) {
      const k = names[i];
      if (list && k === 'length') continue;
      const d = Object.getOwnPropertyDescriptor(v, k)!; count++;
      recordedInputAssert('value' in d && d.enumerable && k !== '__proto__' && k !== 'constructor' && k !== 'prototype');
      budget.key(k); result[k] = copy(d.value, depth + 1);
    }
    if (list) { recordedInputAssert(count === v.length); budget.list(v.length); }
    path.pop(); return result;
  }
  const result = copy(input, 0);
  budget.done(result);
  return freeze(result);
}
function modifiers(m: unknown): m is RecordedModifiers { return obj(m) && keys(m, ['shift','ctrl','alt','meta','capsLock','numLock']) && Object.values(m).every(v => typeof v === 'boolean'); }
function keyboard(d: any) {
  if (!obj(d)) return false;
  if (d.type === 'boundary') return keys(d, ['type','action']) && ['focus','blur','cancel','gap'].includes(d.action);
  if (d.type === 'key') return keys(d, ['type','action','code','key','location','repeat','modifiers','transactionId','route']) && ['down','up'].includes(d.action) && id(d.code) && typeof d.key === 'string' && d.key.length <= 160 && uint(d.location) && d.location <= 3 && typeof d.repeat === 'boolean' && modifiers(d.modifiers) && (d.transactionId === null || uint(d.transactionId) && d.transactionId > 0) && ['key','text'].includes(d.route);
  return d.type === 'text' && keys(d, ['type','phase','transactionId','text','inputType','compositionId','route']) && ['start','update','commit','cancel'].includes(d.phase) && uint(d.transactionId) && d.transactionId > 0 && typeof d.text === 'string' && d.text.length <= 16384 && id(d.inputType) && (d.compositionId === null || id(d.compositionId)) && ['key','text'].includes(d.route);
}
function mouse(d: any) {
  return obj(d) && keys(d, ['type','action','pointerId','button','buttons','modifiers','x','y','width','height','scale','mapping','mode','wheelX','wheelY','wheelZ','wheelUnit','captureGeneration']) && d.type === 'pointer' && ['move','down','up','wheel','cancel','lost-capture','focus','blur'].includes(d.action) && uint(d.pointerId) && Number.isInteger(d.button) && d.button >= -1 && d.button <= 4 && (!['down','up'].includes(d.action) || d.button >= 0) && uint(d.buttons) && d.buttons <= 31 && modifiers(d.modifiers) && [d.x,d.y].every(v => finite(v) && Math.abs(v) <= 1000000) && [d.width,d.height,d.scale].every(v => finite(v) && v > 0 && v <= 100000) && id(d.mapping) && d.mode === 'absolute' && [d.wheelX,d.wheelY,d.wheelZ].every(finite) && ['pixel','line','page'].includes(d.wheelUnit) && uint(d.captureGeneration);
}
// Equal to kMaxHandScore in native/host/src/host_channel.h: acquisition admits tracker scores up to it unchanged, so a
// recording of admitted frames must validate.
const MAX_HAND_SCORE = 1.25;
function hands(d: any) {
  if (!obj(d) || !keys(d, ['type','frame']) || d.type !== 'hands') return false;
  const f = d.frame, vec = (v: any) => Array.isArray(v) && v.length === 3 && v.every(finite), list = (v: any, n: number, check: (a: any) => boolean) => Array.isArray(v) && v.length === n && v.every(check);
  return obj(f) && keys(f, ['type','version','seq','hostTimeMs','captureTimeMs','trackingHz','capabilities','hands']) && f.type === 2 && f.version === 2 && uint(f.seq) && f.seq <= 0xffffffff && finite(f.captureTimeMs) && f.captureTimeMs >= 0 && finite(f.hostTimeMs) && f.hostTimeMs >= f.captureTimeMs && finite(f.trackingHz) && f.trackingHz >= 0 && f.trackingHz <= 1000 && obj(f.capabilities) && keys(f.capabilities, ['pinch','grab','palm']) && Object.values(f.capabilities).every(v => typeof v === 'boolean') && Array.isArray(f.hands) && f.hands.length <= 255 && new Set(f.hands.map((h: any) => h.id)).size === f.hands.length && f.hands.every((h: any) => obj(h) && keys(h, ['id','handedness','grabbing','pinch','keypoints','scores','pinchPositions','grabPosition','palm']) && Number.isInteger(h.id) && h.id >= -2147483648 && h.id <= 2147483647 && [-1,0,1].includes(h.handedness) && typeof h.grabbing === 'boolean' && list(h.pinch, 4, v => typeof v === 'boolean') && list(h.keypoints, 21, vec) && list(h.scores, 21, v => finite(v) && v >= 0 && v <= MAX_HAND_SCORE) && list(h.pinchPositions, 4, vec) && vec(h.grabPosition) && list(h.palm, 4, vec));
}
/** Validate state-only records independently of the track's observation codec; never a physical action. */
function recordedInputStateRecord(d: unknown): d is RecordedInputStateRecord {
  if (!obj(d) || d.type !== 'state') return false;
  if (d.action === 'focus') return keys(d, ['type','action','focused']) && typeof d.focused === 'boolean';
  if (d.action === 'cancel') return keys(d, ['type','action','reason']) && id(d.reason);
  if (d.action === 'clock-segment') { const m = d.mapping; return keys(d, ['type','action','mapping']) && obj(m) && keys(m, ['segment','sourceOriginMs','offsetOriginMs','scale','uncertaintyMs']) && uint(m.segment) && [m.sourceOriginMs,m.offsetOriginMs].every(v => finite(v) && v >= 0) && m.scale === 1 && (m.uncertaintyMs === null || finite(m.uncertaintyMs) && m.uncertaintyMs >= 0); }
  if (d.action !== 'checkpoint' || !keys(d, ['type','action','state']) || !obj(d.state)) return false;
  const s = d.state;
  return s.known === false ? keys(s, ['known']) : s.known === true && keys(s, ['known','held','modifiers','focus','capture','composition']) && Array.isArray(s.held) && s.held.length <= 256 && s.held.every(id) && new Set(s.held).size === s.held.length && uint(s.modifiers) && s.modifiers <= 31 && (s.focus === null || typeof s.focus === 'boolean') && (s.capture === null || id(s.capture)) && (s.composition === null || typeof s.composition === 'string' && s.composition.length <= 16384);
}
export interface RecordedInputCodec { kind: string; schema: string; maxBytes: number; validate(data: unknown): boolean }
/** The bounds of recordedInputCopy for a value already parsed from JSON (plain data, no getters): the same limits, nothing copied or frozen. */
function recordedInputMeasure(input: unknown, maxBytes: number): void {
  const budget = byteBudget(maxBytes);
  function walk(v: any, depth: number): void {
    budget.node(depth);
    if (v === null || typeof v === 'boolean') return budget.constant();
    if (typeof v === 'number') return budget.number(v);
    if (typeof v === 'string') return budget.string(v);
    if (Array.isArray(v)) { budget.list(v.length); for (let i = 0; i < v.length; i++) { budget.key(String(i)); walk(v[i], depth + 1); } return; }
    recordedInputAssert(obj(v)); const names = Object.keys(v);
    for (let i = 0; i < names.length; i++) { const k = names[i]; recordedInputAssert(k !== '__proto__' && k !== 'constructor' && k !== 'prototype'); budget.key(k); walk(v[k], depth + 1); }
  }
  walk(input, 0);
  budget.done(input);
}
/** A registry never creates a target or starts a device. Future kinds register independently. */
export class RecordedInputCodecs {
  private entries = new Map<string, RecordedInputCodec>();
  constructor() { for (const [kind, validate] of [['hands', hands], ['mouse', mouse], ['keyboard', keyboard]] as const) this.register({ kind, ...RECORDED_INPUT_CODECS[kind], validate }); }
  register(codec: RecordedInputCodec) { recordedInputAssert(id(codec.kind) && id(codec.schema) && uint(codec.maxBytes) && codec.maxBytes > 0 && codec.maxBytes <= RECORDED_INPUT_LIMITS.eventBytes && typeof codec.validate === 'function'); const key = `${codec.kind}/${codec.schema}`; recordedInputAssert(!this.entries.has(key) && this.entries.size < 32, 'codec-conflict'); this.entries.set(key, Object.freeze({ ...codec })); }
  get(kind: string, schema: string) { return this.entries.get(`${kind}/${schema}`); }
  event(value: unknown, track: RecordedInputTrack): RecordedInputEvent {
    const codec = this.get(track.kind, track.schema); recordedInputAssert(codec, 'unsupported-schema');
    const e = recordedInputCopy(value, codec.maxBytes) as RecordedInputEvent;
    this.judge(e, track, codec, (v, max) => { recordedInputCopy(v, max); });
    return e;
  }
  /**
   * The same judgement as event() for an event already parsed from a verified file, when the caller keeps only the verdict:
   * the bounds are measured in place instead of copying and freezing a result that is then discarded. Throws as event() does.
   */
  check(value: unknown, track: RecordedInputTrack): void {
    const codec = this.get(track.kind, track.schema); recordedInputAssert(codec, 'unsupported-schema');
    recordedInputMeasure(value, codec.maxBytes);
    this.judge(value as RecordedInputEvent, track, codec, recordedInputMeasure);
  }
  private judge(e: RecordedInputEvent, track: RecordedInputTrack, codec: RecordedInputCodec, measured: (value: unknown, maxBytes: number) => void): void {
    recordedInputAssert(obj(e) && keys(e, ['trackId','trackSequence','clipSequence','offsetMs','sourceSequence','originalCaptureMs','originalPublishMs','arrivalMs','uncertaintyMs','origin','data']) && e.trackId === track.trackId && uint(e.trackSequence) && e.trackSequence > 0 && uint(e.clipSequence) && e.clipSequence > 0 && finite(e.offsetMs) && e.offsetMs >= 0 && (e.sourceSequence === null || uint(e.sourceSequence)) && [e.originalCaptureMs,e.originalPublishMs,e.arrivalMs,e.uncertaintyMs].every(v => v === null || finite(v) && v >= 0) && (e.originalCaptureMs === null || e.originalPublishMs === null || e.originalPublishMs >= e.originalCaptureMs) && ['source','boundary','derived','replay','cleanup'].includes(e.origin) && (e.data?.type === 'state' ? track.stateRecords === 1 && (measured(e.data, RECORDED_INPUT_LIMITS.checkpointBytes), recordedInputStateRecord(e.data)) : e.data?.type === 'gap' ? obj(e.data) && keys(e.data, ['type','throughSequence','reason']) && uint(e.data.throughSequence) && e.data.throughSequence >= e.trackSequence && id(e.data.reason) : codec.validate(e.data)));
  }
}
export function recordedInputTrack(value: unknown): RecordedInputTrack {
  const t = recordedInputCopy(value, 8192) as RecordedInputTrack;
  recordedInputAssert(obj(t) && keys(t, ['trackId','kind','schema','mode','units','stage','source','clock', ...['stateRecords','fidelity','initialState'].filter(k => Object.hasOwn(t, k))]) && (t.stateRecords === undefined || t.stateRecords === 1) && [t.trackId,t.kind,t.schema,t.mode,t.units,t.stage].every(id) && (t.fidelity === undefined || id(t.fidelity)) && (t.initialState === undefined || recordedInputStateRecord({ type: 'state', action: 'checkpoint', state: t.initialState })) && obj(t.source) && keys(t.source, ['owner','id','epoch', ...['trackEpoch','sessionId','providerVersion'].filter(k => Object.hasOwn(t.source, k))]) && Object.entries(t.source).every(([k,v]) => k === 'providerVersion' && v === null || id(v)) && obj(t.clock) && keys(t.clock, ['domain','mappingOffsetMs','uncertaintyMs', ...(Object.hasOwn(t.clock, 'mappings') ? ['mappings'] : [])]) && (t.clock.mappings === undefined || Array.isArray(t.clock.mappings) && t.clock.mappings.length > 0 && t.clock.mappings.length <= 128 && t.clock.mappings.every((mapping, i, maps) => recordedInputStateRecord({ type: 'state', action: 'clock-segment', mapping }) && (!i || mapping.segment > maps[i-1].segment))) && id(t.clock.domain) && (t.clock.mappingOffsetMs === null || finite(t.clock.mappingOffsetMs)) && (t.clock.uncertaintyMs === null || finite(t.clock.uncertaintyMs) && t.clock.uncertaintyMs >= 0)); return t;
}
