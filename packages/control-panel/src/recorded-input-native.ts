// One owned HostRunner run. Only authenticated native callbacks can observe/register a consumer.
import { randomBytes } from 'node:crypto';
import { NATIVE_RECORDED_INPUT } from '@app/runtime/core';
import { RECORDED_INPUT_LIMITS, RecordedInputError, recordedInputAssert as check, recordedInputCopy,
  type RecordedInputConsumerRequest, type RecordedInputConsumerAck, type RecordedInputTarget, type RecordedInputIdentity, type RecordedInputKindResult } from '@app/runtime/recorded-input';
import { ManagedRecordedInputAuthority, type ManagedInputDocumentObservation, type ManagedInputPermit, type ManagedInputRoute } from './managed-recorded-input.ts';
import { RecordedInputBroker } from './recorded-input.ts';
import { connectRecordedInputSocket, type NativeInputBootstrap } from './recorded-input-socket.ts';
interface Scope { context: string; document: ManagedInputDocumentObservation; permit?: ManagedInputPermit; retired: boolean; alive: boolean; requested: boolean; registered: boolean }
interface Pending { scope: Scope; request: RecordedInputConsumerRequest; resolve(ack: RecordedInputConsumerAck): void; reject(error: Error): void; remove(): void; progress?: (result: RecordedInputKindResult) => void }
export interface ManagedNativeInputOptions {
  origin: string; root: ManagedInputRoute;
  /** Core catalog/run-policy resolver, not an HTTP/page/extension registration operation. */
  approveDocument(url: string, root: ManagedInputRoute): Promise<ManagedInputRoute | null>;
}
const text = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 160 && !/[\x00-\x1f\x7f]/.test(value);
const contextKey = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export class ManagedNativeInputRun {
  readonly bootstrap: NativeInputBootstrap & { root: ManagedInputRoute };
  private socket?: ReturnType<typeof connectRecordedInputSocket>;
  private authority?: ManagedRecordedInputAuthority;
  private scopes = new Map<string, Scope>();
  private pending = new Map<number, Pending>();
  private current?: Scope;
  private queued?: Scope;
  private resolving = false;
  private attached = false;
  private closed = false;
  private stopping = false;
  private paused = false;
  private generation = 0;
  private operation = 0;
  private readonly broker: RecordedInputBroker;
  private readonly options: ManagedNativeInputOptions;
  constructor(broker: RecordedInputBroker, options: ManagedNativeInputOptions) {
    this.broker = broker; this.options = options;
    this.bootstrap = recordedInputCopy({ version: 1 as const, token: randomBytes(32).toString('hex'), epoch: randomBytes(32).toString('hex'), origin: options.origin, root: options.root }, 32768);
  }
  attach(value: unknown) {
    if (this.closed || this.attached) return; this.attached = true;
    try {
      const p = recordedInputCopy(value, 4096) as { version: number; url: string };
      check(p.version === 1 && typeof p.url === 'string' && Object.keys(p).length === 2, 'native-version');
      this.socket = connectRecordedInputSocket(p.url, this.bootstrap, { packet: bytes => this.receive(bytes), lost: () => this.close() });
    } catch { this.close(); }
  }
  setPaused(paused: boolean) { if (!this.closed && !this.stopping) { this.paused = paused; this.authority?.setPaused(paused); } }
  private send(packet: object) { return !this.closed && this.socket?.send({ version: 1, ...packet }) === true; }
  private forget(scope: Scope) {
    if (!scope.retired || scope === this.current || !this.scopes.has(scope.context)) return;
    this.send({ type: 'forget', context: scope.context }); this.scopes.delete(scope.context);
  }
  private retire(scope: Scope, unreachable = false) {
    if (!scope.retired) {
      scope.retired = true; if (this.current === scope) this.current = undefined;
      const cleanup = scope.permit ? this.authority?.loseDocument(scope.document.documentGeneration) : undefined;
      if (!scope.requested) this.forget(scope);
      else void (cleanup ?? Promise.resolve(false)).then(verified => { if (verified) this.forget(scope); });
    }
    if (unreachable) { scope.alive = false; if (scope.permit) this.authority?.unreachableConsumer(scope.permit.consumerEpoch); }
  }
  private async resolveDocuments() {
    if (this.resolving) return; this.resolving = true;
    try {
      while (this.queued && !this.closed && !this.stopping) {
        const scope = this.queued; this.queued = undefined;
        let route: ManagedInputRoute | null;
        try { route = await this.options.approveDocument(scope.document.url, this.bootstrap.root); } catch { route = null; }
        if (scope !== this.current || scope.retired || !scope.alive || this.closed || this.stopping) continue;
        if (!route || route.url !== scope.document.url) { this.retire(scope); continue; }
        this.authority ??= new ManagedRecordedInputAuthority(this.broker, scope.document.browserId, { runEpoch: this.bootstrap.epoch, root: this.bootstrap.root, paused: this.paused });
        this.authority.approveNextDocument(route);
        scope.permit = this.authority.observeDocument(scope.document) ?? undefined;
        if (!scope.permit || !this.send({ type: 'bind', context: scope.context, route, permit: scope.permit })) this.close();
      }
    } catch { this.close(); }
    finally { this.resolving = false; }
  }
  private receive(bytes: Buffer) {
    try {
      const p = recordedInputCopy(JSON.parse(bytes.toString('utf8')), NATIVE_RECORDED_INPUT.responseBytes) as any;
      check(p.version === 1 && contextKey(p.context), 'native-packet');
      if (p.type === 'document') {
        if (this.stopping) return;
        check(p.runEpoch === this.bootstrap.epoch && Number.isSafeInteger(p.browserId) && p.browserId > 0 && text(p.frameId) && p.isMainFrame === true && typeof p.url === 'string' && p.url.length <= 8192
          && Number.isSafeInteger(p.documentGeneration) && p.documentGeneration > this.generation && !this.scopes.has(p.context), 'native-document');
        if (this.current) this.retire(this.current);
        check(this.scopes.size < 2, 'native-context-bound'); this.generation = p.documentGeneration;
        const document = { runEpoch: p.runEpoch, browserId: p.browserId, frameId: p.frameId, documentGeneration: p.documentGeneration, url: p.url, isMainFrame: true };
        const scope: Scope = { context: p.context, document, retired: false, alive: true, requested: false, registered: false };
        this.scopes.set(scope.context, scope); this.current = this.queued = scope; void this.resolveDocuments(); return;
      }
      const scope = this.scopes.get(p.context); if (!scope) return; // exact forgotten old context, never replacement
      if (p.type === 'retire' || p.type === 'lost' || p.type === 'fault') { this.retire(scope, p.type !== 'retire'); return; }
      if (p.type === 'ready') {
        if (scope !== this.current || scope.retired || !scope.alive || !scope.permit || this.stopping) return;
        check(Array.isArray(p.supported) && p.supported.length <= 32 && !scope.registered, 'native-support');
        if (!p.supported.length) return; // no native/SDK kind intersection, not a production target
        scope.registered = true;
        void this.authority!.registerConsumer(scope.permit, p.supported, { request: (r, signal, progress) => this.request(scope, r, signal, progress) }, p.stateRecords === 1 ? 1 : undefined, p.inputFrontiers === 1 ? 1 : undefined, p.kindResults === 1 ? 1 : undefined).catch(() => this.retire(scope)); return;
      }
      if (p.type === 'support') {
        if (scope === this.current && !scope.retired && scope.alive && scope.permit && scope.registered && !this.stopping) this.authority!.updateSupport(scope.permit, p.supported as RecordedInputTarget['supported'], p.stateRecords === 1 ? 1 : undefined, p.inputFrontiers === 1 ? 1 : undefined, p.kindResults === 1 ? 1 : undefined); return;
      }
      if (p.type === 'resync') {
        check(scope.permit && scope.alive && p.identity && Object.keys(p.identity).length === 5, 'consumer-ack-invalid');
        const r = p.identity as RecordedInputIdentity;
        check(r.targetId === scope.permit.targetId && r.targetEpoch === scope.permit.targetEpoch && r.consumerEpoch === scope.permit.consumerEpoch, 'consumer-ack-invalid');
        this.broker.acknowledgeLiveResync(r.targetId, r.consumerEpoch, r.leaseId, r.timelineEpoch); return;
      }
      if (p.type === 'kind-result') {
        check(Number.isSafeInteger(p.id) && p.id > 0, 'native-reply');
        const pending = this.pending.get(p.id); if (!pending || pending.scope !== scope) return;
        check(pending.request.role !== 'consume' && p.result && Object.keys(p.result).length === 2 && text(p.result.kind) && ['applied','awaiting-live-resync','cleanup-unverified'].includes(p.result.status), 'native-reply');
        pending.progress?.(p.result); return;
      }
      check(p.type === 'reply' && Number.isSafeInteger(p.id) && p.id > 0, 'native-reply');
      const pending = this.pending.get(p.id); if (!pending || pending.scope !== scope) return;
      if (p.error) check(text(p.error) && /^[a-z0-9-]+$/.test(p.error), 'native-reply');
      this.pending.delete(p.id); pending.remove();
      if (p.error) pending.reject(new RecordedInputError(p.error));
      else if (!p.ack || p.ack.role !== pending.request.role) pending.reject(new RecordedInputError('consumer-ack-invalid'));
      else pending.resolve(p.ack); // common broker alone verifies the complete applied role/identity/sequence/set
    } catch { this.close(); }
  }
  private request(scope: Scope, value: RecordedInputConsumerRequest, signal: AbortSignal, progress?: (result: RecordedInputKindResult) => void): Promise<RecordedInputConsumerAck> {
    try {
      const r = recordedInputCopy(value, NATIVE_RECORDED_INPUT.bytes), cleanup = r.role === 'control' && r.action === 'release';
      check(!this.closed && scope.alive && scope.permit && (!scope.retired && !this.stopping || cleanup) && !signal.aborted, 'consumer-retired');
      check(r.targetId === scope.permit.targetId && r.targetEpoch === scope.permit.targetEpoch && r.consumerEpoch === scope.permit.consumerEpoch, 'consumer-retired');
      check(this.pending.size < 2 && ![...this.pending.values()].some(p => (p.request.role === 'consume') === (r.role === 'consume')), 'native-capacity');
      check(Number.isSafeInteger(++this.operation), 'native-operation'); const id = this.operation; scope.requested = true;
      return new Promise((resolve, reject) => {
        const abort = () => {
          if (!this.pending.delete(id)) return;
          signal.removeEventListener('abort', abort); this.send({ type: 'cancel', context: scope.context, id }); reject(new RecordedInputError('consumer-retired'));
        };
        this.pending.set(id, { scope, request: r, resolve, reject, progress, remove: () => signal.removeEventListener('abort', abort) }); signal.addEventListener('abort', abort, { once: true });
        if (!this.send({ type: 'request', context: scope.context, id, request: r })) { abort(); this.close(); }
      });
    } catch (error) { return Promise.reject(error); }
  }
  /** Graceful Stop retains the real cleanup path for the common five-second wall deadline. */
  async stop() {
    if (this.closed) return false; this.stopping = true;
    const deadline = setTimeout(() => this.close(), RECORDED_INPUT_LIMITS.deadlineMs); deadline.unref();
    try { return await (this.authority?.retire() ?? Promise.resolve(true)); }
    finally { clearTimeout(deadline); this.close(); }
  }
  /** Actual peer/process/context loss never fabricates a resync proof or releases unknown activity. */
  close() {
    if (this.closed) return; this.closed = true;
    for (const scope of [...this.scopes.values()]) this.retire(scope, true);
    for (const pending of this.pending.values()) { pending.remove(); pending.reject(new RecordedInputError('consumer-retired')); }
    this.pending.clear(); this.socket?.close(); this.socket = undefined; this.queued = undefined;
    void this.authority?.retire(); this.scopes.clear();
  }
}
