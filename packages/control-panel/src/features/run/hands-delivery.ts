import fs from 'node:fs/promises';
import { log } from '../../env.ts';
import type { HandProviderKey } from '../../hand-providers.ts';
import type { HandCorrectionArtifacts } from '../../hand-correction-artifacts.ts';
import type { HandSessions } from '../../hand-session.ts';
import { HandsRunOverrides, isRunHandsId, type HandsRunContext } from '../../hands-run-overrides.ts';
import { LiveHands, observeHandProfile, sendHandProfile } from '../../hands-live.ts';
import type { RunState } from '../../host-runner.ts';

export interface NativeHandObserver { live: LiveHands; url: string; close: () => void }

/**
 * The run's live hands and what ends with the run. Panel owns the fields. The live hands, observer, native hand policy,
 * socket and preset ids are read when used, so a test that assigns those Panel members is seen. The runner
 * and correction artifacts are captured when Panel is built: a test stubs methods on them, never replaces the object.
 */
export interface RunHandsDeliveryPorts {
  runner: { readonly busy: boolean; state(): Pick<RunState, 'phase' | 'channelUrl'> };
  handSessions(): Pick<HandSessions, 'live'>;
  correctionArtifacts: Pick<HandCorrectionArtifacts, 'retire'>;
  activeHandPresetId(): string;
  sessionHandPresetId(): string;
  activeHandSource(): HandProviderKey | null;
  currentRunHands(): HandsRunOverrides | null;
  requireRunHands(id: unknown): HandsRunOverrides;
  liveHands(): LiveHands | null;
  setLiveHandsField(live: LiveHands | null): void;
  setRunHands(run: HandsRunOverrides | null): void;
  nativeHandObserver(): NativeHandObserver | null;
  setNativeHandObserver(observer: NativeHandObserver | null): void;
  nativeHandPolicy(): 'off' | 'native' | null;
  clearNativeHandPolicy(): void;
  nativeHandSocket(): typeof WebSocket;
  takeControllerAssets(): { route: string; folder: string } | null;
  setControllerAssetsCleanup(cleanup: Promise<void>): void;
  clearHeadsetShot(): void;
  cancelHeadsetEyes(): void;
  clearPreviewProjection(): void;
  clearActiveRun(): void;
  clearRunSettings(): void;
}

export class RunHandsDelivery {
  private readonly ports: RunHandsDeliveryPorts;
  constructor(ports: RunHandsDeliveryPorts) { this.ports = ports; }

  handsDelivery(presetId = 'default') {
    const p = this.ports, liveHands = p.liveHands(), session = p.handSessions().live;
    const targets = [(p.activeHandPresetId() === presetId || p.currentRunHands()?.id === presetId) && p.runner.busy && liveHands ? { target: 'App', delivery: liveHands.delivery, state: liveHands.deliveryState } : null,
      p.sessionHandPresetId() === presetId && session ? { target: 'Hands', delivery: session.delivery, state: session.deliveryState } : null].filter((v): v is NonNullable<typeof v> => !!v);
    const deliveryState = targets.some(t => t.state === 'failed') ? 'failed' : targets.some(t => t.state === 'pending') ? 'pending' : targets.length ? 'applied' : 'saved';
    return { delivery: targets.length > 1 ? targets.map(t => `${t.target}: ${t.delivery}`).join('; ') : targets[0]?.delivery ?? 'Saved for next launch', deliveryState, targets };
  }

  correctionDelivery(id: string) {
    const p = this.ports;
    const session = p.handSessions().live;
    const live = p.sessionHandPresetId() === id && session ? session : isRunHandsId(id) ? p.requireRunHands(id).live : p.activeHandPresetId() === id && p.runner.busy ? p.liveHands() : null;
    if (!live) return null;
    const e = live.envelope;
    // The layers the run was told to apply, in run order, each by its key; every layer's card reads its own entry.
    return { runId: e.runId, savedRevision: e.revision, layers: e.correction?.layers.map(l => l.key) ?? [],
      outcome: live.correctionState?.status ?? null, requestedGeneration: e.sequence + 1, appliedGeneration: live.deliveryState === 'applied' ? e.sequence + 1 : 0,
      phase: live.deliveryState === 'failed' ? 'Failed' : live.deliveryState === 'pending' ? 'Preparing' : 'Ready', reason: live.deliveryState === 'failed' ? live.delivery : '' };
  }

  setLiveHands(live: LiveHands | null, postprocessing?: unknown, context?: HandsRunContext, correction?: unknown): void {
    const p = this.ports, previous = p.liveHands();
    if (previous === live) return;
    if (previous) p.correctionArtifacts.retire(previous.envelope.runId);
    previous?.close(); p.nativeHandObserver()?.close(); p.setNativeHandObserver(null); p.setLiveHandsField(live);
    p.setRunHands(live ? new HandsRunOverrides(live, p.activeHandSource(), postprocessing, context ?? { projectId: '', projectName: 'Running app', presetId: p.activeHandPresetId(), presetName: 'Default' }, correction) : null);
  }

  /** What a run was admitted with and every temporary change made in it go with the run. */
  endRun(): void {
    const p = this.ports, assets = p.takeControllerAssets();
    if (assets) p.setControllerAssetsCleanup(fs.rm(assets.folder, { recursive: true, force: true, maxRetries: 3 }).catch(error => { log(`Controller asset cleanup failed: ${error.message}`); }));
    p.clearHeadsetShot(); p.cancelHeadsetEyes(); p.clearNativeHandPolicy(); this.setLiveHands(null); p.clearPreviewProjection(); p.clearActiveRun(); p.clearRunSettings();
  }

  async deliverRunHands(live: LiveHands): Promise<void> {
    const p = this.ports;
    if (p.nativeHandPolicy() === null) return; // Browser consumer polls its existing run-bound channel.
    const expected = live.envelope;
    try {
      const channel = p.runner.state().channelUrl;
      if (!channel) throw new Error('Running host channel is unavailable. Retry or relaunch.');
      live.acknowledge(await sendHandProfile(channel, expected, p.nativeHandSocket()));
    } catch (error) { if (live.envelope === expected) live.fail((error as Error).message); }
  }

  syncNativeHandObserver(state: Pick<RunState, 'phase' | 'channelUrl'>): void {
    const p = this.ports, live = p.liveHands();
    const url = live && p.nativeHandPolicy() !== null && (state.phase === 'starting' || state.phase === 'running') ? state.channelUrl : null;
    const current = p.nativeHandObserver();
    if (current && (current.live !== live || current.url !== url)) { current.close(); p.setNativeHandObserver(null); }
    if (live && url && !p.nativeHandObserver()) p.setNativeHandObserver({ live, url, close: observeHandProfile(url, live, p.nativeHandSocket()) });
  }
}
