// Core-only native document binding. No default kinds, file reader, scheduler or render dependency.
import { ManagedRecordedInputConsumer, type ManagedInputKindAdapter } from './managed-recorded-input.ts';
import { RECORDED_INPUT_LIMITS, RecordedInputError, recordedInputAssert as check, recordedInputCopy,
  type RecordedInputConsumerRequest, type RecordedInputIdentity, type RecordedInputTarget, type RecordedMouse } from './recorded-input.ts';

export const NATIVE_RECORDED_INPUT = Object.freeze({ version: 1, bytes: RECORDED_INPUT_LIMITS.eventBytes + 131072, responseBytes: 32768, controlBytes: 1024 * 1024 + 32768, pending: 2 });
export interface NativeRecordedInputBridge {
  recordedInputListen(listener: (message: string) => void): boolean;
  recordedInputSend(message: string): boolean;
}
export interface NativeRecordedInputPermit {
  targetId: string; targetEpoch: string; consumerEpoch: string; surfaceId: string; enabledKinds: string[];
}
export interface NativeRecordedInputPacket {
  version: 1; type: 'bind' | 'features' | 'request' | 'cancel' | 'retire';
  permit?: NativeRecordedInputPermit; kindResults?: 1; id?: number; request?: RecordedInputConsumerRequest;
}
const operation = (id: unknown): id is number => Number.isSafeInteger(id) && Number(id) > 0;
/**
 * Private renderer→native mouse association: one data and one reserved cancellation slot. Results are
 * native document dispatch receipts (after dispatch/default actions), never enqueue or render ticks.
 */
export interface NativeMouseLane {
  dispatch(request: { slot: 'data' | 'cancel'; effect?: RecordedMouse; cancel?: string; release?: boolean }, signal: AbortSignal): Promise<{ dispatched: number; prevented: boolean; resynced: boolean }>;
  /** Native boundaries: live neutral evidence while awaiting resync, or app focus/capture loss. */
  onEvent(listener: (event: { type: 'mouse-live' | 'mouse-cancelled'; reason?: string }) => void): () => void;
  acknowledgeLiveResync(identity: RecordedInputIdentity): void;
}

export interface NativeHandsLane {
  dispatch(request: { slot: 'cancel'; release: true }, signal: AbortSignal): Promise<{ dispatched: number; prevented: boolean; resynced: boolean }>;
  onEvent(listener: (event: { type: 'hands-lost'; token: number } | { type: 'hands-cancelled' | 'hands-retired'; reason?: string }) => void): () => void;
  completeLost(token: number): void;
  acknowledgeLiveResync(identity: RecordedInputIdentity): void;
}

/** The native bridge stamps document identity itself. JS cannot choose a browser/frame/context. */
export function connectNativeRecordedInput(bridge: Partial<NativeRecordedInputBridge> | null | undefined,
  adapters: readonly ManagedInputKindAdapter[] | ((lane: NativeMouseLane, hands: NativeHandsLane) => readonly ManagedInputKindAdapter[]) = []) {
  const listen = bridge?.recordedInputListen, post = bridge?.recordedInputSend;
  if (typeof listen !== 'function' || typeof post !== 'function') return null;
  let kindResults = false;
  let consumer: ManagedRecordedInputConsumer | undefined, permit: NativeRecordedInputPermit | undefined, retired = false, disposed = false, lastId = 0;
  type Entry = { seq: number; aborted: boolean; remove(): void; resolve(v: any): void; reject(e: unknown): void };
  const kinds = new Map<string, { seq: number; pending: Map<'data' | 'cancel', Entry>; listeners: Set<(event: any) => void> }>();
  const resyncProofs = new Map<string, RecordedInputIdentity>(); // one proof per kind, never an input queue
  const sameIdentity = (a: RecordedInputIdentity, b: RecordedInputIdentity) => ['targetId','targetEpoch','consumerEpoch','leaseId','timelineEpoch'].every(k => (a as any)[k] === (b as any)[k]);
  const acknowledge = (identity: RecordedInputIdentity, kind: string) => {
    check(consumer && permit && !disposed, 'consumer-retired');
    // Live data may arrive after the source released but BEFORE cleanup entered awaiting-resync.
    // Retain exact proof until the serialized consumer's applied release settles, never swallow it.
    if ([...pending.values()].some(p => p.release && sameIdentity(p.request, identity))) {
      resyncProofs.set(kind, recordedInputCopy(identity, 8192)); return;
    }
    if (consumer.acknowledgeLiveResync(identity, kind)) send({ type: 'resync', identity });
  };
  const makeLane = (kind: string) => {
    const state = { seq: 0, pending: new Map<'data' | 'cancel', Entry>(), listeners: new Set<(event: any) => void>() }; kinds.set(kind, state);
    return Object.freeze({
    dispatch(request: Parameters<NativeMouseLane['dispatch']>[0], signal: AbortSignal) {
      return new Promise<{ dispatched: number; prevented: boolean; resynced: boolean }>((resolve, reject) => {
        try {
          check(!disposed && consumer && (request.slot === 'data' || request.slot === 'cancel') && !signal.aborted, 'consumer-retired');
          check(!state.pending.has(request.slot), `${kind}-busy`);
          const seq = ++state.seq;
          const abort = () => { entry.aborted = true; reject(new RecordedInputError('operation-retired')); };
          const entry: Entry = { seq, aborted: false, resolve, reject, remove: () => signal.removeEventListener('abort', abort) };
          const message = JSON.stringify(recordedInputCopy({ version: 1, type: kind, seq, ...request }, NATIVE_RECORDED_INPUT.responseBytes));
          state.pending.set(request.slot, entry);
          // The slot stays reserved until native answers, even if this caller stops waiting.
          signal.addEventListener('abort', abort, { once: true });
          if (!post.call(bridge, message)) { state.pending.delete(request.slot); entry.remove(); throw new RecordedInputError(`${kind}-busy`); }
        } catch (error) { reject(error); }
      });
    },
    onEvent(listener: (event: any) => void) { state.listeners.add(listener); return () => { state.listeners.delete(listener); }; },
    acknowledgeLiveResync(identity: RecordedInputIdentity) { acknowledge(identity, kind); },
    completeLost(token: number) { check(operation(token), 'native-operation'); send({ type: kind, slot: 'cancel', token, done: true }); },
  }); };
  const lane: NativeMouseLane = makeLane('mouse'), hands: NativeHandsLane = makeLane('hands');
  const kindAdapters = typeof adapters === 'function' ? adapters(lane, hands) : adapters;
  const pending = new Map<number, { controller: AbortController; release: boolean; request: RecordedInputConsumerRequest }>();
  const unsettled = new Set<AbortController>(); // at most two active plus two irreversibly cancelled calls
  const retireData = () => {
    const first = !retired;
    retired = true; consumer?.retire(); // Synchronous shared fence, including callbacks no longer in either collection.
    if (first) for (const listener of [...kinds.get('hands')!.listeners]) listener({ type: 'hands-retired' });
    for (const [id, p] of pending) if (!p.release) { p.controller.abort('consumer-retired'); pending.delete(id); }
  };
  const send = (packet: object) => {
    if (disposed) return;
    try {
      const message = JSON.stringify(recordedInputCopy({ version: 1, ...packet }, NATIVE_RECORDED_INPUT.responseBytes));
      check(post.call(bridge, message), 'native-transport-lost');
    } catch (error) { retireData(); throw error; }
  };
  const receive = (text: string) => {
    try {
      check(!disposed && typeof text === 'string' && new TextEncoder().encode(text).byteLength <= NATIVE_RECORDED_INPUT.bytes, 'input-bound');
      const p = recordedInputCopy(JSON.parse(text), NATIVE_RECORDED_INPUT.bytes) as NativeRecordedInputPacket;
      check(p.version === 1, 'native-version');
      const m = p as any;
      if (kinds.has(m.type)) {
        const slots = kinds.get(m.type)!.pending, entry = slots.get(m.slot);
        if (!entry || entry.seq !== m.seq) return; // a late answer for a superseded association
        slots.delete(m.slot); entry.remove();
        if (entry.aborted) return;
        if (typeof m.error === 'string') entry.reject(new RecordedInputError(m.error));
        else entry.resolve({ dispatched: Number(m.dispatched) || 0, prevented: m.prevented === true, resynced: m.resynced === true });
        return;
      }
      if (m.type === 'mouse-live' || m.type === 'mouse-cancelled') {
        for (const listener of [...kinds.get('mouse')!.listeners]) listener({ type: m.type, ...(typeof m.reason === 'string' ? { reason: m.reason } : {}) });
        return;
      }
      if (m.type === 'hands-cancelled') {
        for (const listener of [...kinds.get('hands')!.listeners]) listener({ type: m.type, reason: m.reason });
        retireData(); send({ type: 'fault', error: 'cleanup-unverified' }); return;
      }
      if (m.type === 'hands-lost') {
        check(operation(m.token), 'native-operation');
        for (const listener of [...kinds.get('hands')!.listeners]) listener({ type: m.type, token: m.token });
        return;
      }
      if (p.type === 'features') {
        check(consumer && !retired && !kindResults && p.kindResults === 1 && Object.keys(p).length === 3, 'native-version');
        kindResults = true; return;
      }
      if (p.type === 'bind') {
        check(!retired && !consumer && p.permit && Object.keys(p).length === 3, 'consumer-conflict');
        permit = recordedInputCopy(p.permit, 8192); consumer = new ManagedRecordedInputConsumer(permit, kindAdapters);
        send({ type: 'ready', inputFrontiers: 1, kindResultProtocol: 1, supported: consumer.supported(), ...(consumer.stateRecords() ? { stateRecords: 1 } : {}) }); return;
      }
      if (p.type === 'retire') {
        retireData(); return;
      }
      if (p.type === 'cancel') {
        check(operation(p.id), 'native-operation'); pending.get(p.id)?.controller.abort('operation-retired'); pending.delete(p.id); return;
      }
      check(p.type === 'request' && operation(p.id) && p.id > lastId && consumer && p.request && pending.size < NATIVE_RECORDED_INPUT.pending && unsettled.size < NATIVE_RECORDED_INPUT.pending * 2, 'native-operation');
      const r = p.request, id = p.id;
      check(!retired || r.role === 'control' && r.action === 'release', 'consumer-retired');
      lastId = id; const controller = new AbortController(); unsettled.add(controller); pending.set(id, { controller, release: r.role === 'control' && r.action === 'release', request: r });
      void consumer.request(r, controller.signal, result => {
        if (kindResults && !controller.signal.aborted) send({ type: 'kind-result', id, result });
      }).then(ack => {
        if (controller.signal.aborted) return;
        if (r.role === 'control' && r.action === 'release' && ack.resynced === false) {
          for (const [kind, proof] of resyncProofs) if (sameIdentity(proof, r)) {
            // cleanup() has now installed awaiting-resync. The release ACK itself can carry the
            // combined proof; sending an early separate resync would race the broker in turn.
            if (consumer!.acknowledgeLiveResync(proof, kind)) ack = { ...ack, resynced: true };
            resyncProofs.delete(kind);
          }
        }
        send({ type: 'reply', id, ack });
      }, error => {
        if (!controller.signal.aborted) send({ type: 'reply', id, error: error instanceof RecordedInputError ? error.code : 'consumer-failed' });
      }).catch(() => {
        retireData();
      }).finally(() => {
        pending.delete(id); unsettled.delete(controller);
        if (r.role === 'control' && r.action === 'release') for (const [kind, proof] of resyncProofs) if (sameIdentity(proof, r)) resyncProofs.delete(kind);
      });
    } catch (error) {
      // Protocol faults never fabricate an applied result or return credit.
      retireData();
      if (consumer) { try { send({ type: 'fault', error: error instanceof RecordedInputError ? error.code : 'native-protocol' }); } catch {} }
    }
  };
  if (!listen.call(bridge, receive)) return null;
  return Object.freeze({
    supported: (): RecordedInputTarget['supported'] => consumer?.supported() ?? [],
    refreshSupport() { if (consumer && !retired && !disposed) send({ type: 'support', inputFrontiers: 1, kindResultProtocol: 1, supported: consumer.supported(), ...(consumer.stateRecords() ? { stateRecords: 1 } : {}) }); },
    acknowledgeLiveResync(identity: RecordedInputIdentity, kind: string) { acknowledge(identity, kind); },
    dispose() { if (disposed) return; retireData(); try { send({ type: 'fault', error: 'consumer-disposed' }); } catch {} disposed = true; for (const active of unsettled) active.abort('consumer-retired'); pending.clear(); resyncProofs.clear();
      for (const state of kinds.values()) { for (const entry of state.pending.values()) { entry.remove(); if (!entry.aborted) { entry.aborted = true; entry.reject(new RecordedInputError('consumer-retired')); } } state.pending.clear(); state.listeners.clear(); } },
  });
}
