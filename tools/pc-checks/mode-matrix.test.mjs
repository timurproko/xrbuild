import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixResults, summarize } from './mode-matrix.mjs';
import { partsFor } from './parts.mjs';

// XR2-963: the Headset VR and MR steps the Debug Tests list, in the order All steps runs them.
test('Headset VR and MR lists every Cable and Wi-Fi, XR Build Dev and Meta Browser, Dev server and Built lane, then the native reference', () => {
  assert.deepEqual(partsFor('mode').map(p => p.name), [
    'Cable · XR Build Dev · Dev server', 'Cable · XR Build Dev · Built', 'Cable · Meta Browser (manual) · Dev server', 'Cable · Meta Browser (manual) · Built',
    'Wi-Fi · XR Build Dev · Dev server', 'Wi-Fi · XR Build Dev · Built', 'Wi-Fi · Meta Browser (manual) · Dev server', 'Wi-Fi · Meta Browser (manual) · Built',
    'Native VR reference']);
});

test('one appearance reads as frame-time percentiles, the refresh rate its page rate points to and the frames missed against it', () => {
  const pageFps = [90, 90, 90, 89, 90, 72, 90, 90, 90, 90], frameMs = [11.1, 11.1, 11.2, 11.3, 11.1, 13.9, 11.1, 11.2, 11.1, 11.1];
  const s = summarize(pageFps.map((rate, t) => ({ t, pageFps: rate, frameMs: frameMs[t] })));
  // Ten 1 s readings: sorted frame times end 11.2, 11.2, 11.3, 13.9; the 90th percentile page rate is 90; one second ran at 72 and one at 89.
  assert.deepEqual({ seconds: s.seconds, p50: s.p50, p95: s.p95, p99: s.p99, refresh: s.refresh, missed: s.missed, slowSeconds: s.slowSeconds }, { seconds: 10, p50: 11.1, p95: 13.9, p99: 13.9, refresh: 90, missed: 19, slowSeconds: 0 });
  assert.equal(summarize([{ t: 0, pageFps: null, frameMs: null }]), null);
});

test('the log names a skipped lane, lists each switch and compares VR in the switchable session with native VR', () => {
  const vr = (frameMs, rates, name = 'VR (at start)') => ({ name, mode: 'vr', samples: rates.map((pageFps, t) => ({ t, pageFps, frameMs: frameMs[t] })) });
  const measured = { name: 'Cable · XR Build Dev · Dev server', lane: 'XR Build Dev', through: 'XR Build Dev', drawn: true, stillRunning: true, switches: [{ mode: 'mr', elapsedMs: 412 }, { mode: 'vr', elapsedMs: 380 }],
    phases: [vr([11.1, 11.1, 11.1, 11.1, 12.5], [90, 90, 90, 90, 80])] };
  const skipped = { name: 'Wi-Fi · Meta Browser (manual) · Built', lane: 'Meta Browser', skipped: 'No Quest answered over Wi-Fi.' };
  const native = { name: 'Native VR reference (Cable · XR Build Dev · Dev server)', through: 'XR Build Dev', drawn: true, unavailable: 'This app does not allow passthrough background switching.',
    phases: [vr([11.1, 11.1, 11.1, 11.1, 11.1], [90, 90, 90, 90, 90], 'VR (native session)')] };
  const text = matrixResults([measured, skipped], native).join('\n');
  assert.match(text, /Wi-Fi · Meta Browser \(manual\) · Built: skipped, No Quest answered over Wi-Fi\./);
  assert.match(text, /Live switch to MR: confirmed in 412 ms\n\s+Live switch to VR: confirmed in 380 ms/);
  assert.match(text, /VR \(at start\): frame time p50 11\.1 ms \/ p95 12\.5 ms \/ p99 12\.5 ms, refresh 90 Hz \(page 90\.0 fps median\), missed frames 10 \(2\.2% of 450\)/);
  assert.match(text, /Cable · XR Build Dev · Dev server: VR against native VR: p50 \+0\.0 ms, p95 \+1\.4 ms, missed frames \+2\.2 points, refresh 90 against 90 Hz/);
  assert.match(text, /Lanes measured: 1 of 2 begun\. Skipped, not passed: Wi-Fi · Meta Browser \(manual\) · Built\./);
  assert.match(matrixResults([measured], null).join('\n'), /the Native VR reference step did not run in this log/);
});
