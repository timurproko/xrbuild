// Neutral replay broker. Target registration is core-only; extensions receive a scoped operation facade.
import { randomUUID, createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { realpathSync, lstatSync, mkdirSync, openSync, writeFileSync, fsyncSync, closeSync, fstatSync, readFileSync, unlinkSync } from 'node:fs';
import { RecordedInputClock } from '@app/runtime/recorded-input-source';
import { RecordedInputCodecs, RecordedInputError, RECORDED_INPUT_LIMITS, recordedInputAssert as check, recordedInputCopy, recordedInputTrack,
  type RecordedInputIdentity, type RecordedInputTarget, type RecordedInputAdopt, type RecordedInputSend, type RecordedInputControl, type RecordedInputState, type RecordedInputV1, type RecordedInputTrack,
  type RecordedInputConsumer, type RecordedInputConsumerRequest, type RecordedInputConsumerAck, type RecordedInputKindResult } from '@app/runtime/recorded-input';
export type { RecordedInputConsumer, RecordedInputConsumerRequest, RecordedInputConsumerAck } from '@app/runtime/recorded-input';

export interface InputActivityScope { owner: string; workspace: string; signal: AbortSignal }
export interface InputActivityV1 { readonly version: 1; available(): boolean; reserveCapture(): { release(): void } }
/** Shared capture/playback reservation. Stale crash locks fail closed; never steal by PID/age. */
export class InputActivityRegistry {
  private homes = new Map<string, symbol>();
  acquire(scope: InputActivityScope) {
    check(!scope.signal.aborted && typeof scope.owner === 'string' && scope.owner.length > 0 && scope.owner.length <= 160 && typeof scope.workspace === 'string' && scope.workspace.length > 0 && scope.workspace.length <= 4096, 'owner-retired');
    let root: string;
    try { root = realpathSync(resolve(scope.workspace)); check(lstatSync(root).isDirectory(), 'activity-storage-unavailable'); } catch { throw new RecordedInputError('activity-storage-unavailable'); }
    const key = process.platform === 'win32' ? root.toLowerCase() : root;
    check(!this.homes.has(key), 'activity-busy'); check(this.homes.size < 32, 'activity-bound');
    const folder = join(root, '.xrb'), file = join(folder, 'input-activity.lock');
    let fd: number;
    try { try { mkdirSync(folder); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; } const dir = lstatSync(folder); check(dir.isDirectory() && !dir.isSymbolicLink()); fd = openSync(file, 'wx', 0o600); }
    catch (e) { throw new RecordedInputError((e as NodeJS.ErrnoException).code === 'EEXIST' ? 'activity-busy' : 'activity-storage-unavailable'); }
    const token = Symbol(), metadata = JSON.stringify({ version: 1, pid: process.pid, nonce: randomUUID() });
    try { writeFileSync(fd, metadata); fsyncSync(fd); } catch { closeSync(fd); throw new RecordedInputError('activity-storage-unavailable'); }
    const stat = fstatSync(fd); this.homes.set(key, token); let freed = false, fdOpen = true;
    // Abort retires new commands, NOT this reservation before acknowledged consumer/writer cleanup.
    return () => {
      if (freed) return;
      try { const dir = lstatSync(folder), current = lstatSync(file); check(dir.isDirectory() && !dir.isSymbolicLink() && current.isFile() && !current.isSymbolicLink() && current.nlink === 1 && current.ino === stat.ino && current.dev === stat.dev && readFileSync(file, 'utf8') === metadata, 'activity-cleanup-unverified'); unlinkSync(file); }
      catch { throw new RecordedInputError('activity-cleanup-unverified'); }
      finally { if (fdOpen) { closeSync(fd); fdOpen = false; } }
      freed = true;
      if (this.homes.get(key) === token) this.homes.delete(key);
    };
  }
  available(scope: InputActivityScope): boolean {
    if(scope.signal.aborted)return false;
    try{const root=realpathSync(resolve(scope.workspace)),key=process.platform==='win32'?root.toLowerCase():root;
      if(this.homes.has(key))return false;
      const folder=join(root,'.xrb');let dir;try{dir=lstatSync(folder);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return true;throw e;}
      if(!dir.isDirectory()||dir.isSymbolicLink())return false;
      try{lstatSync(join(folder,'input-activity.lock'));return false;}catch(e){return (e as NodeJS.ErrnoException).code==='ENOENT';}
    }catch{return false;}
  }
  capability(scope: InputActivityScope): InputActivityV1 { return Object.freeze({ version: 1 as const, available:()=>this.available(scope), reserveCapture: () => { const release = this.acquire(scope); return Object.freeze({ release }); } }); }
}
interface Target { descriptor: RecordedInputTarget; consumer: RecordedInputConsumer; pauseRevision: number; retired: boolean }
interface Pending { request: RecordedInputSend; fingerprint: string; resolve(state: RecordedInputState): void; reject(error: Error): void; applying: boolean; abort?: AbortController; work?: Promise<void> }
interface Lease {
  scope: InputActivityScope; target: Target; id: string; timeline: number; revision: number; phase: RecordedInputState['phase']; reason: string; paused: boolean;
  integrity: RecordedInputState['integrity']; duration: number; inMs: number; outMs: number; clock: RecordedInputClock; admitted: RecordedInputTrack[]; unsupported: string[];
  progress: Map<string, { sequence: number; clipSequence: number; status: RecordedInputState['tracks'][number]['status'] }>;
  consumed: number; lastClip: number; lastOffset: number; command: number; inputOffsets?: Record<string, number>; kindResults: Map<string, RecordedInputKindResult['status']>; failedKinds: Set<string>;
  lastReceipt?: { fingerprint: string; state: RecordedInputState }; lastControl?: { fingerprint: string; state: RecordedInputState };
  pending?: Pending; operations: Set<{ abort: AbortController; deadline: number }>; controlBusy: boolean; dueSince: number | null; reconstructDeadline: number | null;
  freeActivity(): void; removeOwner(): void; releaseWork?: Promise<RecordedInputState>;
  cleanupCompletion?: { promise: Promise<boolean>; resolve(verified: boolean): void };
}
const text = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
const uint = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
const canonical = (v: any): string => typeof v === 'number' && Object.is(v, -0) ? '-0' : v && typeof v === 'object' ? Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
const hash = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex');
const failure = (e: unknown) => e instanceof RecordedInputError ? e.code : 'consumer-failed';
export class RecordedInputBroker {
  readonly activities: InputActivityRegistry; readonly codecs: RecordedInputCodecs;
  private targetsById = new Map<string, Target>(); private leases = new Map<string, Lease>(); private owners = new Map<Target, Lease>();
  private listeners = new Set<(value: ReturnType<RecordedInputBroker['targets']>) => void>(); private revision = 0; private closed = false;
  private timer: ReturnType<typeof setInterval>; private now: () => number;
  constructor(options: { now?: () => number; activities?: InputActivityRegistry; codecs?: RecordedInputCodecs } = {}) {
    this.now = options.now ?? (() => performance.now()); this.activities = options.activities ?? new InputActivityRegistry(); this.codecs = options.codecs ?? new RecordedInputCodecs();
    this.timer = setInterval(() => this.tick(), 10); this.timer.unref();
  }
  private changed(l?: Lease) {
    if (l) {
      l.revision++;
      if (l.cleanupCompletion && (this.owners.get(l.target) !== l || l.phase === 'failed')) {
        l.cleanupCompletion.resolve(this.owners.get(l.target) !== l); l.cleanupCompletion = undefined;
      }
    }
    this.revision++; for (const listener of this.listeners) { try { listener(this.targets()); } catch { /* plugin listeners cannot break input safety */ } }
  }
  targets() { return { revision: this.revision, targets: [...this.targetsById.values()].map(t => structuredClone(t.descriptor)) }; }
  /** Registration is not part of the extension facade. Retire only when that exact core consumer retires. */
  registerTarget(value: RecordedInputTarget, consumer: RecordedInputConsumer) {
    check(!this.closed && this.targetsById.size < 32, 'target-bound');
    const d = this.descriptor(value); check(!this.targetsById.has(d.targetId), 'target-conflict'); check(consumer && typeof consumer.request === 'function');
    const target: Target = { descriptor: d, consumer, pauseRevision: 0, retired: false }; this.targetsById.set(d.targetId, target); this.changed();
    return Object.freeze({ update: (next: RecordedInputTarget) => {
      check(this.targetsById.get(d.targetId) === target, 'target-retired'); const checked = this.descriptor(next);
      check(checked.targetId === d.targetId && checked.targetEpoch === d.targetEpoch && checked.consumerEpoch === d.consumerEpoch && checked.surfaceId === d.surfaceId, 'target-retired');
      target.descriptor = checked; target.pauseRevision++; const l = this.owners.get(target);
      if (l && (!checked.running || l.admitted.some(t => t.stateRecords && checked.stateRecords !== 1 || !checked.supported.some(s => s.kind === t.kind && s.schema === t.schema && s.mode === t.mode && s.enabled && s.available)))) void this.release(l, 'target-retired');
      if (l) void this.reconcileTargetPause(l).catch(() => this.release(l, 'control-failed'));
      this.changed();
    }, retire: () => {
      if (target.retired) return this.owners.get(target)?.releaseWork;
      target.retired = true; this.targetsById.delete(d.targetId); const l = this.owners.get(target);
      // Revocation is immediate, but authority loss is not evidence that native gates were cleaned.
      // Only the old consumer's release ACK may free its activity reservation.
      const cleanup = l ? this.release(l, 'target-retired') : undefined;
      this.changed(); return cleanup;
    }, consumerLost: () => {
      // A real native context/peer loss cannot finish a previously pending live-resync barrier.
      // Retain activity ownership, invalidate late proofs, and notify eventual cleanup waiters.
      if (!target.retired) { target.retired = true; if (this.targetsById.get(d.targetId) === target) this.targetsById.delete(d.targetId); }
      const l = this.owners.get(target);
      if (l) { this.invalidate(l, 'cleanup-unverified'); l.phase = 'failed'; l.reason = 'cleanup-unverified'; l.controlBusy = false; l.releaseWork = undefined; this.changed(l); }
      else this.changed();
    }, whenCleanupComplete: (): Promise<boolean> => {
      check(target.retired, 'target-not-retired');
      const l = this.owners.get(target);
      if (!l) return Promise.resolve(true);
      if (this.closed || l.phase === 'failed') return Promise.resolve(false);
      // A release ACK can still be awaiting live resync. Resolve only on verified ownership
      // removal or genuine failure, not on that intermediate ACK. One waiter per retired lease.
      if (!l.cleanupCompletion) {
        let resolve!: (verified: boolean) => void;
        const promise = new Promise<boolean>(done => { resolve = done; }); l.cleanupCompletion = { promise, resolve };
      }
      return l.cleanupCompletion.promise;
    } });
  }
  private descriptor(value: RecordedInputTarget) {
    const d = recordedInputCopy(value, 32768);
    check(d && Object.keys(d).every(k => ['targetId','targetEpoch','consumerEpoch','surfaceId','label','kind','running','paused','supported','stateRecords','inputFrontiers','kindResults'].includes(k)) && (d.kindResults === undefined || d.kindResults === 1) && (d.inputFrontiers === undefined || d.inputFrontiers === 1) && (d.stateRecords === undefined || d.stateRecords === 1) && [d.targetId,d.targetEpoch,d.consumerEpoch,d.surfaceId,d.label,d.kind].every(text) && typeof d.running === 'boolean' && typeof d.paused === 'boolean' && Array.isArray(d.supported) && d.supported.length > 0 && d.supported.length <= 32, 'invalid-target');
    const seen = new Set<string>();
    for (const s of d.supported) { const key = `${s.kind}/${s.schema}/${s.mode}`; check(!seen.has(key) && Object.keys(s).length === 6 && [s.kind,s.schema,s.mode].every(text) && typeof s.enabled === 'boolean' && typeof s.available === 'boolean' && typeof s.reason === 'string' && s.reason.length <= 160 && (!s.available || this.codecs.get(s.kind, s.schema)), 'invalid-target'); seen.add(key); }
    return d;
  }
  capability(scope: InputActivityScope): RecordedInputV1 {
    const guard = () => check(!this.closed && !scope.signal.aborted, 'owner-retired');
    return Object.freeze({ version: 1 as const, targets: () => { guard(); return this.targets(); },
      subscribe: (listener: Parameters<RecordedInputV1['subscribe']>[0]) => { guard(); check(this.listeners.size < 32, 'listener-bound'); const wrapped = (s: ReturnType<RecordedInputBroker['targets']>) => { if (!scope.signal.aborted) listener(s); }; this.listeners.add(wrapped); const stop = () => { this.listeners.delete(wrapped); scope.signal.removeEventListener('abort', stop); }; scope.signal.addEventListener('abort', stop, { once: true }); try { wrapped(this.targets()); } catch {} return stop; },
      adopt: async (request: RecordedInputAdopt) => { guard(); return this.adopt(scope, request); }, send: async (request: RecordedInputSend) => { guard(); return this.send(this.owned(scope, request, true), request); },
      control: async (request: RecordedInputControl) => { guard(); return this.control(this.owned(scope, request, request.action !== 'release'), request); }, state: (id: string) => { guard(); return this.state(this.owned(scope, { leaseId: id })); },
    });
  }
  private owned(scope: InputActivityScope, identity: { leaseId: string; consumerEpoch?: string; timelineEpoch?: number }, fenced = false) {
    const l = this.leases.get(identity.leaseId);
    check(l && l.scope.owner === scope.owner && l.scope.workspace === scope.workspace && l.scope.signal === scope.signal, 'source-busy');
    if (fenced) check(text(identity.consumerEpoch) && uint(identity.timelineEpoch) && identity.timelineEpoch! > 0 && identity.consumerEpoch === l.target.descriptor.consumerEpoch && identity.timelineEpoch === l.timeline, 'timeline-retired');
    return l;
  }
  private identity(l: Lease): RecordedInputIdentity { const d = l.target.descriptor; return { targetId: d.targetId, targetEpoch: d.targetEpoch, consumerEpoch: d.consumerEpoch, leaseId: l.id, timelineEpoch: l.timeline }; }
  private state(l: Lease): RecordedInputState { return recordedInputCopy({ ...this.identity(l), version: 1 as const, revision: l.revision, phase: l.phase, reason: l.reason, paused: l.paused, positionMs: l.clock.position(), inMs: l.inMs, outMs: l.outMs, durationMs: l.duration, integrity: l.integrity, admitted: l.admitted.map(t => t.trackId), unsupported: l.unsupported, kindResults: [...l.kindResults].map(([kind, status]) => ({ kind, status })), failedKinds: [...l.failedKinds], consumedSequence: l.consumed, commandId: l.command, credit: !l.pending && !l.controlBusy && ['reconstructing','playing','paused','buffering'].includes(l.phase) ? 1 : 0, tracks: [...l.progress].map(([trackId,p]) => ({ trackId, ...p })) }); }
  private offsets(tracks: RecordedInputTrack[], value: Record<string, number> | undefined, next: number | null, position: number, out: number) {
    if (value === undefined) return undefined;
    const kinds = new Set(tracks.map(t => t.kind));
    check(value && !Array.isArray(value) && typeof value === 'object' && Object.entries(value).every(([kind, at]) => kinds.has(kind) && Number.isFinite(at) && at >= position && at < out), 'input-frontier');
    const values = Object.values(value);
    check((values.length ? Math.min(...values) : null) === next, 'input-frontier');
    return value;
  }
  private frontiers(l: Lease, next: number | null, offsets = l.inputOffsets): Pick<RecordedInputConsumerRequest, 'nextInputOffsets'> {
    if (l.target.descriptor.inputFrontiers !== 1) return {};
    if (offsets !== undefined) return { nextInputOffsets: offsets };
    const kinds = [...new Set(l.admitted.map(t => t.kind))];
    return { nextInputOffsets: kinds.length === 1 && next !== null && Number.isFinite(next) && next < l.outMs ? { [kinds[0]]: next } : {} };
  }
  private transaction(l: Lease, role: RecordedInputConsumerRequest['role'], sequence: number): RecordedInputConsumerRequest { return { ...this.identity(l), role, sequence, tracks: l.admitted.map(t => t.trackId), positionMs: l.clock.position(), inMs: l.inMs, outMs: l.outMs, ...this.frontiers(l, l.clock.due) }; }
  private async ask(l: Lease, tx: RecordedInputConsumerRequest, controller = new AbortController()) {
    const op = { abort: controller, deadline: this.now() + RECORDED_INPUT_LIMITS.deadlineMs }; l.operations.add(op);
    if (tx.role !== 'consume') for (const kind of new Set(l.admitted.map(t => t.kind))) l.kindResults.set(kind, 'pending');
    const progress = (result: RecordedInputKindResult) => {
      if (controller.signal.aborted || l.timeline !== tx.timelineEpoch) return;
      check(tx.role !== 'consume' && result && Object.keys(result).length === 2 && l.admitted.some(t => t.kind === result.kind) && ['applied','awaiting-live-resync','cleanup-unverified'].includes(result.status), 'consumer-ack-invalid');
      l.kindResults.set(result.kind, result.status); if (result.status === 'cleanup-unverified') l.failedKinds.add(result.kind); this.changed(l);
    };
    let timer: ReturnType<typeof setTimeout> | undefined, abort = () => {};
    try {
      const ack = await Promise.race([Promise.resolve().then(() => { check(!controller.signal.aborted, 'operation-retired'); return l.target.consumer.request(recordedInputCopy(tx), controller.signal, progress); }), new Promise<never>((_, reject) => {
        abort = () => reject(new RecordedInputError(controller.signal.reason === 'deadline' ? `${tx.role}-timeout` : 'operation-retired'));
        controller.signal.addEventListener('abort', abort, { once: true }); if (controller.signal.aborted) abort();
        timer = setTimeout(() => controller.abort('deadline'), RECORDED_INPUT_LIMITS.deadlineMs);
      })]);
      const a = recordedInputCopy(ack, 8192);
      check(l.timeline === tx.timelineEpoch && (this.targetsById.get(tx.targetId) === l.target || l.target.retired && tx.role === 'control' && tx.action === 'release') && Object.keys(this.identity(l)).every(k => (a as any)[k] === (tx as any)[k]) && a.role === tx.role && a.sequence === tx.sequence && Array.isArray(a.tracks) && canonical(a.tracks) === canonical(tx.tracks), 'consumer-ack-invalid');
      if (tx.role === 'consume') check(a.trackId === tx.event!.trackId && a.clipSequence === tx.event!.clipSequence && a.trackSequence === tx.event!.trackSequence, 'consumer-ack-invalid');
      check((a.resynced === undefined || typeof a.resynced === 'boolean') && (a.trackState === undefined || ['ready','gap','awaiting-resync'].includes(a.trackState)) && (a.trackStates === undefined || Array.isArray(a.trackStates) && a.trackStates.length <= tx.tracks.length && new Set(a.trackStates.map(s => s.trackId)).size === a.trackStates.length && a.trackStates.every(s => tx.tracks.includes(s.trackId) && ['ready','gap','awaiting-resync'].includes(s.status))), 'consumer-ack-invalid');
      check(tx.role === 'consume' || ![...l.kindResults.values()].includes('cleanup-unverified'), 'cleanup-unverified');
      if (tx.role !== 'consume') for (const [kind, status] of l.kindResults) if (status === 'pending') l.kindResults.set(kind, tx.action === 'release' && a.resynced !== true ? 'awaiting-live-resync' : 'applied');
      return a;
    } catch (error) {
      if (l.timeline === tx.timelineEpoch && tx.role !== 'consume') for (const [kind, status] of l.kindResults) if (status === 'pending') { l.kindResults.set(kind, 'cleanup-unverified'); l.failedKinds.add(kind); }
      throw error;
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', abort); l.operations.delete(op); }
  }
  private async adopt(scope: InputActivityScope, value: RecordedInputAdopt) {
    const r = recordedInputCopy(value, 131072); const target = this.targetsById.get(r.targetId);
    check(Object.keys(r).length === 11 + (r.integrity === undefined ? 0 : 1) + (r.firstInputOffsets === undefined ? 0 : 1) && Object.keys(r).every(k => ['requestId','targetId','targetEpoch','consumerEpoch','clipId','tracks','durationMs','inMs','outMs','positionMs','firstOffsetMs','firstInputOffsets','integrity'].includes(k)) && text(r.requestId) && text(r.clipId) && target && target.descriptor.running && target.descriptor.targetEpoch === r.targetEpoch && target.descriptor.consumerEpoch === r.consumerEpoch, 'target-unavailable');
    check(Array.isArray(r.tracks) && r.tracks.length > 0 && r.tracks.length <= RECORDED_INPUT_LIMITS.tracks && Number.isFinite(r.durationMs) && r.durationMs > 0 && Number.isFinite(r.inMs) && Number.isFinite(r.outMs) && r.inMs >= 0 && r.inMs < r.outMs && r.outMs <= r.durationMs && Number.isFinite(r.positionMs) && r.positionMs >= r.inMs && r.positionMs <= r.outMs, 'invalid-range');
    // No files/paths/journals enter core: the capture reader has already verified the full document.
    const integrity = r.integrity ?? { complete: true, endMs: r.durationMs, reason: null };
    check(integrity && Object.keys(integrity).length === 3 && Object.keys(integrity).every(k => ['complete','endMs','reason'].includes(k)) && typeof integrity.complete === 'boolean' && integrity.endMs === r.durationMs && (integrity.complete ? integrity.reason === null : text(integrity.reason)), 'invalid-integrity');
    const tracks = r.tracks.map(recordedInputTrack), seen = new Set<string>(); const admitted: RecordedInputTrack[] = [], unsupported: string[] = [];
    for (const t of tracks) {
      check(!seen.has(t.trackId), 'track-conflict'); seen.add(t.trackId);
      const support = target.descriptor.supported.find(s => s.kind === t.kind && s.schema === t.schema && s.mode === t.mode);
      if (!support) { unsupported.push(t.trackId); continue; }
      check(!t.stateRecords || target.descriptor.stateRecords === t.stateRecords, 'state-records-unavailable'); check(support.enabled && support.available, support.enabled ? 'kind-unavailable' : 'kind-disabled'); check(this.codecs.get(t.kind, t.schema), 'unsupported-schema'); admitted.push(t);
    }
    check(admitted.length > 0, 'no-supported-tracks'); check(!this.owners.has(target), 'source-busy');
    // Validate the declared frontier before acquiring any activity or calling the consumer.
    const clock = new RecordedInputClock(this.now); clock.reset(r.positionMs, r.outMs, r.firstOffsetMs);
    check(r.firstInputOffsets === undefined || target.descriptor.inputFrontiers === 1, 'input-frontiers-unavailable');
    const inputOffsets = this.offsets(admitted, r.firstInputOffsets, r.firstOffsetMs, r.positionMs, r.outMs);
    check(target.descriptor.inputFrontiers !== 1 || new Set(admitted.map(t => t.kind)).size === 1 || inputOffsets !== undefined, 'input-frontier');
    if (this.leases.size >= 64) { const old = [...this.leases].find(([, v]) => v.phase === 'realtime' || v.phase === 'failed' && !this.owners.has(v.target)); check(old, 'lease-bound'); this.leases.delete(old[0]); }
    const freeActivity = this.activities.acquire(scope);
    const l: Lease = { scope, target, id: randomUUID(), timeline: 1, revision: 1, phase: 'adopting', reason: '', paused: target.descriptor.paused, integrity, duration: r.durationMs, inMs: r.inMs, outMs: r.outMs, clock, admitted, unsupported, progress: new Map(admitted.map(t => [t.trackId, { sequence: 0, clipSequence: 0, status: 'reconstructing' }])), consumed: 0, lastClip: 0, lastOffset: -1, command: 0, inputOffsets, kindResults: new Map(), failedKinds: new Set(), operations: new Set(), controlBusy: true, dueSince: null, reconstructDeadline: null, freeActivity, removeOwner: () => {} };
    this.leases.set(l.id, l); this.owners.set(target, l);
    const retired = () => { void this.release(l, 'owner-retired'); }; scope.signal.addEventListener('abort', retired, { once: true }); l.removeOwner = () => scope.signal.removeEventListener('abort', retired);
    try {
      await this.ask(l, { ...this.transaction(l, 'adopt', 0), trackDescriptors: admitted });
      check(!scope.signal.aborted && this.owners.get(target) === l && l.phase === 'adopting', 'owner-retired');
      l.phase = 'reconstructing'; l.reconstructDeadline = this.now() + RECORDED_INPUT_LIMITS.deadlineMs; l.controlBusy = false; this.changed(l); await this.reconcileTargetPause(l); return this.state(l);
    } catch (e) { await this.release(l, failure(e)); throw e; }
  }
  private send(l: Lease, value: RecordedInputSend): Promise<RecordedInputState> {
    try {
      check(['reconstructing','playing','paused','buffering'].includes(l.phase) && !l.controlBusy, 'source-unavailable');
      const request = recordedInputCopy(value, RECORDED_INPUT_LIMITS.eventBytes); check(Object.keys(request).length === (request.nextInputOffsets === undefined ? 7 : 8) && Object.keys(request).every(k => ['leaseId','consumerEpoch','timelineEpoch','deliverySequence','event','nextOffsetMs','nextInputOffsets','phase'].includes(k)), 'invalid-input'); const t = l.admitted.find(t => t.trackId === request.event.trackId); check(t, 'track-unavailable');
      const e = this.codecs.event(request.event, t); check(e.origin === 'source' || t.stateRecords === 1 && e.data.type === 'gap' && e.origin === 'boundary' || e.data.type === 'state' && (e.origin === 'boundary' || e.origin === 'cleanup' && e.data.action === 'cancel'), 'origin-refused');
      const fingerprint = hash(request);
      if (request.deliverySequence === l.consumed && l.lastReceipt) { check(fingerprint === l.lastReceipt.fingerprint, 'conflicting-duplicate'); return Promise.resolve(l.lastReceipt.state); }
      check(!l.pending, 'credit-exhausted'); check(uint(request.deliverySequence) && request.deliverySequence === l.consumed + 1, 'delivery-order');
      const p = l.progress.get(t.trackId)!;
      check(e.clipSequence > l.lastClip && e.offsetMs >= l.lastOffset && e.trackSequence > p.sequence && (p.sequence === 0 || e.trackSequence === p.sequence + 1 || e.data.type === 'gap' || e.data.type === 'boundary' && e.data.action === 'gap'), 'event-order');
      check(request.phase === 'reconstruct' ? l.phase === 'reconstructing' && e.offsetMs < l.clock.position() : request.phase === 'play' && l.phase !== 'reconstructing' && e.offsetMs >= l.inMs && e.offsetMs < l.outMs && e.offsetMs === l.clock.due, 'event-frontier');
      check(request.nextOffsetMs === null || Number.isFinite(request.nextOffsetMs) && request.nextOffsetMs >= e.offsetMs && request.nextOffsetMs < l.outMs, 'event-frontier');
      if (request.phase === 'play' && l.inputOffsets !== undefined) {
        check(l.inputOffsets[t.kind] === e.offsetMs && request.nextInputOffsets !== undefined, 'input-frontier');
        const next = this.offsets(l.admitted, request.nextInputOffsets, request.nextOffsetMs, e.offsetMs, l.outMs)!;
        for (const kind of new Set(l.admitted.map(t => t.kind))) if (kind !== t.kind) check(next[kind] === l.inputOffsets[kind], 'input-frontier');
      } else check(request.nextInputOffsets === undefined, 'input-frontier');
      return new Promise((resolve, reject) => { l.pending = { request: { ...request, event: e }, fingerprint, resolve, reject, applying: false }; this.changed(l); this.tick(); });
    } catch (e) { if (failure(e) !== 'credit-exhausted' && failure(e) !== 'source-unavailable') void this.release(l, failure(e)); return Promise.reject(e); }
  }
  tick() {
    if (this.closed) return;
    for (const l of this.owners.values()) {
      try {
        for (const op of l.operations) if (this.now() >= op.deadline) op.abort.abort('deadline');
        if (l.controlBusy || ['adopting','releasing','awaiting-live-resync','failed'].includes(l.phase)) continue;
        if (l.phase === 'reconstructing' && l.reconstructDeadline !== null && this.now() >= l.reconstructDeadline) { void this.release(l, 'reconstruction-timeout'); continue; }
        const at = l.clock.position();
        // A reset clamped to Out ends even when target Pause is retained (C6).
        if (l.phase !== 'reconstructing' && at >= l.outMs) { void this.release(l, ''); continue; }
        if (l.pending && !l.pending.applying && (l.phase === 'reconstructing' || !l.paused && at >= l.pending.request.event.offsetMs)) this.consume(l, l.pending);
        else if (!l.pending && !l.paused && l.phase !== 'reconstructing' && at >= l.clock.due && at < l.outMs) {
          l.phase = 'buffering'; l.dueSince ??= this.now(); if (this.now() - l.dueSince >= RECORDED_INPUT_LIMITS.deadlineMs) void this.release(l, 'delivery-timeout');
        }
      } catch (e) { void this.release(l, failure(e)); }
    }
  }
  private consume(l: Lease, pending: Pending) {
    pending.applying = true; pending.abort = new AbortController(); l.clock.hold(); const epoch = l.timeline;
    pending.work = (async () => {
      try {
        const r = pending.request, event = r.event;
        const ack = await this.ask(l, { ...this.transaction(l, 'consume', r.deliverySequence), event, mappedTimeMs: l.clock.mapped(event.offsetMs), silent: r.phase === 'reconstruct', ...this.frontiers(l, r.phase === 'reconstruct' ? l.clock.due : r.nextOffsetMs, r.phase === 'reconstruct' ? l.inputOffsets : r.nextInputOffsets) }, pending.abort);
        check(l.pending === pending && l.timeline === epoch, 'timeline-retired');
        l.progress.set(event.trackId, { sequence: event.data.type === 'gap' ? event.data.throughSequence : event.trackSequence, clipSequence: event.clipSequence, status: ack.trackState ?? (event.data.type === 'gap' ? 'gap' : l.progress.get(event.trackId)!.status) }); l.lastClip = event.clipSequence; l.lastOffset = event.offsetMs; l.consumed = r.deliverySequence; l.pending = undefined; l.dueSince = null;
        if (r.phase === 'play') { l.inputOffsets = r.nextInputOffsets; l.clock.next(r.nextOffsetMs); if (!l.paused && !l.controlBusy) l.clock.run(); l.phase = l.paused ? 'paused' : 'playing'; }
        this.changed(l); const state = this.state(l); l.lastReceipt = { fingerprint: pending.fingerprint, state }; pending.resolve(state);
      } catch (e) { pending.reject(e as Error); if (l.pending === pending && l.timeline === epoch) { l.pending = undefined; void this.release(l, failure(e)); } }
    })();
  }
  private invalidate(l: Lease, reason: string) {
    l.timeline++; l.reason = reason; try { l.clock.hold(); } catch { l.reason = 'clock-invalid'; } l.clock.retire(); l.removeOwner();
    const p = l.pending; l.pending = undefined; p?.abort?.abort('retired'); p?.reject(new RecordedInputError(reason || 'source-released'));
    for (const op of l.operations) op.abort.abort('retired');
  }
  private release(l: Lease, reason: string): Promise<RecordedInputState> {
    if (l.releaseWork) return l.releaseWork;
    if (l.phase === 'realtime' || l.phase === 'failed' && !this.owners.has(l.target)) return Promise.resolve(this.state(l));
    this.invalidate(l, reason); l.phase = 'releasing'; l.controlBusy = true; this.changed(l);
    return l.releaseWork = (async () => {
      try {
        const ack = await this.ask(l, { ...this.transaction(l, 'control', ++l.command), action: 'release' });
        if (ack.resynced === true) { l.phase = reason ? 'failed' : 'realtime'; l.freeActivity(); this.owners.delete(l.target); }
        else { l.phase = 'awaiting-live-resync'; }
        l.controlBusy = false; this.changed(l); return this.state(l);
      } catch { l.phase = 'failed'; l.reason = 'cleanup-unverified'; l.controlBusy = false; this.changed(l); return this.state(l); }
    })().finally(() => { if (l.reason === 'cleanup-unverified') l.releaseWork = undefined; });
  }
  /** Called by the exact registered consumer only after its kind-specific live-state barrier passes. */
  acknowledgeLiveResync(targetId: string, consumerEpoch: string, leaseId: string, timelineEpoch: number) {
    const l = this.leases.get(leaseId); check(l && this.owners.get(l.target) === l && l.target.descriptor.targetId === targetId && l.target.descriptor.consumerEpoch === consumerEpoch && l.timeline === timelineEpoch && ['awaiting-live-resync','failed'].includes(l.phase), 'consumer-ack-invalid');
    try { l.freeActivity(); }
    catch (error) { l.phase = 'failed'; l.reason = 'cleanup-unverified'; this.changed(l); throw error; }
    l.phase = l.reason ? 'failed' : 'realtime'; for (const kind of l.kindResults.keys()) l.kindResults.set(kind, 'applied'); this.owners.delete(l.target); this.changed(l);
  }
  /** Core consumer clock snapshot, never an extension capability or a new timeline. */
  consumerClock(targetId: string, consumerEpoch: string) {
    const target = this.targetsById.get(targetId), l = target && this.owners.get(target);
    if (!l || target!.descriptor.consumerEpoch !== consumerEpoch) return null;
    return { ...this.state(l), frontierMs: Math.min(l.outMs, l.clock.due) };
  }
  private async reconcileTargetPause(l: Lease) {
    // Descriptor updates coalesce into the latest desired flag while adoption/reset/control owns the ACK slot.
    // The operation holding that slot reconciles again on completion; repeated updates are not control failures.
    while (!l.controlBusy && !l.releaseWork && this.owners.get(l.target) === l && ['reconstructing','playing','paused','buffering'].includes(l.phase) && l.paused !== l.target.descriptor.paused) {
      await this.control(l, { leaseId: l.id, consumerEpoch: l.target.descriptor.consumerEpoch, timelineEpoch: l.timeline, commandId: l.command + 1, action: l.target.descriptor.paused ? 'pause' : 'resume' }, true);
    }
  }
  private async control(l: Lease, value: RecordedInputControl, fromTarget = false) {
    const r = recordedInputCopy(value, 1024 * 1024); check(Object.keys(r).every(k => ['leaseId','consumerEpoch','timelineEpoch','commandId','action','positionMs','inMs','outMs','firstOffsetMs','firstInputOffsets','checkpoints'].includes(k)), 'invalid-control'); const fingerprint = hash(r), pauseRevision = l.target.pauseRevision;
    if (r.action === 'release') return this.release(l, '');
    check(text(r.consumerEpoch) && uint(r.timelineEpoch) && r.timelineEpoch > 0 && r.consumerEpoch === l.target.descriptor.consumerEpoch && r.timelineEpoch === l.timeline, 'timeline-retired');
    if (r.commandId === l.command && l.lastControl) { check(fingerprint === l.lastControl.fingerprint, 'conflicting-duplicate'); return l.lastControl.state; }
    check(uint(r.commandId) && r.commandId === l.command + 1 && !l.controlBusy && ['reconstructing','playing','paused','buffering'].includes(l.phase), 'control-order');
    check(['pause','resume','seek','range','reconstructionComplete','end'].includes(r.action), 'invalid-control');
    if (r.action === 'end') { check(l.clock.position() >= l.outMs, 'early-end'); return this.release(l, ''); }
    l.controlBusy = true; l.clock.hold();
    try {
      // Pause serializes with already applying consumption. Stop/seek instead revoke the old generation.
      if (r.action === 'pause' || r.action === 'resume' || r.action === 'reconstructionComplete') {
        const epoch = l.timeline; await l.pending?.work;
        check(l.timeline === epoch && !l.releaseWork && this.owners.get(l.target) === l, 'operation-retired');
      }
      if (r.action === 'seek' || r.action === 'range') {
        const nextIn = r.action === 'range' ? r.inMs! : l.inMs, nextOut = r.action === 'range' ? r.outMs! : l.outMs;
        check(Number.isFinite(nextIn) && Number.isFinite(nextOut) && nextIn >= 0 && nextIn < nextOut && nextOut <= l.duration && Number.isFinite(r.positionMs) && r.positionMs! >= nextIn && r.positionMs! <= nextOut && r.firstOffsetMs !== undefined, 'invalid-range');
        if (r.checkpoints) { check(Array.isArray(r.checkpoints) && r.checkpoints.length <= l.admitted.length && new Set(r.checkpoints.map(c => c.trackId)).size === r.checkpoints.length && r.checkpoints.every(c => Object.keys(c).length === 2 && Object.hasOwn(c, 'state') && l.progress.has(c.trackId)), 'invalid-checkpoint'); for (const c of r.checkpoints) recordedInputCopy(c.state, RECORDED_INPUT_LIMITS.checkpointBytes); }
        check(l.inputOffsets === undefined || r.firstInputOffsets !== undefined, 'input-frontier');
        check(r.firstInputOffsets === undefined || l.target.descriptor.inputFrontiers === 1, 'input-frontiers-unavailable');
        const inputOffsets = this.offsets(l.admitted, r.firstInputOffsets, r.firstOffsetMs!, r.positionMs!, nextOut);
        // Unlike final retirement, timeline replacement retains the owner-abort subscription.
        const pending = l.pending; l.pending = undefined; pending?.abort?.abort('retired'); pending?.reject(new RecordedInputError('timeline-retired'));
        l.timeline++; l.inMs = nextIn; l.outMs = nextOut; l.clock.reset(r.positionMs!, nextOut, r.firstOffsetMs); l.inputOffsets = inputOffsets; l.phase = 'reconstructing'; l.consumed = l.lastClip = 0; l.lastOffset = -1; l.lastReceipt = undefined; l.progress = new Map(l.admitted.map(t => [t.trackId, { sequence: 0, clipSequence: 0, status: 'reconstructing' }]));
      }
      const ack = await this.ask(l, { ...this.transaction(l, 'control', r.commandId), action: r.action, ...(r.checkpoints ? { checkpoints: r.checkpoints } : {}) });
      if (r.action === 'seek' || r.action === 'range') l.reconstructDeadline = this.now() + RECORDED_INPUT_LIMITS.deadlineMs;
      if (r.action === 'reconstructionComplete') { l.reconstructDeadline = null; for (const p of l.progress.values()) if (p.status === 'reconstructing') p.status = 'ready'; }
      if (ack.trackStates) for (const s of ack.trackStates) l.progress.get(s.trackId)!.status = s.status;
      if (r.action === 'pause') l.paused = true;
      if (r.action === 'resume') l.paused = false;
      // An ACK must not overwrite a newer authoritative descriptor received while it was in flight.
      if (!fromTarget && pauseRevision === l.target.pauseRevision && (r.action === 'pause' || r.action === 'resume')) l.target.descriptor = recordedInputCopy({ ...l.target.descriptor, paused: l.paused });
      if (r.action === 'reconstructionComplete' || l.phase !== 'reconstructing') l.phase = l.paused ? 'paused' : 'playing';
      l.command = r.commandId; l.controlBusy = false; l.dueSince = null; if (!l.paused && l.phase === 'playing') l.clock.run();
      this.changed(l); const state = this.state(l); l.lastControl = { fingerprint, state }; if (!fromTarget) await this.reconcileTargetPause(l); this.tick(); return this.state(l);
    } catch (e) { l.controlBusy = false; await this.release(l, failure(e)); throw e; }
  }
  async close() {
    if (this.closed) return; this.closed = true; clearInterval(this.timer);
    await Promise.all([...this.owners.values()].map(l => this.release(l, 'owner-retired')));
    // Shutdown cannot certify still-owned input. Finish pending waiters without freeing activity.
    for (const l of this.owners.values()) { l.cleanupCompletion?.resolve(false); l.cleanupCompletion = undefined; }
    this.listeners.clear();
  }
}
