// Managed Desktop keyboard kind adapter. Decides only digital state and the one delivery route of each record; actual
// input is native CEF key/IME input whose completion is the private document guard's dispatch receipt. No DOM event
// synthesis, OS injection, OS key polling or clipboard access.
import type { ManagedInputBoundary, ManagedInputKindAdapter } from './managed-recorded-input.ts';
import type { NativeKeyboardEffect, NativeKeyboardLane } from './recorded-input-native.ts';
import { recordedInputAssert as check, type RecordedInputIdentity, type RecordedInputStateRecord, type RecordedKeyboard } from './recorded-input.ts';
import { RECORDED_KEYBOARD_ROUTE, RecordedKeyboardState, recordedKeyboardRefusal, type RecordedKeyboardEffect } from './recorded-keyboard-source.ts';

export interface NativeKeyboardAdapterHooks {
  /** Source-scoped SDK cancellation (no activation); called before native cancellation. */
  cancel?(reason: string): void;
  /** Current sink availability; false refuses adoption instead of omitting the track. */
  available?(): { available: boolean; reason: string };
}
type Status = 'ready' | 'gap';
type CheckpointState = Extract<RecordedInputStateRecord, { action: 'checkpoint' }>['state'];
const NEUTRAL: CheckpointState = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };

/** The native packet of one model effect: native re-validates it against the exact forwarded record. */
function nativeEffect(effect: Exclude<RecordedKeyboardEffect, { type: 'cancel' }>): NativeKeyboardEffect {
  if (effect.type === 'key') {
    const { type: _, transactionId: _t, route: _r, modifiers: _m, ...input } = effect.input as any;
    return { type: 'key', ...input, modifiers: effect.modifiers };
  }
  if (effect.type === 'char') return { type: 'char', text: effect.text };
  return { type: 'ime', action: effect.action, text: effect.text };
}

export function createNativeKeyboardAdapter(lane: NativeKeyboardLane, hooks: NativeKeyboardAdapterHooks = {}): ManagedInputKindAdapter & { dispose(): void } {
  let state: RecordedKeyboardState | null = null, trackId = '', awaiting: RecordedInputIdentity | null = null;
  const identity = (b: ManagedInputBoundary): RecordedInputIdentity => {
    const r = b.request; return { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch };
  };
  const status = (): Status => state?.snapshot().known ? 'ready' : 'gap';
  const cancel = async (b: ManagedInputBoundary, reason: string) => {
    state?.neutralize(reason); hooks.cancel?.(reason);
    b.assertCurrent(); await lane.dispatch({ slot: 'cancel' }, b.signal); b.assertCurrent();
  };
  /** `carried`: the record is a key/text record native holds as this operation's data (otherwise cancel on its slot). */
  const apply = async (b: ManagedInputBoundary, effects: RecordedKeyboardEffect[], carried: boolean) => {
    for (const effect of effects) {
      b.assertCurrent();
      if (effect.type === 'cancel') { hooks.cancel?.(effect.reason); await lane.dispatch({ slot: carried ? 'data' : 'cancel', ...(carried ? { cancel: effect.reason } : {}) }, b.signal); }
      else {
        const result = await lane.dispatch({ slot: 'data', effect: nativeEffect(effect) }, b.signal);
        // A consumed keydown: the browser drops its characters, and so does the model's CHAR.
        if (effect.type === 'key' && effect.input.action === 'down' && result.prevented) state?.keyPrevented();
      }
      b.assertCurrent();
    }
  };
  const off = lane.onEvent(event => {
    if (event.type === 'keyboard-cancelled') { state?.neutralize(event.reason ?? 'blur'); hooks.cancel?.(event.reason ?? 'blur'); return; }
    if (event.type === 'keyboard-live' && awaiting) { const id = awaiting; awaiting = null; try { lane.acknowledgeLiveResync(id); } catch { /* lease already gone */ } }
  });
  return {
    kind: 'keyboard',
    stateRecords: 1,
    support: () => { const a = hooks.available?.() ?? { available: true, reason: '' }; return [{ schema: RECORDED_KEYBOARD_ROUTE.schema, mode: RECORDED_KEYBOARD_ROUTE.mode, available: a.available, reason: a.available ? '' : a.reason }]; },
    prepare(b) {
      b.assertCurrent();
      // One Desktop keyboard: several tracks cannot be merged or dropped.
      check(b.tracks.length === 1, 'keyboard-tracks-unrepresentable');
      const t = b.tracks[0];
      check(t.schema === RECORDED_KEYBOARD_ROUTE.schema && t.mode === RECORDED_KEYBOARD_ROUTE.mode && t.units === 'utf16' && t.stage === 'accepted-app-input', 'unsupported-mode');
      return undefined;
    },
    gate(b) {
      b.assertCurrent(); awaiting = null; trackId = b.tracks[0].trackId;
      state = new RecordedKeyboardState(); state.restore(b.tracks[0].initialState ?? NEUTRAL);
      return undefined;
    },
    async adopt(b) { await cancel(b, 'adopt'); },
    async consume(b) {
      check(state, 'source-unavailable');
      const event = b.request.event!, d = event.data, silent = b.request.silent === true;
      if (d.type === 'key' || d.type === 'text' || d.type === 'boundary') {
        if (!silent) { const refusal = recordedKeyboardRefusal(d as RecordedKeyboard); check(refusal === null, refusal ?? 'invalid-input'); }
        await apply(b, state.apply(d as RecordedKeyboard, silent), d.type !== 'boundary');
      } else if (d.type === 'state') await apply(b, state.state(d as RecordedInputStateRecord, silent), false);
      else if (d.type === 'gap') await apply(b, state.gap(d.throughSequence, d.reason, silent), false);
      else check(false, 'invalid-input');
      return status();
    },
    async control(b) {
      check(state, 'source-unavailable');
      const action = b.request.action;
      if (action === 'pause' || action === 'seek' || action === 'range') await cancel(b, action);
      if (action === 'seek' || action === 'range') {
        const checkpoint = b.request.checkpoints?.find(c => c.trackId === trackId);
        // Bounded checkpoint state is blocked history: never restored as downs, characters or a composition.
        state.restore((checkpoint?.state as CheckpointState | undefined) ?? { known: false });
      }
      return status();
    },
    async release(b) {
      state?.neutralize('release'); hooks.cancel?.('release');
      const result = await lane.dispatch({ slot: 'cancel', release: true }, b.signal);
      state = null; awaiting = result.resynced ? null : identity(b);
      return { resynced: result.resynced };
    },
    dispose() { off(); state = null; awaiting = null; },
  };
}
