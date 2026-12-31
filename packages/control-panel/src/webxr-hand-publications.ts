// Read-only broker for the hand joints a Browser or Headset page reports from its WebXR session. It has no provider
// lease, no replay authority and no device: a source exists only while the run's own page reports, and a Recorder take reads
// what that page sent, in the page's clock, with joint validity and gaps kept as they arrived.
import { HttpError } from './http.ts';

export const WEBXR_HAND_PUBLICATIONS_VERSION = 1;
export const WEBXR_HAND_LIMITS = Object.freeze({ records: 256, bytes: 4 * 1024 * 1024, sources: 4, handles: 2, items: 64, freshnessMs: 1500, staleEndMs: 3000, verifiedMs: 5000, uncertaintyMs: 50, clockWindowMs: 20000, joints: 21 });
export const WEBXR_HAND_FORMAT = Object.freeze({ frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', clockDomain: 'webxr-page-performance-now-ms', processing: 'webxr-joint-poses', confidence: 'none' } as const);

export interface WebXrScope { targetId: string; sessionId: string; platform: 'browser' | 'headset' }
export interface WebXrIdentity { sourceId: string; sourceEpoch: string; observationEpoch: string; targetId: string; sessionId: string; owner: string; provider: string }
export interface WebXrSourceDescriptor extends WebXrIdentity {
  version: 1; kind: 'app'; platform: 'browser' | 'headset'; label: string; eligible: boolean; reason: string; lastSequence: number;
  captureAgeMs: number | null; uncertaintyMs: number | null; clockMapping: { offsetMs: number; uncertaintyMs: number } | null;
}
export interface WebXrJoint { valid: boolean; position: [number, number, number] | null; radius?: number; emulated?: boolean }
export interface WebXrHand { handedness: 'left' | 'right'; joints: WebXrJoint[] }
export interface WebXrPublication extends WebXrIdentity { version: 1; kind: 'publication'; sequence: number; captureTimeMs: number; frameEpoch: number; hands: WebXrHand[] }
export interface WebXrGap extends WebXrIdentity { version: 1; kind: 'gap'; sequence: number; throughSequence: number; /** The last sample's capture time: the loss began at or after it. Null when no sample came before. */ captureTimeMs: number | null; reason: string }
export interface WebXrTerminal extends WebXrIdentity { version: 1; kind: 'terminal'; reason: string; lastAcceptedSequence: number; firstMissingSequence: number | null; drainComplete: boolean }
export type WebXrEvent = WebXrPublication | WebXrGap | WebXrTerminal;
export interface WebXrObservationHandle { readonly startAfterSequence: number; read(): Promise<WebXrEvent | null>; close(): void }
export interface WebXrHandPublicationsV1 {
  readonly version: 1;
  readonly limits: typeof WEBXR_HAND_LIMITS;
  readonly format: typeof WEBXR_HAND_FORMAT;
  sources(): { revision: number; sources: WebXrSourceDescriptor[] };
  subscribeSources(listener: (state: { revision: number; sources: WebXrSourceDescriptor[] }) => void): () => void;
  observe(request: Pick<WebXrIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options?: { signal?: AbortSignal }): WebXrObservationHandle;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const uint = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const STREAM_ID = /^[a-f0-9-]{36}$/;
const bad = (): never => { throw new HttpError(400, 'Invalid WebXR hand report'); };
const demand = (ok: unknown): void => { if (!ok) bad(); };

function joint(value: unknown): WebXrJoint {
  const j = value as WebXrJoint;
  demand(j && typeof j === 'object' && typeof j.valid === 'boolean');
  const keys = Object.keys(j);
  demand(keys.every(k => ['valid', 'position', 'radius', 'emulated'].includes(k)));
  if (j.valid) demand(Array.isArray(j.position) && j.position.length === 3 && j.position.every(finite)); else demand(j.position === null);
  demand(j.radius === undefined || finite(j.radius) && j.radius >= 0);
  demand(j.emulated === undefined || typeof j.emulated === 'boolean');
  return j;
}
function hand(value: unknown): WebXrHand {
  const h = value as WebXrHand;
  demand(h && typeof h === 'object' && (h.handedness === 'left' || h.handedness === 'right') && Array.isArray(h.joints) && h.joints.length === WEBXR_HAND_LIMITS.joints);
  h.joints.forEach(joint);
  return h;
}

interface Latest { sequence: number; captureTimeMs: number; hands: number; complete: number }
interface Report {
  stream: string; handsEnabled: boolean; sessionActive: boolean; latest: Latest | null; verifiedMs: number | null;
  clock?: { sentMs: number; receivedMs: number; panelMs: number }; items: unknown[];
}
function parse(body: unknown): Report {
  const r = body as Record<string, unknown>;
  demand(r && typeof r === 'object' && !Array.isArray(r) && r.version === 1 && Object.keys(r).every(k => ['version', 'stream', 'handsEnabled', 'sessionActive', 'latest', 'verifiedMs', 'clock', 'items'].includes(k)));
  demand(typeof r.stream === 'string' && STREAM_ID.test(r.stream) && typeof r.handsEnabled === 'boolean' && typeof r.sessionActive === 'boolean');
  demand(r.verifiedMs === null || finite(r.verifiedMs) && r.verifiedMs >= 0);
  const latest = r.latest as Latest | null;
  demand(latest === null || latest && typeof latest === 'object' && uint(latest.sequence) && finite(latest.captureTimeMs) && latest.captureTimeMs >= 0 && uint(latest.hands) && latest.hands <= 2 && uint(latest.complete) && latest.complete <= latest.hands);
  const clock = r.clock as Report['clock'];
  demand(clock === undefined || clock && typeof clock === 'object' && finite(clock.sentMs) && finite(clock.receivedMs) && finite(clock.panelMs) && clock.receivedMs >= clock.sentMs);
  demand(Array.isArray(r.items) && r.items.length <= WEBXR_HAND_LIMITS.items);
  return { stream: r.stream as string, handsEnabled: r.handsEnabled as boolean, sessionActive: r.sessionActive as boolean, latest, verifiedMs: r.verifiedMs as number | null, ...(clock ? { clock } : {}), items: r.items as unknown[] };
}

interface State {
  descriptor: WebXrSourceDescriptor; handsEnabled: boolean; sessionActive: boolean; latest: Latest | null; verifiedMs: number | null;
  clock: { offsetMs: number; uncertaintyMs: number; at: number } | null; reportedAt: number; sequence: number; lastCaptureMs: number | null; expected: number | null;
  records: { index: number; event: WebXrPublication | WebXrGap; bytes: number }[]; bytes: number; next: number; handles: Set<Handle>; terminal: WebXrTerminal | null;
}
const identity = (s: State): WebXrIdentity => { const { sourceId, sourceEpoch, observationEpoch, targetId, sessionId, owner, provider } = s.descriptor; return { sourceId, sourceEpoch, observationEpoch, targetId, sessionId, owner, provider }; };
const terminalOf = (s: State, reason: string, missing: number | null = null): WebXrTerminal => ({ ...identity(s), version: 1, kind: 'terminal', reason, lastAcceptedSequence: s.sequence, firstMissingSequence: missing, drainComplete: false });

class Handle implements WebXrObservationHandle {
  readonly startAfterSequence: number;
  private cursor: number; private pending: ((event: WebXrEvent | null) => void) | null = null; private ended: WebXrTerminal | null = null; private closed = false;
  private lastSequence: number; private cleanups: (() => void)[] = [];
  private readonly state: State; private readonly release: () => void;
  constructor(state: State, release: () => void, signal?: AbortSignal) {
    this.state = state; this.release = release;
    this.cursor = state.next; this.startAfterSequence = state.sequence; this.lastSequence = state.sequence;
    if (signal) { const abort = () => this.end('owner-retired'); signal.addEventListener('abort', abort, { once: true }); this.cleanups.push(() => signal.removeEventListener('abort', abort)); if (signal.aborted) abort(); }
  }
  read(): Promise<WebXrEvent | null> {
    if (this.pending) return Promise.reject(new Error('Only one WebXR observation read may be pending'));
    const value = this.take();
    return value !== undefined ? Promise.resolve(value) : new Promise(resolve => { this.pending = resolve; });
  }
  private take(): WebXrEvent | null | undefined {
    if (this.closed) return null;
    const oldest = this.state.records[0]?.index ?? this.state.next;
    if (this.cursor < oldest) { this.end('subscriber-overflow', this.lastSequence + 1); return this.take(); }
    const record = this.state.records.find(r => r.index === this.cursor);
    if (!record) {
      if (this.ended) { const value = this.ended; this.ended = null; this.finish(); return structuredClone(value); }
      if (this.state.terminal) { const event = structuredClone(this.state.terminal); this.finish(); return event; }
      return undefined;
    }
    this.cursor++;
    this.lastSequence = record.event.kind === 'gap' ? record.event.throughSequence : record.event.sequence;
    return structuredClone(record.event);
  }
  notify(): void { if (!this.pending) return; const value = this.take(); if (value === undefined) return; const resolve = this.pending; this.pending = null; resolve(value); }
  end(reason: string, missing: number | null = null): void {
    if (this.closed || this.ended) return;
    this.ended = terminalOf(this.state, reason, missing);
    this.notify();
  }
  private finish(): void { if (this.closed) return; this.closed = true; this.state.handles.delete(this); this.release(); for (const stop of this.cleanups.splice(0)) stop(); }
  close(): void { const resolve = this.pending; this.pending = null; this.ended = null; this.finish(); resolve?.(null); }
}

export class WebXrHandBroker {
  private active = new Map<string, State>();
  private listeners = new Set<(state: { revision: number; sources: WebXrSourceDescriptor[] }) => void>();
  private revision = 0; private queued = false; private closed = false; private handles = 0;
  private timer: ReturnType<typeof setInterval>;
  private readonly now: () => number;
  private readonly live: (scope: Pick<WebXrScope, 'targetId' | 'sessionId'>) => boolean;
  constructor(now: () => number = () => performance.now(), live: (scope: Pick<WebXrScope, 'targetId' | 'sessionId'>) => boolean = () => true) {
    this.now = now; this.live = live;
    this.timer = setInterval(() => this.expire(), 50); this.timer.unref();
  }

  sources(): { revision: number; sources: WebXrSourceDescriptor[] } { return { revision: this.revision, sources: [...this.active.values()].map(s => this.describe(s)) }; }

  private describe(s: State): WebXrSourceDescriptor {
    const d = structuredClone(s.descriptor), now = this.now(), offset = s.clock?.offsetMs ?? null;
    const age = offset === null || !s.latest ? null : now - (s.latest.captureTimeMs + offset);
    d.captureAgeMs = age; d.uncertaintyMs = s.clock?.uncertaintyMs ?? null; d.lastSequence = s.sequence;
    d.clockMapping = s.clock ? { offsetMs: s.clock.offsetMs, uncertaintyMs: s.clock.uncertaintyMs } : null;
    const L = WEBXR_HAND_LIMITS;
    d.reason = !this.live(s.descriptor) ? 'no-running-source'
      : !s.handsEnabled ? 'hands-disabled'
      : !s.sessionActive ? 'xr-session-inactive'
      : now - s.reportedAt > L.freshnessMs ? 'stale-data'
      : !s.clock || s.clock.uncertaintyMs > L.uncertaintyMs ? 'clock-unavailable'
      : s.verifiedMs === null || now - (s.verifiedMs + s.clock.offsetMs) > L.verifiedMs ? 'no-joint-stream'
      : age === null || age > L.freshnessMs || age < -(s.clock.uncertaintyMs + L.uncertaintyMs) ? 'stale-data' : '';
    d.eligible = !d.reason;
    return d;
  }

  expire(): void {
    let changed = false;
    for (const [key, s] of this.active) {
      const now = this.now(), idle = now - s.reportedAt;
      if (!this.live(s.descriptor) || idle > 10_000) { this.retire(key, s, 'target-ended'); changed = true; continue; }
      if (s.handles.size && idle > WEBXR_HAND_LIMITS.staleEndMs) for (const h of s.handles) h.end('source-stale');
      const d = this.describe(s);
      if (d.eligible !== s.descriptor.eligible || d.reason !== s.descriptor.reason) { s.descriptor.eligible = d.eligible; s.descriptor.reason = d.reason; changed = true; }
    }
    if (changed) this.changed();
  }
  private retire(key: string, s: State, reason: string): void {
    s.terminal = terminalOf(s, reason);
    for (const h of [...s.handles]) h.notify();
    this.active.delete(key);
  }
  private changed(): void {
    this.revision++;
    if (this.queued) return; this.queued = true;
    queueMicrotask(() => { this.queued = false; for (const listener of this.listeners) { try { listener(this.sources()); } catch { /* a plugin's error never affects the page's report */ } } });
  }
  subscribeSources(listener: (state: { revision: number; sources: WebXrSourceDescriptor[] }) => void): () => void {
    if (this.closed) return () => {};
    if (this.listeners.size >= 32) throw new Error('WebXR source listener limit');
    this.listeners.add(listener);
    queueMicrotask(() => { if (this.listeners.has(listener)) { try { listener(this.sources()); } catch { /* see changed() */ } } });
    return () => { this.listeners.delete(listener); };
  }

  /** One page report for a run's own scope. The answer says whether a take is open, so the page sends samples only then. */
  report(scope: WebXrScope, body: unknown): { record: boolean; panelNowMs: number } {
    if (this.closed) throw new HttpError(503, 'WebXR hand reports are shutting down');
    const r = parse(body), key = `${scope.targetId}\u0000${scope.sessionId}`, now = this.now();
    let s = this.active.get(key);
    if (s && s.descriptor.observationEpoch !== r.stream) { this.retire(key, s, 'source-retired'); s = undefined; }
    if (!s) {
      if (this.active.size >= WEBXR_HAND_LIMITS.sources) throw new HttpError(429, 'WebXR hand source limit');
      s = { descriptor: { version: 1, kind: 'app', sourceId: 'webxr-hands', sourceEpoch: scope.sessionId, observationEpoch: r.stream, targetId: scope.targetId, sessionId: scope.sessionId, owner: 'core', provider: 'webxr',
        platform: scope.platform, label: scope.platform === 'headset' ? 'Headset WebXR hands' : 'Browser WebXR hands', eligible: false, reason: 'no-joint-stream', lastSequence: 0, captureAgeMs: null, uncertaintyMs: null, clockMapping: null },
        handsEnabled: false, sessionActive: false, latest: null, verifiedMs: null, clock: null, reportedAt: now, sequence: 0, lastCaptureMs: null, expected: null, records: [], bytes: 0, next: 1, handles: new Set(), terminal: null };
      this.active.set(key, s);
    }
    s.reportedAt = now; s.handsEnabled = r.handsEnabled; s.sessionActive = r.sessionActive; s.latest = r.latest; s.verifiedMs = r.verifiedMs;
    if (r.clock) {
      // The estimate with the least round trip is the most exact; an old one is replaced so a drifting clock does not hold a stale bound.
      const uncertaintyMs = (r.clock.receivedMs - r.clock.sentMs) / 2 + 1, offsetMs = r.clock.panelMs - (r.clock.sentMs + r.clock.receivedMs) / 2;
      if (uncertaintyMs <= 1000 && (!s.clock || uncertaintyMs <= s.clock.uncertaintyMs || now - s.clock.at > WEBXR_HAND_LIMITS.clockWindowMs)) s.clock = { offsetMs, uncertaintyMs, at: now };
    }
    if (!s.handles.size) s.expected = null;
    if (r.items.length) this.ingest(s, r.items);
    if ((!r.handsEnabled || !r.sessionActive) && s.handles.size) for (const h of s.handles) h.end(!r.sessionActive ? 'xr-session-ended' : 'hands-disabled');
    const d = this.describe(s);
    if (d.eligible !== s.descriptor.eligible || d.reason !== s.descriptor.reason) { s.descriptor.eligible = d.eligible; s.descriptor.reason = d.reason; this.changed(); }
    return { record: s.handles.size > 0, panelNowMs: this.now() };
  }

  private ingest(s: State, items: unknown[]): void {
    // Every report is checked; only an open observation keeps what it carries.
    const keep = s.handles.size > 0;
    for (const raw of items) {
      const item = raw as { gap?: { sequence: unknown; throughSequence: unknown; reason: unknown } } & Partial<WebXrPublication>;
      demand(item && typeof item === 'object');
      if (item.gap !== undefined) {
        const g = item.gap;
        demand(Object.keys(item).length === 1 && uint(g.sequence) && uint(g.throughSequence) && g.sequence >= 1 && g.throughSequence >= g.sequence && typeof g.reason === 'string' && g.reason.length > 0 && g.reason.length <= 160 && !/[\x00-\x1f\x7f]/.test(g.reason));
        if ((g.throughSequence as number) <= s.sequence) continue;
        if (!keep) continue;
        this.append(s, { ...identity(s), version: 1, kind: 'gap', sequence: Math.max(g.sequence as number, s.sequence + 1), throughSequence: g.throughSequence as number, captureTimeMs: s.lastCaptureMs, reason: g.reason as string });
        s.expected = (g.throughSequence as number) + 1;
        continue;
      }
      demand(Object.keys(item).every(k => ['sequence', 'captureTimeMs', 'frameEpoch', 'hands'].includes(k)) && uint(item.sequence) && item.sequence! >= 1 && finite(item.captureTimeMs) && item.captureTimeMs >= 0 && uint(item.frameEpoch) && Array.isArray(item.hands) && item.hands.length <= 2);
      item.hands!.forEach(hand);
      demand(new Set(item.hands!.map(h => h.handedness)).size === item.hands!.length);
      if (item.sequence! <= s.sequence) continue;
      if (!keep) continue;
      // A jump in the page's numbering is a span of frames it never sent, and the take must say so.
      if (s.expected !== null && item.sequence! > s.expected) this.append(s, { ...identity(s), version: 1, kind: 'gap', sequence: s.expected, throughSequence: item.sequence! - 1, captureTimeMs: s.lastCaptureMs, reason: 'sequence-gap' });
      this.append(s, { ...identity(s), version: 1, kind: 'publication', sequence: item.sequence!, captureTimeMs: item.captureTimeMs!, frameEpoch: item.frameEpoch!, hands: item.hands! });
      s.lastCaptureMs = item.captureTimeMs!; s.expected = item.sequence! + 1;
    }
  }
  private append(s: State, event: WebXrPublication | WebXrGap): void {
    const bytes = event.kind === 'publication' ? 1024 + event.hands.length * WEBXR_HAND_LIMITS.joints * 160 : 1024, index = s.next++;
    s.records.push({ index, event, bytes }); s.bytes += bytes;
    s.sequence = event.kind === 'gap' ? event.throughSequence : event.sequence;
    while (s.records.length > WEBXR_HAND_LIMITS.records || s.bytes > WEBXR_HAND_LIMITS.bytes) s.bytes -= s.records.shift()!.bytes;
    for (const h of [...s.handles]) h.notify();
  }

  observe(request: Pick<WebXrIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options: { signal?: AbortSignal } = {}): WebXrObservationHandle {
    const s = [...this.active.values()].find(x => x.descriptor.sourceId === request.sourceId && x.descriptor.sourceEpoch === request.sourceEpoch && x.descriptor.observationEpoch === request.observationEpoch);
    if (this.closed || !s) throw new Error('Unknown WebXR hand source');
    if (this.handles >= WEBXR_HAND_LIMITS.handles || s.handles.size >= WEBXR_HAND_LIMITS.handles) throw new Error('WebXR observation handle limit');
    this.handles++;
    const handle = new Handle(s, () => { this.handles--; }, options.signal);
    s.handles.add(handle);
    return handle;
  }

  capability(scope: { signal: AbortSignal }): WebXrHandPublicationsV1 {
    const guard = () => { if (this.closed || scope.signal.aborted) throw new Error('owner-retired'); };
    return Object.freeze({
      version: 1 as const, limits: WEBXR_HAND_LIMITS, format: WEBXR_HAND_FORMAT,
      sources: () => { guard(); return this.sources(); },
      subscribeSources: (listener: (state: { revision: number; sources: WebXrSourceDescriptor[] }) => void) => {
        guard();
        const wrapped = (state: { revision: number; sources: WebXrSourceDescriptor[] }) => { if (!scope.signal.aborted) listener(state); };
        const stop = this.subscribeSources(wrapped), abort = () => stop();
        scope.signal.addEventListener('abort', abort, { once: true });
        return () => { scope.signal.removeEventListener('abort', abort); stop(); };
      },
      observe: (request: Pick<WebXrIdentity, 'sourceId' | 'sourceEpoch' | 'observationEpoch'>, options: { signal?: AbortSignal } = {}) => {
        guard();
        return this.observe(request, { signal: options.signal ? AbortSignal.any([options.signal, scope.signal]) : scope.signal });
      },
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true; clearInterval(this.timer);
    for (const [key, s] of [...this.active]) this.retire(key, s, 'owner-retired');
    this.listeners.clear();
  }
}
