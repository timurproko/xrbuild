// Managed Desktop mouse kind adapter. Decides only digital state; actual input is native CEF input whose
// completion is the private document guard's dispatch receipt. No DOM event synthesis or OS injection.
import type { ManagedInputBoundary, ManagedInputKindAdapter } from './managed-recorded-input.ts';
import type { NativeMouseLane } from './recorded-input-native.ts';
import { recordedInputAssert as check, type RecordedInputIdentity, type RecordedInputStateRecord, type RecordedMouse } from './recorded-input.ts';
import { RECORDED_MOUSE_ROUTE, RecordedMouseState, recordedMouseRefusal, type RecordedMouseEffect } from './recorded-mouse-source.ts';

export interface NativeMouseAdapterHooks {
  /** Source-scoped SDK cancellation (no release activation); called before native cancellation. */
  cancel?(reason: string): void;
  /** Current sink/mapping availability; false refuses adoption instead of omitting the track. */
  available?(): { available: boolean; reason: string };
}
type Status = 'ready' | 'gap' | 'awaiting-resync';
type CheckpointState = Extract<RecordedInputStateRecord, { action: 'checkpoint' }>['state'];
const NEUTRAL: CheckpointState = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };

export function createNativeMouseAdapter(lane: NativeMouseLane, hooks: NativeMouseAdapterHooks = {}): ManagedInputKindAdapter & { dispose(): void } {
  let state: RecordedMouseState | null = null, trackId = '', awaiting: RecordedInputIdentity | null = null;
  const identity = (b: ManagedInputBoundary): RecordedInputIdentity => {
    const r = b.request; return { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch };
  };
  const status = (): Status => state?.snapshot().known ? 'ready' : 'gap';
  const cancel = async (b: ManagedInputBoundary, reason: string, slot: 'data' | 'cancel' = 'cancel') => {
    state?.neutralize(reason); hooks.cancel?.(reason);
    b.assertCurrent(); await lane.dispatch({ slot, ...(slot === 'data' ? { cancel: reason } : {}) }, b.signal); b.assertCurrent();
  };
  const apply = async (b: ManagedInputBoundary, effects: RecordedMouseEffect[], pointer: boolean) => {
    for (const effect of effects) {
      b.assertCurrent();
      if (effect.type === 'pointer') await lane.dispatch({ slot: 'data', effect: { ...effect.input, modifiers: effect.modifiers } }, b.signal);
      else { hooks.cancel?.(effect.reason); await lane.dispatch({ slot: pointer ? 'data' : 'cancel', ...(pointer ? { cancel: effect.reason } : {}) }, b.signal); }
      b.assertCurrent();
    }
  };
  const off = lane.onEvent(event => {
    if (event.type === 'mouse-cancelled') { state?.neutralize(event.reason ?? 'blur'); hooks.cancel?.(event.reason ?? 'blur'); return; }
    if (event.type === 'mouse-live' && awaiting) { const id = awaiting; awaiting = null; try { lane.acknowledgeLiveResync(id); } catch { /* lease already gone */ } }
  });
  return {
    kind: 'mouse',
    stateRecords: 1,
    support: () => { const a = hooks.available?.() ?? { available: true, reason: '' }; return [{ schema: RECORDED_MOUSE_ROUTE.schema, mode: RECORDED_MOUSE_ROUTE.mode, available: a.available, reason: a.available ? '' : a.reason }]; },
    prepare(b) {
      b.assertCurrent();
      // One physical Desktop pointer: several tracks cannot be merged or dropped.
      check(b.tracks.length === 1, 'mouse-tracks-unrepresentable');
      const t = b.tracks[0];
      check(t.schema === RECORDED_MOUSE_ROUTE.schema && t.mode === RECORDED_MOUSE_ROUTE.mode && t.units === 'normalized-surface' && t.stage === 'accepted-app-input', 'unsupported-mode');
      return undefined;
    },
    gate(b) {
      b.assertCurrent(); awaiting = null; trackId = b.tracks[0].trackId;
      state = new RecordedMouseState(); state.restore(b.tracks[0].initialState ?? NEUTRAL);
      return undefined;
    },
    async adopt(b) { await cancel(b, 'adopt'); },
    async consume(b) {
      check(state, 'source-unavailable');
      const event = b.request.event!, d = event.data, silent = b.request.silent === true;
      if (d.type === 'pointer') {
        if (!silent) { const refusal = recordedMouseRefusal(d as RecordedMouse); check(refusal === null, refusal ?? 'invalid-input'); }
        await apply(b, state.apply(d as RecordedMouse, silent), true);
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
        // Bounded checkpoint state is blocked history: never restored as downs or capture.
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
