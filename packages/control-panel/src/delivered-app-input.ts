// Read-only, transient managed-document evidence. Registration never crosses the extension facade.
import { randomBytes, randomUUID } from 'node:crypto';
import { connectRawObserver, type RawObserverBootstrap } from './raw-hand-socket.ts';
export const DELIVERED_INPUT_LIMITS = Object.freeze({ records: 64, bytes: 1024 * 1024, aggregateBytes: 4 * 1024 * 1024, handles: 8, sources: 32, eventBytes: 120 * 1024, textBytes: 64 * 1024, stateItems: 256 });
export interface DeliveredIdentity { sourceId: string; sourceEpoch: string; runEpoch: string; documentEpoch: string; targetId: string; surfaceId: string }
/** `captureReady` verifies the enabled digital subset only: registration/mapping, genuinely applied control,
 * no pending control and no retirement. Hands has an independent source and readiness check.
 * It never enables clip capture by itself. */
export interface DeliveredSource extends DeliveredIdentity { captureBoundary?: { phase: 'intent' | 'applied' | 'refused'; atMs: number; afterSequence: number }; captureReady: boolean; captureStage: 'document-dispatch'; supportedKinds: ('mouse' | 'keyboard')[]; documentGeneration: number; initialState: { known: false }; documentClock: { offsetMs: number; uncertaintyMs: number }; enabledKinds: string[]; available: boolean; reason: string; focused: boolean; lastSequence: number; clockMapping: { offsetMs: number; uncertaintyMs: number } | null; control: DeliveredControl }
/** Applied Pause/Resume participation. `known:false` from intent until the document's own applied record (never from a
 * native, socket or HTTP echo); `appliedSequence` is that record's frontier, null for the registration's initial state. */
export type DeliveredControl = { supported: false } | { supported: true; paused: boolean; known: boolean; revision: number; commandId: string | null; appliedSequence: number | null };
export interface DeliveredPublication extends DeliveredIdentity { kind: 'publication'; sequence: number; sourceSequence: number; inputKind: 'mouse' | 'keyboard'; observedMs: number; arrivalMs: number; sourceTimeMs: number; eventTimeMs: number | null; uncertaintyMs: number; data: Readonly<Record<string, unknown>> }
export interface DeliveredTerminal extends DeliveredIdentity { kind: 'terminal'; reason: string; lastAcceptedSequence: number; firstMissingSequence: number | null }
/** An applied Pause/Resume edge in the document's own order: a half-open frontier. Publications with a lower sequence
 * precede it, higher ones follow it; the record classifies no input. `sourceSequences` are the per-kind watermarks. */
export interface DeliveredControlApplied extends DeliveredIdentity { kind: 'control'; phase: 'applied'; sequence: number; commandId: string; revision: number; paused: boolean; sourceSequences: { mouse: number; keyboard: number }; sourceTimeMs: number; observedMs: number; arrivalMs: number }
/** Uncertainty published when a command is sent: input after `afterSequence` is unclassified until the matching applied
 * record (exclude it; never backfill). A refusal ends it without changing the applied state. */
export interface DeliveredControlIntent extends DeliveredIdentity { kind: 'control'; phase: 'intent'; afterSequence: number; commandId: string; revision: number; paused: boolean; atMs: number }
export interface DeliveredControlRefused extends DeliveredIdentity { kind: 'control'; phase: 'refused'; afterSequence: number; commandId: string; revision: number; reason: string; atMs: number }
export type DeliveredControlEvent = DeliveredControlApplied | DeliveredControlIntent | DeliveredControlRefused;
/** Five monotonic seconds from intent to the applied record, then observation authority retires (the app keeps running). */
export const DELIVERED_CONTROL_DEADLINE_MS = 5000;
/** The versioned host command (kSetAppliedPause) and the host's result (kPauseApplied). */
export interface AppliedPauseCommand { version: 1; runEpoch: string; documentEpoch: string; sourceEpoch: string; commandId: string; revision: number; baseRevision: number; paused: boolean }
export interface AppliedPauseResult { kind: 'control'; runEpoch: string; phase: 'applied' | 'refused' | 'status'; commandId?: string | null; revision?: number | null; paused?: boolean; documentEpoch?: string | null; sourceEpoch?: string | null; sequence?: number | null; reason?: string; status?: string; applied?: { paused: boolean; revision: number; commandId: string | null } }
export interface DeliveredTimers { set(run: () => void, ms: number): unknown; clear(handle: unknown): void }
export type DeliveredEvent = DeliveredPublication | DeliveredControlEvent | DeliveredTerminal;
export interface DeliveredHandle { readonly startAfterSequence: number; read(): Promise<DeliveredEvent | null>; close(): void }
export interface DeliveredAppInputV1 { readonly version: 1; readonly limits: typeof DELIVERED_INPUT_LIMITS; sources(): { revision: number; sources: DeliveredSource[] }; subscribeSources(listener: (state: { revision: number; sources: DeliveredSource[] }) => void): () => void; observe(identity: Pick<DeliveredIdentity, 'sourceId' | 'sourceEpoch' | 'documentEpoch'>, options?: { signal?: AbortSignal }): DeliveredHandle }
const token = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
const time = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const integer = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
function check(ok: unknown): asserts ok { if (!ok) throw new Error('Invalid delivered-input evidence'); }
function fields(value: any, required: string[], optional: string[] = []) { check(value && Object.getPrototypeOf(value) === Object.prototype && required.every(k => Object.hasOwn(value, k)) && Object.keys(value).every(k => required.includes(k) || optional.includes(k))); }
function validateData(kind: 'mouse' | 'keyboard', data: any) {
  check(data && typeof data === 'object');
  if (data.type === 'focus') { fields(data, ['type', 'focused']); check(typeof data.focused === 'boolean'); return; }
  if (data.type === 'cancel') { fields(data, ['type', 'reason']); check(token(data.reason)); return; }
  if (kind === 'mouse') {
    fields(data, ['type', 'pointerId', 'button', 'buttons', 'modifiers', 'mode', 'x', 'y', 'viewport'], ['wheel']);
    check(['move', 'down', 'up', 'wheel', 'lost-capture'].includes(data.type) && integer(data.pointerId) && Number.isInteger(data.button) && data.button >= -1 && data.button <= 4 && integer(data.buttons) && data.buttons <= 31 && integer(data.modifiers) && data.modifiers <= 31 && data.mode === 'absolute' && Number.isFinite(data.x) && Number.isFinite(data.y));
    fields(data.viewport, ['width', 'height', 'scale', 'generation']); check([data.viewport.width, data.viewport.height, data.viewport.scale].every(n => Number.isFinite(n) && n > 0) && integer(data.viewport.generation));
    if (data.type === 'wheel') { fields(data.wheel, ['x', 'y', 'z', 'unit']); check([data.wheel.x, data.wheel.y, data.wheel.z].every(Number.isFinite) && ['pixel', 'line', 'page'].includes(data.wheel.unit)); } else check(!Object.hasOwn(data, 'wheel'));
  } else if (data.type === 'text') {
    fields(data, ['type', 'transactionId', 'transactionSequence', 'phase', 'route', 'text', 'inputType', 'isComposing']);
    check(integer(data.transactionId) && data.transactionId > 0 && data.transactionSequence === data.transactionId && ['intent', 'character', 'composition', 'commit', 'cancel'].includes(data.phase) && ['native-default', 'committed-edit'].includes(data.route) && typeof data.text === 'string' && Buffer.byteLength(data.text) <= DELIVERED_INPUT_LIMITS.textBytes && token(data.inputType) && typeof data.isComposing === 'boolean');
  } else {
    fields(data, ['type', 'code', 'key', 'location', 'repeat', 'modifiers', 'transactionId']);
    check(['down', 'up'].includes(data.type) && token(data.code) && typeof data.key === 'string' && data.key.length <= 160 && integer(data.location) && data.location <= 3 && typeof data.repeat === 'boolean' && (!data.repeat || data.type === 'down') && integer(data.modifiers) && data.modifiers <= 31 && (data.transactionId === null || integer(data.transactionId) && data.transactionId > 0));
  }
}
function own<T>(value: T): T { const copy = structuredClone(value); const freeze = (v: any) => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } }; freeze(copy); return copy; }
const identity = (s: DeliveredIdentity): DeliveredIdentity => ({ sourceId: s.sourceId, sourceEpoch: s.sourceEpoch, runEpoch: s.runEpoch, documentEpoch: s.documentEpoch, targetId: s.targetId, surfaceId: s.surfaceId });
// Handles follow an internal slot order, so events without a document sequence can keep their place in the stream.
interface RecordEntry { event: DeliveredPublication | DeliveredControlEvent; size: number; slot: number }
class Handle implements DeliveredHandle {
  readonly startAfterSequence: number;
  private sequence: number; private slot: number; private end: DeliveredTerminal | null = null; private closed = false; private waiting: ((value: DeliveredEvent | null) => void) | null = null;
  private stops: (() => void)[] = [];
  private producer: DeliveredProducer; private released: () => void;
  constructor(producer: DeliveredProducer, signals: (AbortSignal | undefined)[], released: () => void) {
    this.producer = producer; this.released = released;
    this.startAfterSequence = this.sequence = producer.descriptor!.lastSequence; this.slot = producer.slot;
    for (const signal of signals) if (signal) { const abort = () => this.terminate('owner-retired'); signal.addEventListener('abort', abort, { once: true }); this.stops.push(() => signal.removeEventListener('abort', abort)); if (signal.aborted) abort(); }
  }
  read(): Promise<DeliveredEvent | null> { if (this.waiting) return Promise.reject(new Error('One observation read may be pending')); const value = this.next(); return value === undefined ? new Promise(resolve => { this.waiting = resolve; }) : Promise.resolve(value); }
  private next(): DeliveredEvent | null | undefined {
    if (this.end) { const e = this.end; this.end = null; return e; }
    if (this.closed) return null;
    const p = this.producer;
    if (p.records[0] && this.slot + 1 < p.records[0].slot) { this.terminate('subscriber-overflow'); return this.next(); }
    const item = p.records.find(r => r.slot === this.slot + 1);
    if (!item) return undefined;
    this.slot = item.slot; if ('sequence' in item.event) this.sequence = item.event.sequence; return own(item.event);
  }
  notify() { if (!this.waiting) return; const value = this.next(); if (value === undefined) return; const resolve = this.waiting; this.waiting = null; resolve(value); }
  terminate(reason: string) { if (this.closed) return; this.end = own({ ...identity(this.producer.descriptor!), kind: 'terminal', reason, lastAcceptedSequence: this.sequence, firstMissingSequence: reason.includes('overflow') ? this.sequence + 1 : null }); this.closed = true; this.released(); for (const stop of this.stops.splice(0)) stop(); this.notify(); }
  close() { this.terminate('owner-retired'); }
}
export interface DeliveredRoute { surfaceId: string; url: string; enabledKinds: string[] }
export interface DeliveredLaunch extends DeliveredRoute { targetId: string; runEpoch: string; origin: string; routes?: DeliveredRoute[] }
export class DeliveredAppInputBroker {
  private producers = new Set<DeliveredProducer>(); private listeners = new Set<(value: ReturnType<DeliveredAppInputBroker['sources']>) => void>(); private handles = 0; private revision = 0; private bytes = 0; private closed = false;
  readonly now: () => number; readonly connect: typeof connectRawObserver; readonly timers: DeliveredTimers;
  constructor(now = () => performance.now(), connect = connectRawObserver, timers: DeliveredTimers = { set: (run, ms) => setTimeout(run, ms), clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) }) { this.now = now; this.connect = connect; this.timers = timers; }
  sources() { return own({ revision: this.revision, sources: [...this.producers].flatMap(p => p.descriptor ? [p.descriptor] : []) }); }
  changed() { this.revision++; for (const listener of this.listeners) try { listener(this.sources()); } catch { /* observers cannot affect the app */ } }
  subscribeSources(listener: (value: ReturnType<DeliveredAppInputBroker['sources']>) => void) {
    check(!this.closed && this.listeners.size < 32); this.listeners.add(listener);
    try { listener(this.sources()); } catch (error) { this.listeners.delete(listener); throw error; }
    return () => { this.listeners.delete(listener); };
  }
  reserve(bytes: number) { if (this.bytes + bytes > DELIVERED_INPUT_LIMITS.aggregateBytes) return false; this.bytes += bytes; return true; }
  free(bytes: number) { this.bytes -= bytes; }
  createProducer(info: DeliveredLaunch) {
    check(!this.closed && this.producers.size < DELIVERED_INPUT_LIMITS.sources && [info.targetId, info.runEpoch, info.surfaceId].every(token));
    const url = new URL(info.url); check(['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && info.url.length <= 8192);
    check(info.enabledKinds.length <= 3 && new Set(info.enabledKinds).size === info.enabledKinds.length && info.enabledKinds.every(k => ['hands', 'mouse', 'keyboard'].includes(k)));
    check(/^http:\/\/127\.0\.0\.1:\d+$/.test(info.origin));
    const routes = info.routes ?? [{ surfaceId: info.surfaceId, url: info.url, enabledKinds: info.enabledKinds }];
    check(routes.length > 0 && routes.length <= 32 && new Set(routes.map(r => r.url)).size === routes.length && routes.some(r => r.url === info.url && r.surfaceId === info.surfaceId));
    for (const route of routes) { const endpoint = new URL(route.url); check(token(route.surfaceId) && route.url.length <= 8192 && ['https:', 'http:'].includes(endpoint.protocol) && !endpoint.username && !endpoint.password && route.enabledKinds.length <= 3 && new Set(route.enabledKinds).size === route.enabledKinds.length && route.enabledKinds.every(k => ['hands', 'mouse', 'keyboard'].includes(k))); }
    const p = new DeliveredProducer(this, own({ ...info, routes })); check(JSON.stringify(p.bootstrap).length <= 30000); this.producers.add(p); return p;
  }
  capability(scope: { signal: AbortSignal }): DeliveredAppInputV1 {
    const guard = () => { if (this.closed || scope.signal.aborted) throw new Error('owner-retired'); };
    return Object.freeze({ version: 1 as const, limits: DELIVERED_INPUT_LIMITS, sources: () => { guard(); return this.sources(); }, subscribeSources: (listener: (value: ReturnType<DeliveredAppInputBroker['sources']>) => void) => {
      guard(); check(this.listeners.size < 32); const wrapped = (value: ReturnType<DeliveredAppInputBroker['sources']>) => { if (!scope.signal.aborted) listener(value); };
      const stop = () => { this.listeners.delete(wrapped); scope.signal.removeEventListener('abort', stop); }; this.listeners.add(wrapped); scope.signal.addEventListener('abort', stop, { once: true }); try { wrapped(this.sources()); } catch (error) { stop(); throw error; } return stop;
    }, observe: (id: Pick<DeliveredIdentity, 'sourceId' | 'sourceEpoch' | 'documentEpoch'>, options: { signal?: AbortSignal } = {}) => {
      guard(); const p = [...this.producers].find(p => p.descriptor?.sourceId === id.sourceId && p.descriptor?.sourceEpoch === id.sourceEpoch && p.descriptor?.documentEpoch === id.documentEpoch);
      check(p?.descriptor?.available && !options.signal?.aborted && this.handles < DELIVERED_INPUT_LIMITS.handles);
      this.handles++; let h: Handle; h = new Handle(p, [scope.signal, options.signal], () => { this.handles--; p.handles.delete(h); }); p.handles.add(h); return h;
    } });
  }
  remove(p: DeliveredProducer) { this.producers.delete(p); this.changed(); }
  close() { this.closed = true; for (const p of [...this.producers]) p.close('broker-retired'); this.listeners.clear(); }
}
export class DeliveredProducer {
  readonly bootstrap: RawObserverBootstrap & { runEpoch: string; routes: DeliveredRoute[] };
  descriptor: DeliveredSource | null = null;
  readonly records: RecordEntry[] = []; readonly handles = new Set<Handle>(); slot = 0;
  private connection: ReturnType<typeof connectRawObserver> | null = null; private wire = 0; private offset: number | null = null; private uncertainty: number | null = null; private retired = false; private kindSequences = { mouse: 0, keyboard: 0 }; private sourceTimes = { mouse: -1, keyboard: -1 }; private observed = -1; private lastTransaction = 0; private openTransactions = new Map<number, string>(); private applied: { paused: boolean; revision: number; commandId: string | null } | null = null;
  private intent: { commandId: string; revision: number; paused: boolean; afterSequence: number; atMs: number; documentEpoch: string; deadline: unknown } | null = null;
  /** Receipts whose run, document, source, command or revision is not current: ignored, only counted. */
  staleReceipts = 0;
  /** Called with each in-band applied record (the authoritative confirmation) and each resolved refusal. */
  onControl: ((event: DeliveredControlApplied | DeliveredControlRefused) => void) | null = null; private generation = 0;
  private broker: DeliveredAppInputBroker; readonly info: DeliveredLaunch;
  constructor(broker: DeliveredAppInputBroker, info: DeliveredLaunch) { this.broker = broker; this.info = info; this.bootstrap = { version: 1, token: randomBytes(32).toString('hex'), epoch: randomBytes(32).toString('hex'), origin: info.origin, runEpoch: info.runEpoch, routes: info.routes! }; }
  attach(receipt: unknown) {
    check(!this.connection && !this.retired); const r = receipt as any; check(r?.version === 1 && typeof r.url === 'string');
    this.connection = this.broker.connect(r.url, this.bootstrap, { packet: bytes => this.packet(bytes), lost: () => this.close('transport-lost'), clock: (p0, h1, h2, p3) => {
      if (![p0, h1, h2, p3].every(time) || p3 < p0 || h2 < h1 || p3 - p0 < h2 - h1) return this.close('clock-invalid');
      const uncertainty = ((p3 - p0) - (h2 - h1)) / 2; if (uncertainty > 50) return;
      const offset = (p0 + p3 - h1 - h2) / 2;
      if (this.offset !== null && Math.abs(offset - this.offset) > uncertainty + this.uncertainty! + .001) return this.close('clock-discontinuity');
      this.offset = offset; this.uncertainty = uncertainty; this.refresh();
    } }, this.broker.now);
  }
  private refresh() { if (this.descriptor) { this.descriptor.clockMapping = this.offset === null ? null : { offsetMs: this.offset, uncertaintyMs: this.uncertainty! }; this.descriptor.available = !!this.descriptor.clockMapping && !this.retired; this.descriptor.reason = this.retired ? this.descriptor.reason : !this.descriptor.clockMapping ? 'clock-unavailable' : ''; this.changed(); } }
  private packet(bytes: Buffer) {
    if (this.retired) return;
    try {
      check(bytes.length >= 80 && bytes.length <= 128 * 1024 && bytes[0] === 25 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0 && time(bytes.readDoubleLE(8)) && bytes.subarray(16, 80).toString() === this.bootstrap.epoch && bytes.readUInt32LE(4) === this.wire + 1); this.wire++;
      const m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(80))); check(m && typeof m === 'object');
      if (m.kind === 'register') {
        fields(m, ['kind', 'documentEpoch', 'documentGeneration', 'sourceEpoch', 'runEpoch', 'surfaceId', 'url', 'clock', 'focused', 'control']); fields(m.clock, ['offsetMs', 'uncertaintyMs']); fields(m.control, ['paused', 'revision', 'commandId']);
        // Revision 0 is only the run's genuine initial state (never paused, no command); any later revision names its command.
        check(typeof m.control.paused === 'boolean' && integer(m.control.revision) && (m.control.revision === 0 ? m.control.commandId === null && m.control.paused === false : token(m.control.commandId) && m.control.commandId.length <= 80));
        const route = this.info.routes!.find(r => r.url === m.url && r.surfaceId === m.surfaceId);
        check(route && integer(m.documentGeneration) && m.documentGeneration > this.generation && typeof m.focused === 'boolean' && token(m.documentEpoch) && token(m.sourceEpoch) && m.runEpoch === this.info.runEpoch && [m.sourceEpoch, m.documentEpoch].every(v => v !== this.bootstrap.token && v !== this.bootstrap.epoch) && Number.isFinite(m.clock.offsetMs) && time(m.clock.uncertaintyMs) && m.clock.uncertaintyMs <= 50);
        this.generation = m.documentGeneration; this.retireDocument('document-replaced'); this.kindSequences = { mouse: 0, keyboard: 0 }; this.sourceTimes = { mouse: -1, keyboard: -1 }; this.observed = -1; this.lastTransaction = 0; this.openTransactions.clear(); this.applied = { ...m.control }; this.clearIntent();
        this.descriptor = { ...identity({ sourceId: randomUUID(), sourceEpoch: m.sourceEpoch, runEpoch: this.info.runEpoch, documentEpoch: m.documentEpoch, targetId: this.info.targetId, surfaceId: route.surfaceId }), captureReady: false, captureStage: 'document-dispatch', supportedKinds: route.enabledKinds.filter((k): k is 'mouse' | 'keyboard' => k === 'mouse' || k === 'keyboard'), documentGeneration: m.documentGeneration, initialState: { known: false }, documentClock: { ...m.clock }, enabledKinds: [...route.enabledKinds], available: false, reason: 'clock-unavailable', focused: m.focused, lastSequence: 0, clockMapping: null, control: { supported: true, ...m.control, known: true, appliedSequence: null } }; this.refresh(); return;
      }
      const d = this.descriptor; check(d && m.documentEpoch === d.documentEpoch);
      if (m.kind === 'terminal') { check(token(m.reason)); if (m.reason === 'document-retired') { this.clearIntent(); this.retireDocument(m.reason); this.descriptor = null; this.changed(); } else this.close(m.reason); return; }
      if (m.kind === 'control') { this.control(m, d, bytes.length); return; }
      fields(m, ['kind', 'documentEpoch', 'sequence', 'sourceSequence', 'inputKind', 'observedMs', 'sourceTimeMs', 'uncertaintyMs', 'data'], ['boundary', 'eventTimeMs']);
      check((m.boundary === undefined || typeof m.boundary === 'boolean') && m.kind === 'publication' && integer(m.sequence) && m.sequence === d.lastSequence + 1 && ['mouse', 'keyboard'].includes(m.inputKind) && d.enabledKinds.includes(m.inputKind));
      const kind = m.inputKind as 'mouse' | 'keyboard'; check(m.sourceSequence === this.kindSequences[kind] + 1 && time(m.observedMs) && time(m.sourceTimeMs) && time(m.uncertaintyMs) && m.uncertaintyMs <= 50);
      check(m.sourceTimeMs >= this.sourceTimes[kind] && m.observedMs >= this.observed && m.sourceTimeMs + d.documentClock.offsetMs <= m.observedMs + m.uncertaintyMs + d.documentClock.uncertaintyMs + 50);
      check(m.eventTimeMs === undefined || m.eventTimeMs === null || time(m.eventTimeMs));
      validateData(kind, m.data);
      if (m.data.type === 'text') {
        // A DOM-ended composition may settle after the next one starts (late native end): an older transaction that is
        // still open may only close; everything else is strictly newer. At most two stay open.
        const data = m.data, closing = ['commit', 'cancel'].includes(data.phase), open = this.openTransactions;
        if (data.transactionId > this.lastTransaction) {
          for (const id of [...open.keys()]) if (id !== this.lastTransaction) open.delete(id);
          this.lastTransaction = data.transactionId; if (!closing) open.set(data.transactionId, data.route);
        } else {
          check(open.get(data.transactionId) === data.route && (data.transactionId === this.lastTransaction || closing));
          if (closing) open.delete(data.transactionId);
        }
      }
      const size = bytes.length; check(size <= (kind === 'mouse' ? 16 * 1024 : DELIVERED_INPUT_LIMITS.eventBytes));
      if (!this.store(size)) return;
      const event: DeliveredPublication = own({ ...identity(d), kind: 'publication', sequence: m.sequence, sourceSequence: m.sourceSequence, inputKind: kind, observedMs: m.observedMs, sourceTimeMs: m.sourceTimeMs, eventTimeMs: m.eventTimeMs ?? null, uncertaintyMs: m.uncertaintyMs, arrivalMs: this.broker.now(), data: m.data });
      this.sourceTimes[kind] = m.sourceTimeMs; this.observed = m.observedMs; this.kindSequences[kind] = m.sourceSequence; d.lastSequence = m.sequence; if (m.data.type === 'focus') d.focused = m.data.focused; this.records.push({ event, size, slot: ++this.slot });
      // Every accepted publication changes the published descriptor (sequence, maybe focus): one coherent revisioned snapshot.
      this.changed(); for (const h of this.handles) h.notify();
    } catch { this.close('invalid-input'); }
  }
  private changed() { const d = this.descriptor; if (d) d.captureReady = this.ready(d); this.broker.changed(); }
  private ready(d: DeliveredSource) {
    return !this.retired && d.available && !!d.clockMapping && !this.intent && d.control.supported && d.control.known && d.supportedKinds.length > 0 && d.enabledKinds.every(k => k === 'hands' || (k === 'mouse' || k === 'keyboard') && d.supportedKinds.includes(k));
  }
  private store(size: number) {
    while (this.records.length >= DELIVERED_INPUT_LIMITS.records || this.records.reduce((n, r) => n + r.size, 0) + size > DELIVERED_INPUT_LIMITS.bytes) { const old = this.records.shift()!; this.broker.free(old.size); }
    if (!this.broker.reserve(size)) { this.close('producer-overflow'); return false; }
    return true;
  }
  // In-band control: an applied edge takes the next document sequence and must carry the exact per-kind watermarks seen
  // so far; a native refusal consumes no sequence or state.
  private control(m: any, d: DeliveredSource, size: number) {
    if (m.phase === 'refused') { fields(m, ['kind', 'documentEpoch', 'phase', 'commandId', 'revision', 'reason']); check(token(m.reason)); this.refused(m); return; }
    fields(m, ['kind', 'documentEpoch', 'sourceEpoch', 'phase', 'sequence', 'commandId', 'revision', 'paused', 'sourceSequences', 'sourceTimeMs', 'observedMs']); fields(m.sourceSequences, ['mouse', 'keyboard']);
    // Only the edge this panel sent may be applied: anything else is not evidence of a command we can fence.
    const intent = this.intent;
    check(m.phase === 'applied' && m.sourceEpoch === d.sourceEpoch && m.sequence === d.lastSequence + 1 && intent && m.commandId === intent.commandId && m.revision === intent.revision && m.paused === intent.paused && this.applied && m.revision === this.applied.revision + 1);
    check(m.sourceSequences.mouse === this.kindSequences.mouse && m.sourceSequences.keyboard === this.kindSequences.keyboard && time(m.sourceTimeMs) && time(m.observedMs) && m.observedMs >= this.observed && size <= 16 * 1024);
    if (!this.store(size)) return;
    const event: DeliveredControlApplied = own({ ...identity(d), kind: 'control', phase: 'applied', sequence: m.sequence, commandId: m.commandId, revision: m.revision, paused: m.paused, sourceSequences: { ...m.sourceSequences }, sourceTimeMs: m.sourceTimeMs, observedMs: m.observedMs, arrivalMs: this.broker.now() });
    this.observed = m.observedMs; d.lastSequence = m.sequence; this.applied = { paused: m.paused, revision: m.revision, commandId: m.commandId }; this.records.push({ event, size, slot: ++this.slot });
    this.clearIntent(); d.control = { supported: true, paused: m.paused, known: true, revision: m.revision, commandId: m.commandId, appliedSequence: m.sequence };
    d.captureBoundary = { phase: 'applied', atMs: m.sourceTimeMs + d.documentClock.offsetMs + (d.clockMapping?.offsetMs ?? 0), afterSequence: m.sequence };
    this.changed(); for (const h of this.handles) h.notify(); this.notifyControl(event);
  }
  private notifyControl(event: DeliveredControlApplied | DeliveredControlRefused) { try { this.onControl?.(event); } catch { /* the host runner cannot affect observation */ } }
  private clearIntent() { if (this.intent) this.broker.timers.clear(this.intent.deadline); this.intent = null; }
  // A handle event without a document sequence keeps its place among publications through its slot.
  private insert(event: DeliveredControlIntent | DeliveredControlRefused) { const size = 512; if (!this.store(size)) return false; this.records.push({ event, size, slot: ++this.slot }); for (const h of this.handles) h.notify(); return true; }
  private refused(m: { commandId: unknown; revision: unknown; reason: string; documentEpoch?: unknown }) {
    const d = this.descriptor, intent = this.intent;
    if (!d || !intent || m.commandId !== intent.commandId || m.revision !== intent.revision) { this.staleReceipts++; return; }
    this.clearIntent(); d.control = { supported: true, ...this.applied!, known: true, appliedSequence: d.control.supported ? d.control.appliedSequence : null };
    d.captureBoundary = { phase: 'refused', atMs: this.broker.now(), afterSequence: d.lastSequence };
    const event: DeliveredControlRefused = own({ ...identity(d), kind: 'control', phase: 'refused', afterSequence: d.lastSequence, commandId: intent.commandId, revision: intent.revision, reason: m.reason, atMs: this.broker.now() });
    if (this.insert(event)) { this.changed(); this.notifyControl(event); }
  }
  /** True while a command is sent and its applied record has not arrived. */
  get uncertain() { return this.intent !== null; }
  /** Records intent and returns the host command. Uncertainty is published now; a newer command is refused meanwhile. */
  command(paused: boolean, commandId: string = randomUUID()): AppliedPauseCommand {
    const d = this.descriptor;
    if (this.retired || !d || !d.control.supported || !this.applied) throw new Error('no-control-source');
    if (this.intent) throw new Error('control-uncertain');
    check(token(commandId) && commandId.length <= 80 && typeof paused === 'boolean');
    const revision = this.applied.revision + 1, atMs = this.broker.now();
    const deadline = this.broker.timers.set(() => { if (this.intent?.commandId === commandId) this.close('control-unconfirmed'); }, DELIVERED_CONTROL_DEADLINE_MS);
    this.intent = { commandId, revision, paused, afterSequence: d.lastSequence, atMs, documentEpoch: d.documentEpoch, deadline };
    d.control = { supported: true, paused, known: false, revision: this.applied.revision, commandId: this.applied.commandId, appliedSequence: d.control.appliedSequence };
    d.captureBoundary = { phase: 'intent', atMs, afterSequence: d.lastSequence };
    const event: DeliveredControlIntent = own({ ...identity(d), kind: 'control', phase: 'intent', afterSequence: d.lastSequence, commandId, revision, paused, atMs });
    this.insert(event); this.changed();
    return { version: 1, runEpoch: this.info.runEpoch, documentEpoch: d.documentEpoch, sourceEpoch: d.sourceEpoch, commandId, revision, baseRevision: revision - 1, paused };
  }
  /** A host result (kPauseApplied or status). Never authoritative for the frontier: an applied result only waits for the
   * in-band record; a refusal of the current intent ends it; anything not current is fenced and counted. */
  receipt(result: AppliedPauseResult) {
    const d = this.descriptor, intent = this.intent;
    if (this.retired || !d || !intent || result.runEpoch !== this.info.runEpoch || result.commandId !== intent.commandId || result.revision !== intent.revision || (result.documentEpoch !== undefined && result.documentEpoch !== null && result.documentEpoch !== intent.documentEpoch)) { this.staleReceipts++; return; }
    if (result.phase === 'refused') this.refused({ commandId: result.commandId, revision: result.revision, reason: token(result.reason) ? result.reason : 'refused' });
    // Applied without an in-band record means observation could not witness the edge: no frontier, so no authority.
    else if (result.phase === 'applied' && (result.sequence === null || result.paused !== intent.paused)) this.close('control-unconfirmed');
  }
  private retireDocument(reason: string) { for (const h of [...this.handles]) h.terminate(reason); for (const r of this.records.splice(0)) this.broker.free(r.size); }
  close(reason = 'source-retired') { if (this.retired) return; this.retired = true; this.clearIntent(); this.retireDocument(reason); this.connection?.close(); if (this.descriptor) { this.descriptor.reason = reason; this.descriptor.available = false; this.descriptor.captureReady = false; } this.broker.remove(this); }
}
