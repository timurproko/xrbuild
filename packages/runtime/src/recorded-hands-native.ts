// Managed hands use the app's own ingress/source/contact barrier, never a second hand pipeline.
import type { ManagedInputBoundary, ManagedInputKindAdapter } from './managed-recorded-input.ts';
import type { NativeHandsLane } from './recorded-input-native.ts';
import type { HandFrameIngress } from './hand-source.ts';
import { RecordedHandSource } from './recorded-hand-source.ts';
import { LiveHandFence } from './live-hand-fence.ts';
import { recordedInputAssert as check, type RecordedInputIdentity } from './recorded-input.ts';

export function createNativeHandsAdapter(lane: NativeHandsLane, ingress: HandFrameIngress, hooks: {
  wallNow?: () => number; resetInteraction(): void; paused?(): boolean; observed?(ids: number[]): void;
  scheduleCleanup?(fn: () => void): () => void;
}): ManagedInputKindAdapter & {
  readonly source: RecordedHandSource; readonly active: boolean;
  sample(): ReturnType<RecordedHandSource['sample']>; live(sequence: number, capturePageMs: number, uncertaintyMs: number): boolean;
  setPaused(paused: boolean): void; dispose(): void;
} {
  const now = hooks.wallNow ?? (() => performance.now()), fence = new LiveHandFence(now);
  const source = new RecordedHandSource(ingress, { wallNow: now, resetInteraction: hooks.resetInteraction });
  let warming = false, paused = hooks.paused?.() ?? false, anchor = 0, wall = now(), position = 0, out = Infinity, frontier: number | undefined;
  let awaiting: RecordedInputIdentity | null = null, cancelDeadline: (() => void) | null = null;
  const stopDeadline = () => { cancelDeadline?.(); cancelDeadline = null; };
  const clock = () => Math.max(position, Math.min(out, frontier ?? Infinity, anchor + (!paused && !warming ? Math.max(0, now() - wall) : 0)));
  const sample = () => { if (!source.active || warming) return []; position = clock(); return source.sample(position); };
  const updateClock = (b: ManagedInputBoundary) => {
    const r = b.request, offsets = Object.values(r.nextInputOffsets ?? {});
    check(Number.isFinite(r.positionMs) && Number.isFinite(r.outMs) && offsets.every(next => Number.isFinite(next) && next >= r.positionMs && next < r.outMs), 'event-frontier');
    // Per-kind frontiers preserve sampling safety, but a missing due event of ANY
    // admitted kind must clamp the one shared input clock. Other-kind applied
    // events advance this boundary without entering the hand observation pipeline.
    anchor = Math.max(position, r.positionMs); wall = now(); out = r.outMs; frontier = offsets.length ? Math.min(...offsets) : undefined;
  };
  const setPaused = (value: boolean) => {
    // Pause keeps continuous holds frozen. Resume cancels them without activation and requires
    // later visible neutral evidence; the pre-Pause capture cannot re-arm a derived DOM press.
    if (source.active && paused && !value) hooks.resetInteraction();
    if (source.active && !warming && !paused) sample();
    paused = value; anchor = position; wall = now(); source.setPaused(value && !warming); fence.setPaused(value);
  };
  const clear = (unverified = false) => {
    stopDeadline(); source.release(); warming = false;
    if (unverified) fence.failOpen(); else fence.release(hooks.paused?.() ?? paused);
  };
  const off = lane.onEvent(event => {
    if (event.type === 'hands-retired') {
      if (!source.active || cancelDeadline) return;
      const finish = () => { clear(true); awaiting = null; };
      cancelDeadline = hooks.scheduleCleanup ? hooks.scheduleCleanup(finish) : (() => {
        const timer = setTimeout(finish, 5000); return () => clearTimeout(timer);
      })();
    } else {
      const tentative = !source.active;
      clear(event.type === 'hands-cancelled'); awaiting = null;
      // A mixed adoption can still be waiting for another kind's takeover. Native
      // already owns this tentative kind, but RecordedHandSource has not reset yet.
      // Its token-bound cleanup must cancel the prior live hold too, without click.
      if (tentative) { ingress.reset(ingress.inputClock()); hooks.resetInteraction(); }
      if (event.type === 'hands-lost') lane.completeLost(event.token); // actual cleanup, no render tick
    }
  });
  return {
    kind: 'hands', stateRecords: 1, source,
    get active() { return source.active; }, sample, setPaused,
    support: () => [{ schema: 'provider-hands-v1', mode: 'raw', available: ingress.policy === 'native', reason: ingress.policy === 'native' ? '' : 'hands-disabled' }],
    prepare(b) { b.assertCurrent(); check(b.tracks.length === 1, 'hands-tracks-unrepresentable'); const t = b.tracks[0];
      check(ingress.policy === 'native' && t.schema === 'provider-hands-v1' && t.mode === 'raw' && t.units === 'panel-metres' && t.stage === 'provider-publication', 'unsupported-mode'); },
    gate(b) { b.assertCurrent(); stopDeadline(); awaiting = null; fence.mute(); paused = hooks.paused?.() ?? paused;
      warming = true; position = b.request.positionMs; updateClock(b); source.reset(position, String(b.request.timelineEpoch)); },
    async adopt(b) { b.assertCurrent(); },
    async consume(b) {
      b.assertCurrent(); const event = b.request.event!, silent = b.request.silent === true;
      source.consume(event, b.tracks[0], silent);
      if (!silent) { position = Math.max(position, event.offsetMs); updateClock(b); if (event.data.type === 'hands') hooks.observed?.(event.data.frame.hands.map(h => h.id)); }
      return event.data.type === 'gap' ? 'gap' : 'ready';
    },
    advanceClock(b) { b.assertCurrent(); updateClock(b); },
    async control(b) {
      b.assertCurrent(); const action = b.request.action;
      if (action === 'seek' || action === 'range') { warming = true; position = b.request.positionMs; source.reset(position, String(b.request.timelineEpoch)); updateClock(b); }
      else if (action === 'reconstructionComplete') { source.reconstructionComplete(); warming = false; updateClock(b); sample(); source.setPaused(paused); }
      else {
        // Apply the broker's acknowledged position before freezing the strict shared source.
        if (action === 'pause' && !warming) { source.setPaused(false); updateClock(b); position = Math.max(position, b.request.positionMs); source.sample(position); paused = true; source.setPaused(true); fence.setPaused(true); }
        else { if (action === 'resume') setPaused(false); updateClock(b); }
      }
      return 'ready';
    },
    async release(b) {
      b.assertCurrent(); clear();
      const r = b.request; awaiting = { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch };
      await lane.dispatch({ slot: 'cancel', release: true }, b.signal); b.assertCurrent();
      return { resynced: false }; // the first fresh post-release/post-Resume live observation completes this
    },
    live(sequence, capturePageMs, uncertaintyMs) {
      const returning = fence.awaiting, admitted = fence.admit(sequence, capturePageMs, uncertaintyMs);
      if (admitted && returning && awaiting) {
        // The native binding retains early proof until cleanup has installed awaiting-resync.
        // A genuine mismatch is an error, not permission to discard the only fresh observation.
        lane.acknowledgeLiveResync(awaiting); awaiting = null;
      }
      return admitted;
    },
    dispose() { off(); clear(true); awaiting = null; },
  };
}
