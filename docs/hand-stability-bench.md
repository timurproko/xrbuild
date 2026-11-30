# Offline hand skeleton stability benchmark

This developer tool compares recorded provider coordinates with **today's SDK defaults**, without changing runtime behavior. The SDK compatibility import resolves to the standalone runtime. There is no device, model, mesh fitter, host or server involved. Recorded provider poses are a reference, **not independent physical/anatomical ground truth**.

## Metrics

- Still jitter follows `packages/sdk/test/replay.ts`: index-tip second-difference RMS, `|c - 2b + a|`, over triples spanning at most 50 ms whose newest recorded tip speed is below 0.03 m/s. It is not a standard deviation or frame-rate-independent acceleration metric.
- Display-time lag error follows that replay definition too: shown index tip versus the interpolated recorded tip at capture time plus a 30 ms default lead. There is no interpolation outside the track or across gaps over 50 ms. Raw holds the capture coordinates; SDK filters and predicts. RMS/P95 are distances, not latency estimates in milliseconds.
- Bone variation is population standard deviation divided by mean length, computed separately for every continuous hand track and each of the canonical 20 edges (wrist to base plus three finger segments). Only finite, supported, nonzero bones enter CV; unsupported/degenerate counts are explicit. A new ID, handedness change, disappearance, clock reversal or gap over 50 ms splits tracks, so different anatomies cannot inflate one CV. Median/worst summaries do not replace the per-bone results.
- Joint-angle discontinuities cover the 15 internal finger bends. A jump exceeds `20 degrees + speed * dt / min adjacent bone length` (radians), capped at pi. Speed is the median displacement speed of supported wrist/finger bases, with at least three anchors. This deliberately cannot explain a fingertip spike by that fingertip's own speed. Counts, eligible transitions, magnitude P95/max, excess, unsupported/degenerate counts and speed statistics are reported. This is a heuristic, not an anatomical angle limit: fast articulation can still be flagged.

All sample counts/coverage are explicit. Empty measured sets are null, never convincing zeroes. Bone/angle histories do not cross identity/gap boundaries. Legacy fingertip metrics retain the existing replay's exact track-by-ID semantics for comparability.

## Adding a comparison variant

Test-side `packages/sdk/test/stability.ts` exports `Variant<S>`, `replayVariant`, `baselineMetrics` and `BUILTIN_VARIANTS`. A correction is an explicit-state pure function; it must not mutate its input frame or prior state. It must return a `HandsMessage` retaining identity, scores and capture clock, plus next state. The runner clones inputs and creates fresh SDK/correction state for each run. Correction state resets on roster/chirality changes or discontinuities; a corrector must not transfer learned state between identities. SDK's actual loss/grace behavior is not rewritten by this test adapter; coasting outputs are excluded from metrics.

```ts
const identity: Variant<number> = {
  name: 'identity + SDK',
  sdk: true, // false measures corrected provider frames without SDK processing
  correction: {
    initialState: () => 0,
    step: (frame, state) => ({ frame, state: state + 1 }),
  },
};
const shown = replayVariant(frames, identity, 30);
const result = baselineMetrics(replayVariant(frames, BUILTIN_VARIANTS[0]), shown, 30);
```

`provider raw` bypasses HandInput entirely; turning smoothing/prediction off is not equivalent because SDK admission and grace still run. A later refiner can be added before SDK through this seam without changing the metrics or loading plugin/device code. No refiner is included in the initial comparison.

## Deterministic faults and recovery

`stability-faults.ts` exports `faultSchedules`, `injectFault` and `faultRecovery`. Defaults use seed **12345**, a 32-bit integer PRNG, and independent fresh runs for each of 13 scenarios:

- Fingertip translated exactly **80 mm** in a seeded direction for **1/2/3 frames**.
- Joint score zero for **1/3/10 frames**, leaving its coordinates clean.
- Joint score zero with a **2 metre** finite garbage offset for **1/3/10 frames**.
- Four non-wrist joints of one finger offset together **80 mm** for **1/2/3 frames**.
- Whole hand translated **80 mm** for **one frame**.

Schedules preserve chosen hand/track/joints, frame indices, times and exact vectors. Eligibility requires contiguous supported target evidence, **100 ms pre-roll**, and **500 ms recovery plus display lead** after the first healthy frame. Missing eligible windows are explicit skipped results, not fabricated data. Different files can have different schedules even with the same seed; every variant of a file receives the same schedule. Fixtures are never changed.

Errors during each injected interval and the post-fault window compare all joints and affected joints against the **untouched recording at display time**. Output coordinates are scored even if output support is false, so zero-score garbage is not hidden. Same-variant excess is Euclidean deviation from the corresponding **clean-output run**, not subtraction of two scalar RMS values. It separates the fault response from ordinary smoothing/prediction lag, while clean-reference errors remain visible.

Recovery is the first of **three consecutive** eligible capture-index samples whose affected-joint deviations from that variant's clean output are all at most **2 mm**, within **500 ms**. Time zero is the first healthy capture after the injected interval. Missing output/reference breaks the good streak and never counts as recovery. Unrecovered means a full clean reference horizon was available without recovery; censored means the reference track ended early. Null recovery time is always accompanied by a status. Recovering promptly does not imply a low clean-reference lag error.
