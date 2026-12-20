// Neutral read-only publication broker. No recording, provider lease or playback authority.
import { randomBytes, randomUUID } from 'node:crypto';
import { decodeMessage, type HandsMessage } from '@app/runtime';
import { connectRawObserver, type RawObserverBootstrap } from './raw-hand-socket.ts';
export const RAW_HAND_PUBLICATIONS_VERSION = 1;
export const RAW_HAND_PUBLICATION_LIMITS = Object.freeze({ records: 64, bytes: 8 * 1024 * 1024, eventBytes: 128 * 1024, hands: 255, sources: 32, handles: 8, freshnessMs: 250, uncertaintyMs: 50 });
export const RAW_HAND_PUBLICATION_FORMAT = Object.freeze({ frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms' } as const);
export interface RawSource { owner: string; id: string; runtimeName: string; label?: string; version?: string }
export interface RawIdentity { sourceId: string; sourceEpoch: string; observationEpoch: string; targetId: string; sessionId: string; owner: string; provider: string }
export interface RawSourceDescriptor extends RawIdentity { version: 1; label: string; providerVersion: string; kind: 'app' | 'hands'; eligible: boolean; reason: string; lastSequence: number; captureAgeMs: number | null; uncertaintyMs: number | null; clockMapping: { offsetMs: number; uncertaintyMs: number } | null }
export interface RawPublication extends RawIdentity { version: 1; kind: 'publication'; sequence: number; captureTimeMs: number; publishTimeMs: number; frameSize: number; nativeHands: Uint8Array; frame: HandsMessage }
export interface RawGap extends RawIdentity { version: 1; kind: 'gap'; sequence: number; throughSequence: number; captureTimeMs: number | null; publishTimeMs: number | null; reason: string; joint: number }
export interface RawTerminal extends RawIdentity { version: 1; kind: 'terminal'; reason: string; lastAcceptedSequence: number; firstMissingSequence: number | null; drainComplete: boolean }
export type RawPublicationEvent = RawPublication | RawGap | RawTerminal;
export interface RawObservationHandle {
  readonly startAfterSequence: number;
  read(): Promise<RawPublicationEvent | null>;
  /** Seal this handle at an ordered native publication frontier, or return null if unverified. */
  frontier?(): Promise<number | null>;
  close(): void;
}
export interface RawHandPublicationsV1 { readonly version: 1; readonly limits: typeof RAW_HAND_PUBLICATION_LIMITS; readonly format: typeof RAW_HAND_PUBLICATION_FORMAT; sources(): { revision: number; sources: RawSourceDescriptor[] }; subscribeSources(listener: (state: { revision: number; sources: RawSourceDescriptor[] }) => void): () => void; observe(request: Pick<RawIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options?: { signal?: AbortSignal }): RawObservationHandle }
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const uint = (n: unknown, max = 0xffffffff): n is number => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max;
const text = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
function assert(value: unknown): asserts value { if (!value) throw new Error('Invalid raw hand publication'); }
function nativeHandsValid(bytes: Uint8Array) {
  if (bytes.length % 456 || bytes.length > 255 * 456) return false;
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), ids = new Set<number>();
  for (let at = 0; at < b.length; at += 456) {
    const id = b.readInt32LE(at); if (ids.has(id) || ![-1, 0, 1].includes(b.readInt8(at + 4)) || b[at + 5] & ~1) return false; ids.add(id);
    for (let j = 0; j < 4; j++) if (b[at + 6 + j] > 1) return false;
    for (let j = 0; j < 111; j++) { const v = b.readFloatLE(at + 12 + j * 4); if (!finite(v) || j < 84 && j % 4 === 3 && (v < 0 || v > 1)) return false; }
  }
  return true;
}
function frameFromNative(bytes: Uint8Array, m: { captureTimeMs: number; publishTimeMs: number; trackingHz: number; capabilities: number }, wire: number): HandsMessage {
  assert(nativeHandsValid(bytes));
  const packet = Buffer.alloc(32 + bytes.length); packet[0] = 2; packet[1] = 2; packet.writeUInt32LE(wire, 4); packet.writeDoubleLE(m.publishTimeMs, 8); packet.writeDoubleLE(m.captureTimeMs, 16); packet.writeFloatLE(m.trackingHz, 24); packet[28] = bytes.length / 456; packet[29] = m.capabilities; packet.set(bytes, 32);
  const frame = decodeMessage(Uint8Array.from(packet).buffer); assert(frame?.type === 2); return frame as HandsMessage;
}
/** Checks authoritative native evidence and its decoded convenience representation, without changing either. */
export function validRawHandPublication(value: unknown): value is RawPublication {
  try {
    const p = value as RawPublication; assert(p && p.version === 1 && p.kind === 'publication');
    for (const k of ['sourceId', 'sourceEpoch', 'observationEpoch', 'targetId', 'sessionId', 'owner', 'provider'] as const) assert(text(p[k]));
    assert(uint(p.sequence, Number.MAX_SAFE_INTEGER) && p.sequence > 0 && finite(p.captureTimeMs) && p.captureTimeMs >= 0 && finite(p.publishTimeMs) && p.publishTimeMs >= p.captureTimeMs && uint(p.frameSize) && p.frameSize >= 32);
    assert(p.nativeHands instanceof Uint8Array && nativeHandsValid(p.nativeHands));
    const f = p.frame; assert(f && uint(f.seq) && finite(f.trackingHz) && f.trackingHz >= 0 && f.trackingHz <= 1000 && f.captureTimeMs === p.captureTimeMs && f.hostTimeMs === p.publishTimeMs);
    assert(f.capabilities && ['pinch', 'grab', 'palm'].every(k => typeof f.capabilities[k as keyof typeof f.capabilities] === 'boolean'));
    const mask = +f.capabilities.pinch | +f.capabilities.grab << 1 | +f.capabilities.palm << 2;
    const expected = frameFromNative(p.nativeHands, { captureTimeMs: p.captureTimeMs, publishTimeMs: p.publishTimeMs, trackingHz: f.trackingHz, capabilities: mask }, f.seq);
    // Object.is preserves native signed zero, unlike JSON equality.
    const equal = (a: unknown, b: unknown): boolean => Object.is(a, b) || !!a && !!b && typeof a === 'object' && typeof b === 'object' && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
    return equal(f, expected);
  } catch { return false; }
}
interface Parsed { wire: number; source?: number; meta: Record<string, any>; native: Uint8Array }
function parse(bytes: Buffer, epoch: string): Parsed {
  assert(bytes.length >= 84 && bytes.length <= 128 * 1024 && bytes[0] === 24 && bytes[1] === 1 && bytes.readUInt16LE(2) === 0 && finite(bytes.readDoubleLE(8)) && bytes.readDoubleLE(8) >= 0 && bytes.subarray(16, 80).toString() === epoch);
  const wire = bytes.readUInt32LE(4), length = bytes.readUInt32LE(80); assert(wire > 0 && length <= 16384 && 84 + length <= bytes.length);
  const m = JSON.parse(bytes.subarray(84, 84 + length).toString()); assert(m && m.version === 1 && ['publication', 'gap', 'terminal', 'frontier'].includes(m.kind));
  const native = Uint8Array.from(bytes.subarray(84 + length));
  if (m.kind === 'terminal' || m.kind === 'frontier') {
    assert(native.length === 0 && Array.isArray(m.lastSequences) && m.lastSequences.length <= 32 && m.lastSequences.every((s: unknown) => uint(s)));
    if (m.kind === 'terminal') assert(text(m.reason) && typeof m.drainComplete === 'boolean');
    else assert(uint(m.request) && m.request > 0);
  }
  else {
    assert(uint(m.source, 31) && uint(m.sequence) && m.sequence > 0);
    if (m.kind === 'gap') assert(native.length === 0 && text(m.reason) && uint(m.throughSequence) && m.throughSequence >= m.sequence && Number.isInteger(m.joint) && m.joint >= -1 && m.joint <= 20 && (m.captureTimeMs === null || finite(m.captureTimeMs) && m.captureTimeMs >= 0) && (m.publishTimeMs === null || finite(m.publishTimeMs) && m.publishTimeMs >= 0));
    else assert(uint(m.count, 255) && native.length === 456 * m.count && uint(m.frameSize) && m.frameSize >= 32 && uint(m.capabilities, 7) && finite(m.trackingHz) && m.trackingHz >= 0 && m.trackingHz <= 1000 && finite(m.captureTimeMs) && m.captureTimeMs >= 0 && finite(m.publishTimeMs) && m.publishTimeMs >= m.captureTimeMs && nativeHandsValid(native));
  }
  return { wire, source: m.source, meta: m, native };
}
interface SourceState { descriptor: RawSourceDescriptor; sequence: number; capture: number; published: number; intact: boolean; running: boolean; supported: boolean; retired: boolean; offset: number | null; uncertainty: number | null; records: { index: number; event: RawPublicationEvent; bytes: number }[]; next: number; terminal: RawTerminal | null; group: { records: { source: SourceState; index: number; bytes: number }[]; bytes: number }; handles: Set<Handle>; frontier?: () => Promise<number | null> }
class Handle implements RawObservationHandle {
  readonly startAfterSequence: number;
  private cursor: number; private pending: ((event: RawPublicationEvent | null) => void) | null = null; private terminal: RawTerminal | null = null; private closed = false;
  private cleanups: (() => void)[] = [];
  private sealedThrough: number | null = null;
  readonly frontier?: () => Promise<number | null>;
  constructor(privateSource: SourceState, release: () => void, signals: (AbortSignal | undefined)[]) {
    this.source = privateSource; this.release = release; this.cursor = privateSource.next; this.startAfterSequence = privateSource.sequence; this.lastSequence = this.startAfterSequence;
    const request = privateSource.frontier;
    if (request) this.frontier = async () => {
      if (this.closed || this.sealedThrough !== null) return null;
      const through = await request();
      if (this.closed || through === null) return null;
      this.sealedThrough = through; this.notify(); return through;
    };
    for (const signal of signals) if (signal) { const abort = () => this.end('owner-retired'); signal.addEventListener('abort', abort, { once: true }); this.cleanups.push(() => signal.removeEventListener('abort', abort)); if (signal.aborted) abort(); }
  }
  private source: SourceState; private release: () => void;
  private lastSequence = 0;
  read(): Promise<RawPublicationEvent | null> { if (this.pending) return Promise.reject(new Error('Only one raw observation read may be pending')); const value = this.take(); if (value !== undefined) return Promise.resolve(value); return new Promise(resolve => { this.pending = resolve; }); }
  private take(): RawPublicationEvent | null | undefined {
    if (this.terminal) { const value = this.terminal; this.terminal = null; this.finish(); return structuredClone(value); }
    if (this.closed) return null;
    if (this.sealedThrough !== null && this.lastSequence >= this.sealedThrough) { this.finish(); return null; }
    const oldest = this.source.records[0]?.index ?? this.source.next;
    if (this.cursor < oldest) { this.end('subscriber-overflow'); return this.take(); }
    const record = this.source.records.find(r => r.index === this.cursor);
    if (!record) {
      if (this.source.terminal) { const event = structuredClone(this.source.terminal); this.finish(); return event; }
      return undefined;
    }
    this.cursor++; const event = structuredClone(record.event);
    if (event.kind === 'terminal') this.finish(); else this.lastSequence = event.kind === 'gap' ? event.throughSequence : event.sequence;
    return event;
  }
  notify() { if (!this.pending) return; const value = this.take(); if (value === undefined) return; const resolve = this.pending; this.pending = null; resolve(value); }
  end(reason: string) { if (this.closed || this.terminal) return; this.terminal = { ...terminal(this.source, reason, false), lastAcceptedSequence: this.lastSequence, firstMissingSequence: reason === 'subscriber-overflow' ? this.lastSequence + 1 : null }; this.finish(); this.notify(); }
  private finish() { if (this.closed) return; this.closed = true; this.source.handles.delete(this); this.release(); for (const stop of this.cleanups.splice(0)) stop(); }
  close() { this.end('owner-retired'); this.finish(); const resolve = this.pending; this.pending = null; resolve?.(null); }
}
const identity = (s: SourceState): RawIdentity => { const { sourceId, sourceEpoch, observationEpoch, targetId, sessionId, owner, provider } = s.descriptor; return { sourceId, sourceEpoch, observationEpoch, targetId, sessionId, owner, provider }; };
const terminal = (s: SourceState, reason: string, drainComplete: boolean, missing: number | null = null): RawTerminal => ({ ...identity(s), version: 1, kind: 'terminal', reason, lastAcceptedSequence: s.sequence, firstMissingSequence: missing, drainComplete });
export class RawHandPublicationBroker {
  private active = new Map<string, SourceState>(); private producers = new Set<RawProducer>(); private listeners = new Set<(state: { revision: number; sources: RawSourceDescriptor[] }) => void>(); private handles = 0; private revision = 0; private queued = false; private closed = false;
  private timer: ReturnType<typeof setInterval>;
  readonly now: () => number;
  readonly connect: typeof connectRawObserver;
  constructor(now = () => performance.now(), connect = connectRawObserver) { this.now = now; this.connect = connect; this.timer = setInterval(() => this.expire(), 25); this.timer.unref(); }
  sources() { return { revision: this.revision, sources: [...this.active.values()].map(s => this.describe(s)) }; }
  private describe(s: SourceState) {
    const d = structuredClone(s.descriptor), age = s.offset === null || !s.intact ? null : this.now() - (s.capture + s.offset);
    d.captureAgeMs = age; d.uncertaintyMs = s.uncertainty; d.lastSequence = s.sequence;
    d.clockMapping = s.offset === null || s.uncertainty === null ? null : { offsetMs: s.offset, uncertaintyMs: s.uncertainty };
    d.reason = s.retired ? d.reason : !s.running ? 'no-running-source' : !s.supported ? 'runtime-unsupported' : !s.intact ? 'waiting-for-data' : s.offset === null || s.uncertainty === null || s.uncertainty > 50 ? 'clock-unavailable' : age! > 250 || age! < -(s.uncertainty + 50) ? 'stale-data' : '';
    d.eligible = !d.reason; return d;
  }
  expire() { let changed = false; for (const s of this.active.values()) { const d = this.describe(s); if (d.eligible !== s.descriptor.eligible || d.reason !== s.descriptor.reason) { s.descriptor.eligible = d.eligible; s.descriptor.reason = d.reason; changed = true; } } if (changed) this.changed(); }
  private changed() { this.revision++; if (this.queued) return; this.queued = true; queueMicrotask(() => { this.queued = false; for (const listener of this.listeners) { try { listener(this.sources()); } catch { /* trusted plugin errors do not affect acquisition */ } } }); }
  subscribeSources(listener: (state: { revision: number; sources: RawSourceDescriptor[] }) => void) { if (this.closed) return () => {}; if (this.listeners.size >= 32) throw new Error('Raw source listener limit'); this.listeners.add(listener); queueMicrotask(() => { if (this.listeners.has(listener)) { try { listener(this.sources()); } catch {} } }); return () => { this.listeners.delete(listener); }; }
  createProducer(info: { targetId: string; sessionId: string; kind: 'app' | 'hands'; origin: string; sources: RawSource[] }): RawProducer {
    if (this.closed || this.producers.size >= 2 || !info.sources.length || info.sources.length > 32 || this.active.size + info.sources.length > 32) throw new Error('Raw source limit');
    for (const source of info.sources) for (const v of [source.owner, source.id, source.runtimeName]) assert(text(v));
    const producer = new RawProducer(this, info); this.producers.add(producer); return producer;
  }
  register(s: SourceState) { this.active.set(s.descriptor.sourceId, s); this.changed(); }
  remove(p: RawProducer, sources: SourceState[]) { this.producers.delete(p); for (const s of sources) this.active.delete(s.descriptor.sourceId); this.changed(); }
  append(s: SourceState, event: RawPublicationEvent) {
    if (event.kind === 'terminal') s.terminal = event; // Independent control latch, never evicts accepted poses.
    else {
      const bytes = event.kind === 'publication' ? event.nativeHands.length + event.frame.hands.length * 111 * 8 + 4096 : 1024;
      const index = s.next++; s.records.push({ index, event, bytes }); s.group.records.push({ source: s, index, bytes }); s.group.bytes += bytes;
      while (s.group.records.length > 64 || s.group.bytes > 8 * 1024 * 1024) {
        const old = s.group.records.shift()!; s.group.bytes -= old.bytes; old.source.records.shift();
      }
    }
    for (const h of s.handles) h.notify(); this.changed(); this.expire();
  }
  observe(request: Pick<RawIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options: { signal?: AbortSignal } = {}, ownerSignal?: AbortSignal): RawObservationHandle {
    const s = this.active.get(request.sourceId);
    if (this.closed || options.signal?.aborted || ownerSignal?.aborted || !s || s.descriptor.sourceEpoch !== request.sourceEpoch || s.descriptor.observationEpoch !== request.observationEpoch) throw new Error('source-retired');
    const d = this.describe(s); if (!d.eligible) throw new Error(d.reason);
    if (this.handles >= 8) throw new Error('Raw observation handle limit');
    this.handles++; const handle = new Handle(s, () => { this.handles--; }, [options.signal, ownerSignal]); s.handles.add(handle); return handle;
  }
  capability(scope: { owner: string; workspace: string; signal: AbortSignal }): RawHandPublicationsV1 {
    const { owner, workspace, signal } = scope;
    assert(text(owner) && typeof workspace === 'string' && workspace.length > 0);
    const guard = () => { if (signal.aborted || this.closed) throw new Error('owner-retired'); };
    return Object.freeze({ version: 1 as const, limits: RAW_HAND_PUBLICATION_LIMITS, format: RAW_HAND_PUBLICATION_FORMAT,
      sources: () => { guard(); return this.sources(); },
      subscribeSources: (listener: (state: { revision: number; sources: RawSourceDescriptor[] }) => void) => {
        guard(); const stop = this.subscribeSources(state => { if (!signal.aborted) listener(state); });
        const dispose = () => { stop(); signal.removeEventListener('abort', dispose); };
        signal.addEventListener('abort', dispose, { once: true }); return dispose;
      },
      observe: (request: Pick<RawIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options?: { signal?: AbortSignal }) => { guard(); return this.observe(request, options, signal); },
    });
  }
  close() { if (this.closed) return; this.closed = true; clearInterval(this.timer); for (const p of [...this.producers]) p.close('source-retired'); this.listeners.clear(); }
}
export class RawProducer {
  readonly bootstrap: RawObserverBootstrap;
  private sources: SourceState[]; private connection: ReturnType<typeof connectRawObserver> | null = null; private closed = false; private attached = false; private wire = 0; private clockOffset: number | null = null;
  private broker: RawHandPublicationBroker;
  private frontierSerial = 0;
  private pendingFrontier: { id: number; finish: (sequences: number[] | null) => void } | null = null;
  private info: { targetId: string; sessionId: string; kind: 'app' | 'hands'; origin: string; sources: RawSource[] };
  constructor(broker: RawHandPublicationBroker, info: { targetId: string; sessionId: string; kind: 'app' | 'hands'; origin: string; sources: RawSource[] }) {
    this.broker = broker; this.info = info;
    const epoch = randomBytes(32).toString('hex'); this.bootstrap = { version: 1, token: randomBytes(32).toString('hex'), epoch, origin: info.origin };
    const group: SourceState['group'] = { records: [], bytes: 0 };
    this.sources = info.sources.map(source => {
      for (const v of [source.owner, source.id, source.runtimeName]) assert(text(v));
      const s: SourceState = { descriptor: { version: 1, sourceId: randomUUID(), sourceEpoch: epoch, observationEpoch: epoch, targetId: info.targetId, sessionId: info.sessionId, owner: source.owner, provider: source.id, label: source.label ?? source.id, providerVersion: source.version ?? '', kind: info.kind, eligible: false, reason: 'runtime-unsupported', lastSequence: 0, captureAgeMs: null, uncertaintyMs: null, clockMapping: null }, sequence: 0, capture: -1, published: -1, intact: false, running: false, supported: false, retired: false, offset: null, uncertainty: null, records: [], next: 0, terminal: null, group, handles: new Set() };
      broker.register(s); return s;
    });
  }
  running() { if (this.closed) return; for (const s of this.sources) s.running = true; this.broker.expire(); }
  attach(receipt: unknown) {
    if (this.closed || this.attached) return;
    const r = receipt as { version: number; url: string; sources: string[]; frontiers?: number };
    try {
      assert(r && r.version === 1 && Array.isArray(r.sources) && r.sources.length === this.info.sources.length && r.sources.every((v, i) => v === this.info.sources[i].runtimeName));
      this.attached = true;
      this.connection = this.broker.connect(r.url, this.bootstrap, { packet: bytes => this.accept(bytes), lost: () => this.close('transport-lost'), clock: (p0, h1, h2, p3) => this.clock(p0, h1, h2, p3) }, this.broker.now);
      for (const [i, s] of this.sources.entries()) {
        s.supported = true;
        if (r.frontiers === 1 && this.connection.requestFrontier) s.frontier = () => this.requestFrontier(i);
      }
      this.broker.expire();
    } catch { this.close('runtime-unsupported'); }
  }
  private requestFrontier(index: number): Promise<number | null> {
    if (this.closed || this.pendingFrontier || this.frontierSerial >= 0xffffffff) return Promise.resolve(null);
    const id = ++this.frontierSerial;
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), 750); timer.unref();
      // A late receipt can settle the wire slot but must never certify a later request.
      this.pendingFrontier = { id, finish: sequences => { clearTimeout(timer); resolve(sequences?.[index] ?? null); } };
      if (!this.connection?.requestFrontier?.(id)) this.finishFrontier(null);
    });
  }
  private finishFrontier(sequences: number[] | null) {
    const pending = this.pendingFrontier; this.pendingFrontier = null; pending?.finish(sequences);
  }
  clock(p0: number, h1: number, h2: number, p3: number) {
    assert([p0, h1, h2, p3].every(finite) && p0 >= 0 && h1 >= 0 && h2 >= h1 && p3 >= p0);
    const uncertainty = ((p3 - p0) - (h2 - h1)) / 2; assert(uncertainty >= -0.5);
    if (uncertainty > 50) return;
    const offset = ((p0 - h1) + (p3 - h2)) / 2;
    if (this.clockOffset !== null && Math.abs(offset - this.clockOffset) > 100) { this.close('clock-invalid'); return; }
    this.clockOffset = offset;
    for (const s of this.sources) if (s.uncertainty === null || uncertainty <= s.uncertainty) { s.offset = offset; s.uncertainty = Math.max(0, uncertainty); }
    this.broker.expire();
  }
  accept(bytes: Buffer) {
    if (this.closed) throw new Error('source-retired');
    const { wire, source, meta: m, native } = parse(bytes, this.bootstrap.epoch); assert(wire === this.wire + 1); this.wire = wire;
    if (m.kind === 'frontier' || m.kind === 'terminal') {
      assert(m.lastSequences.length === this.sources.length && m.lastSequences.every((n: number, i: number) => n === this.sources[i].sequence));
      if (m.kind === 'frontier') {
        assert(this.pendingFrontier?.id === m.request); this.finishFrontier(m.lastSequences); return;
      }
      for (let i = 0; i < this.sources.length; i++) this.retire(this.sources[i], m.reason, m.drainComplete, m.missingSource === i && uint(m.firstMissingSequence) ? m.firstMissingSequence : null);
      this.finish(); return;
    }
    const s = this.sources[source!]; assert(s && !s.retired && m.sequence === s.sequence + 1);
    if (m.kind === 'gap') {
      s.sequence = m.throughSequence; s.intact = false;
      this.broker.append(s, { ...identity(s), version: 1, kind: 'gap', sequence: m.sequence, throughSequence: m.throughSequence, captureTimeMs: m.captureTimeMs, publishTimeMs: m.publishTimeMs, reason: m.reason, joint: m.joint }); return;
    }
    if (m.captureTimeMs < s.capture || m.publishTimeMs < s.published) { this.close('clock-invalid'); return; }
    const frame = frameFromNative(native, m as any, wire);
    const event: RawPublication = { ...identity(s), version: 1, kind: 'publication', sequence: m.sequence, captureTimeMs: m.captureTimeMs, publishTimeMs: m.publishTimeMs, frameSize: m.frameSize, nativeHands: native, frame };
    assert(validRawHandPublication(event)); s.sequence = m.sequence; s.capture = m.captureTimeMs; s.published = m.publishTimeMs; s.intact = true;
    this.broker.append(s, event);
  }
  private retire(s: SourceState, reason: string, complete: boolean, missing: number | null = null) { if (s.retired) return; s.retired = true; s.running = false; s.descriptor.reason = reason; this.broker.append(s, terminal(s, reason, complete, missing)); }
  close(reason = 'source-retired') { if (this.closed) return; for (const s of this.sources) this.retire(s, reason, false); this.finish(); }
  private finish() { if (this.closed) return; this.closed = true; this.finishFrontier(null); this.connection?.close(); this.broker.remove(this, this.sources); }
}
