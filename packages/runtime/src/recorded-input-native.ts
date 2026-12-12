// Core-only native document binding. No default kinds, file reader, scheduler or render dependency.
import { ManagedRecordedInputConsumer, type ManagedInputKindAdapter } from './managed-recorded-input.ts';
import { RECORDED_INPUT_LIMITS, RecordedInputError, recordedInputAssert as check, recordedInputCopy,
  type RecordedInputConsumerRequest, type RecordedInputIdentity, type RecordedInputTarget, type RecordedKeyboard, type RecordedModifiers, type RecordedMouse } from './recorded-input.ts';

export const NATIVE_RECORDED_INPUT = Object.freeze({ version: 1, bytes: RECORDED_INPUT_LIMITS.eventBytes + 131072, responseBytes: 32768, controlBytes: 1024 * 1024 + 32768, pending: 2 });
export interface NativeRecordedInputBridge {
  recordedInputListen(listener: (message: string) => void): boolean;
  recordedInputSend(message: string): boolean;
}
export interface NativeRecordedInputPermit {
  targetId: string; targetEpoch: string; consumerEpoch: string; surfaceId: string; enabledKinds: string[];
}
export interface NativeRecordedInputPacket {
  version: 1; type: 'bind' | 'request' | 'cancel' | 'retire';
  permit?: NativeRecordedInputPermit; id?: number; request?: RecordedInputConsumerRequest;
}
const operation = (id: unknown): id is number => Number.isSafeInteger(id) && Number(id) > 0;
/**
 * Private renderer→native association of one managed kind: one data and one reserved cancellation slot. Results are
 * native document dispatch receipts (after dispatch/default actions), never enqueue or render ticks.
 */
export interface NativeKindLane<Effect extends object = object, K extends string = string> {
  dispatch(request: { slot: 'data' | 'cancel'; effect?: Effect; cancel?: string; release?: boolean }, signal: AbortSignal): Promise<{ dispatched: number; prevented: boolean; resynced: boolean }>;
  /** Native boundaries: live neutral evidence while awaiting resync, or app focus/capture loss. */
  onEvent(listener: (event: { type: `${K}-live` | `${K}-cancelled`; reason?: string }) => void): () => void;
  acknowledgeLiveResync(identity: RecordedInputIdentity): void;
}
export type NativeMouseLane = NativeKindLane<RecordedMouse, 'mouse'>;
/** A keyboard effect as native validates it against the forwarded record: a key, its CHAR, or an IME call. */
export type NativeKeyboardEffect = ({ type: 'key' } & Omit<Extract<RecordedKeyboard, { type: 'key' }>, 'type' | 'modifiers'> & { modifiers: RecordedModifiers })
  | { type: 'char'; text: string } | { type: 'ime'; action: 'set' | 'commit' | 'cancel'; text: string };
export type NativeKeyboardLane = NativeKindLane<NativeKeyboardEffect, 'keyboard'>;
export interface NativeKindLanes { mouse: NativeMouseLane; keyboard: NativeKeyboardLane }
const NATIVE_KINDS = ['mouse', 'keyboard'] as const;

/** The native bridge stamps document identity itself. JS cannot choose a browser/frame/context. */
export function connectNativeRecordedInput(bridge: Partial<NativeRecordedInputBridge> | null | undefined,
  adapters: readonly ManagedInputKindAdapter[] | ((lane: NativeMouseLane, lanes: NativeKindLanes) => readonly ManagedInputKindAdapter[]) = []) {
  const listen = bridge?.recordedInputListen, post = bridge?.recordedInputSend;
  if (typeof listen !== 'function' || typeof post !== 'function') return null;
  let consumer: ManagedRecordedInputConsumer | undefined, permit: NativeRecordedInputPermit | undefined, retired = false, disposed = false, lastId = 0;
  type Entry = { seq: number; aborted: boolean; resolve(v: any): void; reject(e: unknown): void };
  const kinds = new Map(NATIVE_KINDS.map(kind => [kind, { seq: 0, pending: new Map<'data' | 'cancel', Entry>(), listeners: new Set<(event: any) => void>() }]));
  const acknowledge = (identity: RecordedInputIdentity, kind: string) => {
    check(consumer && permit && !disposed, 'consumer-retired');
    if (consumer.acknowledgeLiveResync(identity, kind)) send({ type: 'resync', identity });
  };
  const laneOf = (kind: typeof NATIVE_KINDS[number]): NativeKindLane<any, any> => {
    const k = kinds.get(kind)!;
    return Object.freeze({
      dispatch(request: { slot: 'data' | 'cancel'; effect?: object; cancel?: string; release?: boolean }, signal: AbortSignal) {
        return new Promise<{ dispatched: number; prevented: boolean; resynced: boolean }>((resolve, reject) => {
          try {
            check(!disposed && consumer && (request.slot === 'data' || request.slot === 'cancel') && !signal.aborted, 'consumer-retired');
            check(!k.pending.has(request.slot), `${kind}-busy`);
            const seq = ++k.seq, entry = { seq, aborted: false, resolve, reject };
            const message = JSON.stringify(recordedInputCopy({ version: 1, type: kind, seq, ...request }, NATIVE_RECORDED_INPUT.responseBytes));
            k.pending.set(request.slot, entry);
            // The slot stays reserved until native answers, even if this caller stops waiting.
            signal.addEventListener('abort', () => { entry.aborted = true; reject(new RecordedInputError('operation-retired')); }, { once: true });
            if (!post.call(bridge, message)) { k.pending.delete(request.slot); throw new RecordedInputError(`${kind}-busy`); }
          } catch (error) { reject(error); }
        });
      },
      onEvent(listener: (event: any) => void) { k.listeners.add(listener); return () => { k.listeners.delete(listener); }; },
      acknowledgeLiveResync(identity: RecordedInputIdentity) { acknowledge(identity, kind); },
    });
  };
  const lanes: NativeKindLanes = Object.freeze({ mouse: laneOf('mouse'), keyboard: laneOf('keyboard') });
  const kindAdapters = typeof adapters === 'function' ? adapters(lanes.mouse, lanes) : adapters;
  const pending = new Map<number, { controller: AbortController; release: boolean }>();
  const unsettled = new Set<AbortController>(); // at most two active plus two irreversibly cancelled calls
  const retireData = () => {
    retired = true; consumer?.retire(); // Synchronous shared fence, including callbacks no longer in either collection.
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
      const kind = typeof m.type === 'string' ? kinds.get(m.type.replace(/-(live|cancelled)$/, '')) : undefined;
      if (kind && (m.type === 'mouse' || m.type === 'keyboard')) {
        const entry = kind.pending.get(m.slot);
        if (!entry || entry.seq !== m.seq) return; // a late answer for a superseded association
        kind.pending.delete(m.slot);
        if (entry.aborted) return;
        if (typeof m.error === 'string') entry.reject(new RecordedInputError(m.error));
        else entry.resolve({ dispatched: Number(m.dispatched) || 0, prevented: m.prevented === true, resynced: m.resynced === true });
        return;
      }
      if (kind && /-(live|cancelled)$/.test(m.type)) {
        for (const listener of [...kind.listeners]) listener({ type: m.type, ...(typeof m.reason === 'string' ? { reason: m.reason } : {}) });
        return;
      }
      if (p.type === 'bind') {
        check(!retired && !consumer && p.permit && Object.keys(p).length === 3, 'consumer-conflict');
        permit = recordedInputCopy(p.permit, 8192); consumer = new ManagedRecordedInputConsumer(permit, kindAdapters);
        send({ type: 'ready', supported: consumer.supported(), ...(consumer.stateRecords() ? { stateRecords: 1 } : {}) }); return;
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
      lastId = id; const controller = new AbortController(); unsettled.add(controller); pending.set(id, { controller, release: r.role === 'control' && r.action === 'release' });
      void consumer.request(r, controller.signal).then(ack => {
        if (!controller.signal.aborted) send({ type: 'reply', id, ack });
      }, error => {
        if (!controller.signal.aborted) send({ type: 'reply', id, error: error instanceof RecordedInputError ? error.code : 'consumer-failed' });
      }).catch(() => {
        retireData();
      }).finally(() => { pending.delete(id); unsettled.delete(controller); });
    } catch (error) {
      // Protocol faults never fabricate an applied result or return credit.
      retireData();
      if (consumer) { try { send({ type: 'fault', error: error instanceof RecordedInputError ? error.code : 'native-protocol' }); } catch {} }
    }
  };
  if (!listen.call(bridge, receive)) return null;
  return Object.freeze({
    supported: (): RecordedInputTarget['supported'] => consumer?.supported() ?? [],
    refreshSupport() { if (consumer && !retired && !disposed) send({ type: 'support', supported: consumer.supported(), ...(consumer.stateRecords() ? { stateRecords: 1 } : {}) }); },
    acknowledgeLiveResync(identity: RecordedInputIdentity, kind: string) { acknowledge(identity, kind); },
    dispose() { if (disposed) return; retireData(); try { send({ type: 'fault', error: 'consumer-disposed' }); } catch {} disposed = true; for (const active of unsettled) active.abort('consumer-retired'); pending.clear();
      for (const k of kinds.values()) { for (const entry of k.pending.values()) if (!entry.aborted) { entry.aborted = true; entry.reject(new RecordedInputError('consumer-retired')); } k.pending.clear(); k.listeners.clear(); } },
  });
}
