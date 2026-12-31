// Intent: moving the run's hands-delivery members into the run feature changes no behavior: a run's end retires its
// live hands, host observer, native hand policy, controller assets and run scope together.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { handProfile } from '@app/runtime/core';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { RunHandsDelivery, type NativeHandObserver, type RunHandsDeliveryPorts } from '../src/features/run/hands-delivery.ts';
import { LiveHands } from '../src/hands-live.ts';

test('ending a run retires its live hands, observer, native policy, assets and scope', async t => {
  const folder = await temporaryDirectory(t, { prefix: 'run-hands-delivery' });
  await fs.writeFile(path.join(folder, 'asset.bin'), 'controller asset');
  const live = new LiveHands(handProfile(), 'a'.repeat(64));
  const state = { live: live as LiveHands | null, observer: null as NativeHandObserver | null, policy: 'native' as 'off' | 'native' | null, assets: { route: '/assets', folder } as { route: string; folder: string } | null, cleanup: Promise.resolve() };
  const cleared: string[] = [], retired: string[] = [];
  let observerClosed = false;
  state.observer = { live, url: 'ws://host/', close: () => { observerClosed = true; } };
  const delivery = new RunHandsDelivery({
    runner: { busy: true, state: () => ({ phase: 'running', channelUrl: 'ws://host/' }) }, handSessions: () => ({ live: null }), correctionArtifacts: { retire: id => { retired.push(id); } },
    activeHandPresetId: () => 'default', sessionHandPresetId: () => 'default', activeHandSource: () => null,
    currentRunHands: () => null, requireRunHands: () => { throw new Error('not a run preset'); },
    liveHands: () => state.live, setLiveHandsField: next => { state.live = next; }, setRunHands: run => { if (run) assert.fail('a run end sets no run hands'); cleared.push('runHands'); },
    nativeHandObserver: () => state.observer, setNativeHandObserver: next => { state.observer = next; },
    nativeHandPolicy: () => state.policy, clearNativeHandPolicy: () => { state.policy = null; }, nativeHandSocket: () => WebSocket,
    takeControllerAssets: () => { const assets = state.assets; state.assets = null; return assets; }, setControllerAssetsCleanup: cleanup => { state.cleanup = cleanup; },
    clearHeadsetShot: () => { cleared.push('headsetShot'); }, cancelHeadsetEyes: () => { cleared.push('eyes'); },
    clearPreviewProjection: () => { cleared.push('preview'); }, clearActiveRun: () => { cleared.push('activeRun'); }, clearRunSettings: () => { cleared.push('settings'); },
  } satisfies RunHandsDeliveryPorts);
  assert.equal(delivery.handsDelivery('default').deliveryState, 'pending');
  delivery.endRun();
  await state.cleanup;
  assert.equal(state.live, null);
  assert.equal(state.policy, null);
  assert.equal(observerClosed, true);
  assert.equal(state.observer, null);
  assert.deepEqual(retired, [live.envelope.runId]);
  assert.deepEqual(cleared.sort(), ['activeRun', 'eyes', 'headsetShot', 'preview', 'runHands', 'settings']);
  await assert.rejects(fs.access(folder));
  assert.equal(delivery.handsDelivery('default').deliveryState, 'saved');
});
