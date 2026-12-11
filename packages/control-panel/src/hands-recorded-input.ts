import { randomUUID } from 'node:crypto';
import { recordedInputCopy, RecordedInputError, type RecordedInputTarget } from '@app/runtime/recorded-input';
import { type RecordedInputBroker, type RecordedInputConsumerAck, type RecordedInputConsumerRequest } from './recorded-input.ts';
const key = (v: RecordedInputConsumerRequest | RecordedInputConsumerAck) => [v.leaseId, v.timelineEpoch, v.role, v.sequence].join('/');
const proof = (r: RecordedInputConsumerRequest): RecordedInputConsumerAck => ({ targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch, role: r.role, sequence: r.sequence, tracks: r.tracks,
  ...(r.event ? { trackId: r.event.trackId, clipSequence: r.event.clipSequence, trackSequence: r.event.trackSequence } : {}) });
const matches = (expected: RecordedInputConsumerAck, actual: RecordedInputConsumerAck) => Object.entries(expected).every(([k,v]) => k === 'tracks' ? JSON.stringify(v) === JSON.stringify(actual.tracks) : (actual as any)[k] === v);
// JSON numbers include signed zero. Native JSON.stringify would lose observation evidence on this channel.
const losslessJSON = (v: any): string => typeof v === 'number' && Object.is(v, -0) ? '-0' : v && typeof v === 'object'
  ? Array.isArray(v) ? '[' + v.map(losslessJSON).join(',') + ']' : '{' + Object.keys(v).filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + losslessJSON(v[k])).join(',') + '}'
  : JSON.stringify(v);
/** Only HandSessions constructs this, after its existing owner/session/epoch authorization. */
export class HandsRecordedInput {
  private descriptor: RecordedInputTarget;
  private registration: ReturnType<RecordedInputBroker['registerTarget']>;
  private pending = new Map<string, { request: RecordedInputConsumerRequest; resolve(v: RecordedInputConsumerAck): void; reject(e: Error): void; cleanup(): void }>();
  private release: RecordedInputConsumerRequest | null = null;
  private retired = new Map<string, RecordedInputConsumerAck>();
  private closed = false; private seen = performance.now(); private timer: ReturnType<typeof setInterval>;
  private broker: RecordedInputBroker;
  constructor(broker: RecordedInputBroker, sessionId: string, epoch: string, paused: boolean) {
    this.broker = broker;
    this.descriptor = { targetId: `hands:${sessionId}`, targetEpoch: epoch, consumerEpoch: randomUUID(), surfaceId: `hands:${sessionId}`, label: 'Hands', kind: 'hands', running: true, paused, stateRecords: 1,
      supported: [{ kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true, reason: '' }] };
    this.registration = broker.registerTarget(this.descriptor, { request: (request, signal) => this.request(request, signal) });
    this.timer = setInterval(() => { if (performance.now() - this.seen > 5000 && this.descriptor.running) { this.descriptor = { ...this.descriptor, running: false }; this.registration.update(this.descriptor); } }, 100); this.timer.unref();
  }
  get active() { return !this.closed; }
  get target() { return recordedInputCopy(this.descriptor); }
  setPaused(paused: boolean) { if (this.closed) throw new RecordedInputError('consumer-retired'); if (this.descriptor.paused !== paused) { this.descriptor = { ...this.descriptor, paused }; this.registration.update(this.descriptor); } }
  private request(request: RecordedInputConsumerRequest, signal: AbortSignal): Promise<RecordedInputConsumerAck> {
    if (this.closed || signal.aborted) return Promise.reject(new RecordedInputError('consumer-retired'));
    if (this.pending.size >= 2) return Promise.reject(new RecordedInputError('consumer-credit'));
    if (request.role === 'control' && request.action === 'release') this.release = request;
    return new Promise((resolve, reject) => {
      const id = key(request), cleanup = () => { this.pending.delete(id); signal.removeEventListener('abort', abort); }, abort = () => { cleanup(); this.retired.set(id, proof(request)); while (this.retired.size > 8) this.retired.delete(this.retired.keys().next().value!); reject(new RecordedInputError('operation-retired')); };
      this.pending.set(id, { request, resolve, reject, cleanup }); signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
    });
  }
  /** Retain at most the core's one applying observation and independent cancellation/control slot. */
  next() { if (this.closed) throw new RecordedInputError('consumer-retired'); this.seen = performance.now(); return { target: this.target, clock: this.broker.consumerClock(this.descriptor.targetId, this.descriptor.consumerEpoch), requests: [...this.pending.values()].map(v => v.request) }; }
  nextJSON() { return losslessJSON(this.next()); }
  acknowledge(value: unknown) {
    const ack = recordedInputCopy(value, 8192) as RecordedInputConsumerAck, pending = this.pending.get(key(ack));
    if (!pending || this.closed) { const retired = this.retired.get(key(ack)); throw new RecordedInputError(!this.closed && retired && matches(retired, ack) ? 'operation-retired' : 'consumer-ack-invalid'); }
    if (!matches(proof(pending.request), ack)) throw new RecordedInputError('consumer-ack-invalid');
    pending.cleanup(); pending.resolve(ack);
  }
  resync(value: unknown) {
    const ack = recordedInputCopy(value, 8192) as RecordedInputConsumerAck, tx = this.release;
    if (this.closed || !tx || this.descriptor.paused || ['targetId','targetEpoch','consumerEpoch','leaseId','timelineEpoch','role','sequence'].some(k => (ack as any)[k] !== (tx as any)[k])) throw new RecordedInputError('consumer-ack-invalid');
    this.broker.acknowledgeLiveResync(tx.targetId, tx.consumerEpoch, tx.leaseId, tx.timelineEpoch); this.release = null;
  }
  retire() { if (this.closed) return; this.closed = true; clearInterval(this.timer); for (const p of [...this.pending.values()]) { p.cleanup(); p.reject(new RecordedInputError('consumer-retired')); } this.release = null; this.retired.clear(); this.registration.retire(); }
}
