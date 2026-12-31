import test from 'node:test';
import assert from 'node:assert/strict';
import { framesBetween, MODE_LANES, matrixResults, summarize } from './mode-matrix.mjs';
import { partsFor } from './parts.mjs';

// XR2-963: the Headset VR and MR steps the Debug Tests list, in the order All steps runs them.
test('Headset VR and MR lists every Cable and Wi-Fi, XR Build Dev and Meta Browser, Dev server and Built lane, then the native reference', () => {
  assert.deepEqual(partsFor('mode').map(p => p.name), [
    'Cable · XR Build Dev · Dev server', 'Cable · XR Build Dev · Built', 'Cable · Meta Browser (manual) · Dev server', 'Cable · Meta Browser (manual) · Built',
    'Wi-Fi · XR Build Dev · Dev server', 'Wi-Fi · XR Build Dev · Built', 'Wi-Fi · Meta Browser (manual) · Dev server', 'Wi-Fi · Meta Browser (manual) · Built',
    'Native VR reference']);
});

test('only the cable XR Build Dev Dev server lane starts in saved MR as well as saved VR', () => {
  assert.deepEqual(MODE_LANES.filter(l => l.starts.includes('mr')).map(l => l.id), ['cable-xr-dev']);
  assert.ok(MODE_LANES.every(l => l.starts[0] === 'vr'));
});

test('without a frame histogram, one appearance reads as per-second frame-time percentiles, the refresh rate its page rate points to and the frames missed against it', () => {
  const pageFps = [90, 90, 90, 89, 90, 72, 90, 90, 90, 90], frameMs = [11.1, 11.1, 11.2, 11.3, 11.1, 13.9, 11.1, 11.2, 11.1, 11.1];
  const s = summarize(pageFps.map((rate, t) => ({ t, pageFps: rate, frameMs: frameMs[t] })));
  // Ten 1 s readings: sorted frame times end 11.2, 11.2, 11.3, 13.9; the 90th percentile page rate is 90; one second ran at 72 and one at 89.
  assert.deepEqual({ source: s.source, count: s.count, p50: s.p50, p95: s.p95, p99: s.p99, refresh: s.refresh, missed: s.missed, slow: s.slow }, { source: 'seconds', count: 10, p50: 11.1, p95: 13.9, p99: 13.9, refresh: 90, missed: 19, slow: 0 });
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
  assert.match(text, /VR \(at start\): frame time p50 11\.1 ms \/ p95 12\.5 ms \/ p99 12\.5 ms over 5 per-second readings \(the page sent no frame histogram\), refresh 90 Hz \(page rate\), missed frames 10 \(2\.2% of 450\), 0 of 5 s over 1\.5 intervals/);
  assert.match(text, /Cable · XR Build Dev · Dev server: VR against native VR: p50 \+0\.0 ms, p95 \+1\.4 ms, missed frames \+2\.2 points, refresh 90 against 90 Hz/);
  assert.match(text, /Lanes measured: 1 of 2 begun\. Skipped, not passed: Wi-Fi · Meta Browser \(manual\) · Built\./);
  assert.match(matrixResults([measured], null).join('\n'), /the Native VR reference step did not run in this log/);
});

// XR2-963: single slow frames must show, so the page's own per-frame histogram is read when it sends one.
test('the frames between two page reports give per-frame percentiles and the frames missed against the session refresh rate', () => {
  const first = { seq: 1, frameRate: 90, bins: [[22, 100], [23, 10]] }, last = { seq: 5, frameRate: 90, bins: [[22, 900], [23, 160], [24, 30], [45, 20]] };
  const s = summarize([], framesBetween(first, last));
  // 800, 150, 30 and 20 frames in the 11.0, 11.5, 12.0 and 22.5 ms bins: 1000 frames, the last 20 of about two 11.1 ms intervals each.
  assert.deepEqual({ source: s.source, count: s.count, p50: s.p50, p95: s.p95, p99: s.p99, refresh: s.refresh, refreshFrom: s.refreshFrom, missed: s.missed, slow: s.slow },
    { source: 'frames', count: 1000, p50: 11.25, p95: 11.75, p99: 22.75, refresh: 90, refreshFrom: 'session', missed: 20, slow: 20 });
  assert.match(matrixResults([{ name: 'A', lane: 'XR Build Dev', through: 'XR Build Dev', drawn: true, stillRunning: true, switches: [], unavailable: 'x', phases: [{ name: 'VR (at start)', mode: 'vr', samples: [], frames: framesBetween(first, last) }] }]).join('\n'),
    /VR \(at start\): frame time p50 11\.3 ms \/ p95 11\.8 ms \/ p99 22\.8 ms over 1000 frames, refresh 90 Hz \(session\), missed frames 20 \(2\.0% of 1020\), 20 frames over 1\.5 intervals/);
});
