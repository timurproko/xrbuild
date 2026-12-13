// Core-only consumer machinery; no default adapters, native lane or production registration.
import { RecordedInputCodecs, RecordedInputError, RECORDED_INPUT_LIMITS, recordedInputAssert as check, recordedInputCopy, recordedInputTrack,
  type RecordedInputIdentity, type RecordedInputTarget, type RecordedInputTrack, type RecordedInputConsumer, type RecordedInputConsumerRequest, type RecordedInputConsumerAck, type RecordedInputKindResult } from './recorded-input.ts';

type Status = NonNullable<RecordedInputConsumerAck['trackState']>;
type Binding = Pick<RecordedInputIdentity, 'targetId' | 'targetEpoch' | 'consumerEpoch'> & { enabledKinds: string[] };
export interface ManagedInputBoundary {
  readonly request: RecordedInputConsumerRequest;
  readonly tracks: readonly RecordedInputTrack[];
  readonly signal: AbortSignal;
  /** Sinks MUST call immediately before side effects, including after each asynchronous wait. */
  assertCurrent(): void;
}
export interface ManagedInputKindAdapter {
  readonly kind: string;
  /** Only implemented modes; codecs alone are not delivery capabilities. */
  support(): { schema: string; mode: string; available: boolean; reason: string }[];
  /** Implements ordered state/gap records (checkpoint, focus, cancel, gap); absent means source observations only. */
  readonly stateRecords?: 1;
  /** Pure preflight: validate mapping, units, bounds and availability without changing any source gate. */
  prepare(boundary: ManagedInputBoundary): undefined;
  /** Synchronously gate/fence this kind. ALL selected gates run in one turn before any reset awaits. */
  gate(boundary: ManagedInputBoundary): undefined;
  /** Apply cancellation/reset to the already-gated source before resolving. */
  adopt(boundary: ManagedInputBoundary): Promise<void>;
  consume(boundary: ManagedInputBoundary): Promise<Status>;
  /** Synchronously advance a sampled kind's shared clock after another kind applies input. */
  advanceClock?(boundary: ManagedInputBoundary): undefined;
  control(boundary: ManagedInputBoundary): Promise<Status>;
  /** Cancel, discard muted work and establish a new live generation. False means awaiting live resync. */
  release(boundary: ManagedInputBoundary): Promise<{ resynced: boolean }>;
}
interface Group { adapter: ManagedInputKindAdapter; tracks: RecordedInputTrack[] }
interface Active { identity: RecordedInputIdentity; tracks: RecordedInputTrack[]; groups: Group[]; owned: Group[]; consumed: number; command: number; awaiting: boolean; cleanupFailed: boolean; resync: Set<string> }
const token = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);

/** Actual serialized adapter-driving seam. Rendering never supplies an ACK. */
export class ManagedRecordedInputConsumer implements RecordedInputConsumer {
  private readonly binding: Binding;
  private readonly adapters = new Map<string, ManagedInputKindAdapter>();
  private readonly codecs: RecordedInputCodecs;
  private active?: Active;
  private tail: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private generation = 0;
  private retired = false; // One shared lifetime fence also covers already-completed callbacks.
  private work?: AbortController;
  private workRequest?: RecordedInputConsumerRequest;
  constructor(binding: Binding, adapters: readonly ManagedInputKindAdapter[], codecs = new RecordedInputCodecs()) {
    this.binding = recordedInputCopy(binding, 8192); this.codecs = codecs;
    check([binding.targetId, binding.targetEpoch, binding.consumerEpoch].every(token) && Array.isArray(binding.enabledKinds) && binding.enabledKinds.length <= 32 && binding.enabledKinds.every(token), 'invalid-target');
    check(adapters.length <= 32, 'adapter-bound');
    for (const adapter of adapters) {
      check(token(adapter.kind) && !this.adapters.has(adapter.kind) && ['prepare','gate','adopt','consume','control','release','support'].every(k => typeof (adapter as any)[k] === 'function'), 'invalid-adapter');
      this.adapters.set(adapter.kind, adapter);
    }
    this.supported();
  }
  /** Explicit negotiation: 1 only when every adapter implements ordered state records. */
  stateRecords(): 1 | undefined {
    const adapters = [...this.adapters.values()];
    return adapters.length > 0 && adapters.every(a => a.stateRecords === 1) ? 1 : undefined;
  }
  supported(): RecordedInputTarget['supported'] {
    const result: RecordedInputTarget['supported'] = [], seen = new Set<string>();
    for (const adapter of this.adapters.values()) {
      const entries = recordedInputCopy(adapter.support(), 8192); check(Array.isArray(entries), 'invalid-adapter');
      for (const s of entries) {
        const key = `${adapter.kind}/${s.schema}/${s.mode}`;
        check(Object.keys(s).length === 4 && token(s.schema) && token(s.mode) && typeof s.available === 'boolean' && typeof s.reason === 'string' && s.reason.length <= 160 && this.codecs.get(adapter.kind, s.schema) && !seen.has(key) && result.length < 32, 'invalid-adapter');
        seen.add(key); result.push({ kind: adapter.kind, ...s, enabled: this.binding.enabledKinds.includes(adapter.kind) });
      }
    }
    return recordedInputCopy(result, 32768);
  }
  /** Irreversibly revoke data immediately; only owned cleanup/live resync may outlive this document. */
  retire(): void {
    this.retired = true;
    if (this.workRequest?.role !== 'control' || this.workRequest.action !== 'release') this.work?.abort('consumer-retired');
  }
  request(value: RecordedInputConsumerRequest, signal: AbortSignal, progress?: (result: RecordedInputKindResult) => void): Promise<RecordedInputConsumerAck> {
    try {
      const r = recordedInputCopy(value);
      check(!this.retired || r.role === 'control' && r.action === 'release', 'consumer-retired');
      check(['targetId','targetEpoch','consumerEpoch'].every(k => (r as any)[k] === (this.binding as any)[k]), 'consumer-retired');
      check(token(r.leaseId) && Number.isSafeInteger(r.timelineEpoch) && r.timelineEpoch > 0 && Number.isSafeInteger(r.sequence) && r.sequence >= 0 && Array.isArray(r.tracks) && r.tracks.length > 0 && r.tracks.length <= RECORDED_INPUT_LIMITS.tracks && r.tracks.every(token) && new Set(r.tracks).size === r.tracks.length, 'invalid-consumer-request');
      const revoke = r.role === 'control' && ['seek','range','release'].includes(r.action ?? '');
      // A single reserved reset/release slot may bypass the one in-flight operation; no event queue.
      check(this.pending === 0 || revoke && this.pending === 1, 'consumer-busy');
      if (r.role !== 'adopt' && (this.active || this.workRequest)) {
        const prior = this.active?.identity ?? this.workRequest!;
        const tracks = this.active?.tracks.map(t => t.trackId) ?? this.workRequest!.tracks;
        check(r.leaseId === prior.leaseId && (revoke ? r.timelineEpoch > prior.timelineEpoch : r.timelineEpoch === prior.timelineEpoch) && r.tracks.length === tracks.length && r.tracks.every((id, i) => id === tracks[i]), 'consumer-retired');
      }
      if (r.role === 'control') this.generation++;
      if (revoke) this.work?.abort('generation-retired');
      const controller = new AbortController(), abort = () => controller.abort(signal.reason);
      signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
      this.work = controller; this.workRequest = r; this.pending++;
      const job = this.tail.then(() => this.apply(r, controller.signal, progress));
      this.tail = job.catch(() => {});
      return job.finally(() => { signal.removeEventListener('abort', abort); this.pending--; if (this.work === controller) { this.work = undefined; this.workRequest = undefined; } });
    } catch (e) { return Promise.reject(e); }
  }
  /** Called by a real kind sink only after its app-scoped live-state barrier passes. */
  acknowledgeLiveResync(identity: RecordedInputIdentity, kind: string): boolean {
    const active = this.active;
    check(active?.awaiting && Object.keys(active.identity).every(k => (active.identity as any)[k] === (identity as any)[k]) && active.resync.has(kind), 'consumer-ack-invalid');
    active.resync.delete(kind);
    if (active.resync.size || active.cleanupFailed) return false;
    this.generation++; this.active = undefined; return true;
  }
  private boundary(r: RecordedInputConsumerRequest, group: Group, signal: AbortSignal, cleanup = false): ManagedInputBoundary {
    const generation = this.generation;
    return Object.freeze({ request: r, tracks: Object.freeze([...group.tracks]), signal,
      assertCurrent: () => { check((!this.retired || cleanup) && !signal.aborted && generation === this.generation, 'operation-retired'); } });
  }
  private receipt(r: RecordedInputConsumerRequest, fields: Partial<RecordedInputConsumerAck> = {}): RecordedInputConsumerAck {
    return recordedInputCopy({ targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch, role: r.role, sequence: r.sequence, tracks: [...r.tracks], ...fields }, 8192);
  }
  private async cleanup(r: RecordedInputConsumerRequest, signal: AbortSignal, progress?: (result: RecordedInputKindResult) => void) {
    const active = this.active; if (!active) return true;
    let resynced = true, failed = false;
    active.awaiting = false; active.resync.clear();
    // Attempt every selected kind even if one cleanup fails. Keep ownership on ANY unverified cleanup.
    await Promise.all([...active.owned].reverse().map(async group => {
      try {
        const ctx = this.boundary(r, group, signal, true); ctx.assertCurrent();
        const result = await group.adapter.release(ctx); ctx.assertCurrent();
        check(result && typeof result.resynced === 'boolean', 'cleanup-unverified');
        resynced = result.resynced && resynced;
        if (!result.resynced) active.resync.add(group.adapter.kind);
        progress?.({ kind: group.adapter.kind, status: result.resynced ? 'applied' : 'awaiting-live-resync' });
      } catch { failed = true; progress?.({ kind: group.adapter.kind, status: 'cleanup-unverified' }); }
    }));
    active.cleanupFailed = failed; active.awaiting = active.resync.size > 0;
    check(!failed, 'cleanup-unverified');
    if (resynced) this.active = undefined;
    else active.awaiting = true;
    // A verified release awaiting producer resync must retain ownership until a later release/resync.
    return resynced;
  }
  private async apply(r: RecordedInputConsumerRequest, signal: AbortSignal, progress?: (result: RecordedInputKindResult) => void): Promise<RecordedInputConsumerAck> {
    check(!signal.aborted && (!this.retired || r.role === 'control' && r.action === 'release'), 'operation-retired');
    if (r.role === 'adopt') {
      check(!this.active && r.sequence === 0 && Array.isArray(r.trackDescriptors) && r.trackDescriptors.length === r.tracks.length, 'source-busy');
      this.generation++;
      const tracks = r.trackDescriptors.map(recordedInputTrack), supported = this.supported(), groups = new Map<string, Group>();
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i], s = supported.find(s => s.kind === t.kind && s.schema === t.schema && s.mode === t.mode);
        check(t.trackId === r.tracks[i] && s, 'unsupported-schema'); check(s.enabled && s.available, s.enabled ? 'kind-unavailable' : 'kind-disabled');
        check(!t.stateRecords || this.stateRecords() === 1, 'state-records-unavailable');
        const group = groups.get(t.kind) ?? { adapter: this.adapters.get(t.kind)!, tracks: [] }; group.tracks.push(t); groups.set(t.kind, group);
      }
      for (const group of groups.values()) { const ctx = this.boundary(r, group, signal); ctx.assertCurrent(); check(group.adapter.prepare(ctx) === undefined, 'invalid-adapter'); ctx.assertCurrent(); }
      const identity = { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch };
      const active: Active = { identity, tracks, groups: [...groups.values()], owned: [], consumed: 0, command: 0, awaiting: false, cleanupFailed: false, resync: new Set() }; this.active = active;
      try {
        // No await here: unrelated event-loop work cannot observe a partly acquired kind set.
        for (const group of active.groups) {
          const ctx = this.boundary(r, group, signal); ctx.assertCurrent();
          active.owned.push(group); // Even a partly failed acquire must acknowledge cancellation.
          check(group.adapter.gate(ctx) === undefined, 'invalid-adapter'); ctx.assertCurrent();
        }
        for (const group of active.groups) {
          const ctx = this.boundary(r, group, signal); ctx.assertCurrent();
          await group.adapter.adopt(ctx); ctx.assertCurrent();
          const current = this.supported();
          check(tracks.every(t => current.some(s => s.kind === t.kind && s.schema === t.schema && s.mode === t.mode && s.enabled && s.available)), 'kind-unavailable');
        }
        return this.receipt(r);
      } catch (e) {
        this.generation++;
        // Independent cleanup signal: an aborted adoption is not permission to skip rollback.
        try { await this.cleanup(r, new AbortController().signal, progress); } catch { throw new RecordedInputError('cleanup-unverified'); }
        throw e;
      }
    }
    const active = this.active;
    if (active) {
      check(r.leaseId === active.identity.leaseId && r.tracks.length === active.tracks.length && r.tracks.every((id, i) => id === active.tracks[i].trackId), 'consumer-retired');
      check(r.timelineEpoch === active.identity.timelineEpoch || r.role === 'control' && ['seek','range','release'].includes(r.action ?? '') && r.timelineEpoch > active.identity.timelineEpoch, 'timeline-retired');
    }
    if (r.role === 'control' && r.action === 'release') {
      if (active) active.identity.timelineEpoch = r.timelineEpoch;
      return this.receipt(r, { resynced: await this.cleanup(r, signal, progress) });
    }
    check(active && !active.awaiting, 'source-unavailable');
    if (r.role === 'consume') {
      check(r.event && r.sequence === active.consumed + 1, 'delivery-order');
      const track = active.tracks.find(t => t.trackId === r.event!.trackId); check(track, 'track-unavailable');
      const event = this.codecs.event(r.event, track);
      // The broker's exact whitelist: source observations, plus boundary state/gap records (and cleanup cancel) only
      // on negotiated state-record tracks. Derived/replay/cleanup observations never become actions.
      check(event.origin === 'source' || track.stateRecords === 1 && (event.data.type === 'gap' && event.origin === 'boundary'
        || event.data.type === 'state' && (event.origin === 'boundary' || event.origin === 'cleanup' && event.data.action === 'cancel')), 'origin-refused');
      const group = active.groups.find(g => g.adapter.kind === track.kind)!;
      const ctx = this.boundary(r, group, signal); ctx.assertCurrent(); const status = await group.adapter.consume(ctx); ctx.assertCurrent();
      check(['ready','gap','awaiting-resync'].includes(status), 'consumer-ack-invalid');
      for (const other of active.groups) if (other !== group && other.adapter.advanceClock) {
        const clock = this.boundary(r, other, signal); clock.assertCurrent();
        check(other.adapter.advanceClock(clock) === undefined, 'invalid-adapter'); clock.assertCurrent();
      }
      active.consumed = r.sequence;
      return this.receipt(r, { trackId: event.trackId, clipSequence: event.clipSequence, trackSequence: event.trackSequence, trackState: status });
    }
    check(r.role === 'control' && ['pause','resume','seek','range','reconstructionComplete'].includes(r.action ?? '') && r.sequence === active.command + 1, 'control-order');
    if (r.action === 'seek' || r.action === 'range') { active.identity.timelineEpoch = r.timelineEpoch; active.consumed = 0; }
    const states: NonNullable<RecordedInputConsumerAck['trackStates']> = [];
    await Promise.all(active.groups.map(async group => {
      try {
        const ctx = this.boundary(r, group, signal); ctx.assertCurrent(); const status = await group.adapter.control(ctx); ctx.assertCurrent();
        check(['ready','gap','awaiting-resync'].includes(status), 'consumer-ack-invalid');
        for (const t of group.tracks) states.push({ trackId: t.trackId, status });
        progress?.({ kind: group.adapter.kind, status: 'applied' });
      } catch (error) { progress?.({ kind: group.adapter.kind, status: 'cleanup-unverified' }); throw error; }
    }));
    // Receipt order is descriptor order, not asynchronous completion order.
    states.sort((a, b) => r.tracks.indexOf(a.trackId) - r.tracks.indexOf(b.trackId));
    active.command = r.sequence; return this.receipt(r, { trackStates: states });
  }
}
