# Offline hand skeleton stability benchmark

This developer tool compares recorded provider coordinates with **today's SDK defaults**, without changing runtime behavior. The SDK compatibility import resolves to the standalone runtime. There is no device, model, mesh fitter, host or server involved. Recorded provider poses are a reference, **not independent physical/anatomical ground truth**.

## Run

From the repository root, with Node 22+ (no app/native build):

```sh
node packages/sdk/test/stability-bench.ts --json results.json
node packages/sdk/test/stability-bench.ts packages/sdk/test/data/touch-2026-10-09.hands --seed 9 --lead 0 --drops 2,5 --json -
node --test packages/sdk/test/stability.test.ts packages/sdk/test/stability-faults.test.ts packages/sdk/test/stability-bench.test.ts packages/sdk/test/hand-signal.test.ts packages/sdk/test/provider-distances.test.ts
```

The first command prints tables and writes JSON to the requested disposable path. Use an external scratch folder for results; do not commit generated output. `--json -` emits only JSON on stdout, while errors go to stderr and exit nonzero. Without `--json`, the CLI only prints tables. It defaults to exactly the two named existing fixtures. `--help` lists options; invalid/duplicate flags fail. JSON carries a schema version, fixture basename/SHA-256/frame count, seed, effective SDK options, thresholds, units, sample coverage, per-track/per-bone values and every fault schedule/result. Distances in JSON are metres; readable tables convert them to millimetres and CV to percent. Missing/unsupported and degenerate counts remain in JSON.

## Metrics

- Still jitter follows `packages/sdk/test/replay.ts`: index-tip second-difference RMS, `|c - 2b + a|`, over triples spanning at most 50 ms whose newest recorded tip speed is below 0.03 m/s. It is not a standard deviation or frame-rate-independent acceleration metric.
- Display-time lag error follows that replay definition too: shown index tip versus the interpolated recorded tip at capture time plus a 30 ms default lead. There is no interpolation outside the track or across gaps over 50 ms. Raw holds the capture coordinates; SDK filters and predicts. RMS/P95 are distances, not latency estimates in milliseconds.
- Capture-reference distance additionally samples each variant at the **same capture time** (zero display lead),
  independently from the 30-ms-lead display run. All/still RMS, P95 and six joint-group distances use untouched
  provider support and finite coordinates, not fitted support: a displaced or held output cannot hide itself.
  Still capture distances use the same newest index-tip speed and <=50-ms triple gate, within continuous tracks.
  Missing outputs increment explicit eligible/missing denominators; empty measured sets stay null. These provider
  coordinates are not physical ground truth. The SDK's capture sample retains its actual smoothing behavior.
- Refiner anatomy diagnostics travel separately from acquisition evidence. JSON reports fallback/partial/finalized
  hand-frame counts, accepted update times/revisions/dimensions, and bone CV after splitting tracks at active
  anatomy revisions. Whole-track bone CV still includes calibration transitions. SDK-composed output can vary
  bone lengths even with an unchanged anatomy revision; neither CV proves physical accuracy.
- Bone variation is population standard deviation divided by mean length, computed separately for every continuous hand track and each of the canonical 20 edges (wrist to base plus three finger segments). Only finite, supported, nonzero bones enter CV; unsupported/degenerate counts are explicit. A new ID, handedness change, disappearance, clock reversal or gap over 50 ms splits tracks, so different anatomies cannot inflate one CV. Median/worst summaries do not replace the per-bone results.
- Joint-angle discontinuities cover the 15 internal finger bends. A jump exceeds `20 degrees + speed * dt / min adjacent bone length` (radians), capped at pi. Speed is the median displacement speed of supported wrist/finger bases, with at least three anchors. This deliberately cannot explain a fingertip spike by that fingertip's own speed. Counts, eligible transitions, magnitude P95/max, excess, unsupported/degenerate counts and speed statistics are reported. This is a heuristic, not an anatomical angle limit: fast articulation can still be flagged.

All sample counts/coverage are explicit. Empty measured sets are null, never convincing zeroes. Bone/angle histories do not cross identity/gap boundaries. Legacy fingertip metrics retain the existing replay's exact track-by-ID semantics for comparability.

Provider-convention and causal recording regressions can be run separately:

```sh
node --test packages/runtime/test/hand-refiner-convention.test.ts packages/runtime/test/hand-refiner-calibration.test.ts packages/runtime/test/hand-refiner-recordings.test.ts
```

The recording tests preserve clocks/identities/scores, omit invalid refiner score-domain frames without clamping,
assert meaningful measured-seed coverage and check clean still group RMS against explicit bounds. They are
acceptance tests, not proof that arbitrary provider joints are anatomical truth; a failing bound remains visible.
The unchanged post-seed still-group RMS bounds are wrist 10, MCP 8, thumb/PIP/DIP 12 and tips 15 mm. With kernel
`04fdead`, touch passes but rig fails: wrist 12.078, MCP 8.862, thumb 15.107, PIP 15.521, DIP 5.834 and tips
9.390 mm. The maintainer explicitly accepted publication of measured failures instead of loosening this test.
This remains an unresolved model/calibration quality gap, not a successful recording-accuracy acceptance.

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

`provider raw` bypasses HandInput entirely; turning smoothing/prediction off is not equivalent because SDK admission and grace still run. A later refiner can be added before SDK through this seam without changing the metrics or loading plugin/device code. The original comparison included no refiner. The opt-in `packages/sdk/test/hand-refiner-variants.ts` now
adds fixed-8-mm, adaptive scalar-noise and continuity-off capture estimates, plus explicitly labeled SDK
compositions. It does not activate correction or supply display prediction. See [measured before/after results](hand-refiner-results.md), including the cases where refiner quality remains worse than today's SDK.

### Direction-preserving bone stabilizer

`packages/sdk/test/hand-bone-stabilizer-variants.ts` adds capture-only and SDK-composed columns without changing the two built-ins. It preserves healthy roots and fixes only the fifteen finger segments; the five wrist spokes deliberately retain provider geometry. See [measured results and explicit failed targets](hand-bone-stabilizer-results.md): fixed segments and much lower garbage-fault error do not make its recording quality or cost acceptable.

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-bone-stabilizer-variants.ts --json ../stabilizer-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --variants packages/sdk/test/hand-bone-stabilizer-variants.ts --json ../stabilizer-evidence/cost.json
```

Create that external folder first. Additive JSON contains all/still provider distances, raw-denominator thumb/index/midpoint/aperture error, SDK/variant angle counts on intersected support, independent per-bone revision CV, active length residuals, fifteen-segment/five-spoke CV, update/refusal/provenance counts and explicit missing-output reasons. Whole-hand scenarios also report capture-time equivariance after subtracting their injected vector; that motion is deliberately followed, not rejected. Existing metrics and fault schedules retain their original definitions.

Per-frame optional `stabilizer` evidence is test-side only. It never rewrites scores or labels held coordinates as new evidence. Revision CV uses every available finite corrected segment, including holds; acquisition support stays separate. Cost includes complete correction/state/evidence/output assembly plus optional SDK processing, with cold/provisional/mature phase coverage alongside existing source-window phases. It excludes capture-contract validation and is not proof of correction-plugin budget compliance.

### Gate-only correction

`packages/sdk/test/hand-joint-gate-variants.ts` adds **joint gate** and **joint gate + SDK**, retaining admitted provider coordinates exactly and recording capture-stage observed/held evidence independently of subsequent SDK filtering. It never uses learned lengths. See [kernel semantics](hand-joint-gate.md) and [measured acceptance](hand-joint-gate-results.md).

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-joint-gate-variants.ts --json ../gate-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --variants packages/sdk/test/hand-joint-gate-variants.ts --json ../gate-evidence/cost.json
```

Create the external output folder first. Additive `metrics.gate` includes exact observed/input comparisons, rejected/eligible/all joint-frame denominators, unavailable/unclassified coverage and every rejected joint-frame with original packet sequence, capture time, hand/side/joint, reason, held support sequence/time, age and displacement. `gatedFraction` counts all classified rejections over input joint-frames; `gatedEligibleFraction` separately counts positive-finite rejections over eligible provider joint-frames. Unknown/unavailable classification is explicit, never an apparent zero-error sample. The evidence describes capture correction even in the composed column, not whether SDK-filtered coordinates equal raw input.

The approved experiment predeclares: exact admitted scalars/scores; clean eligible rejection fraction at most 0.1%; composed capture/group/display RMS no worse than SDK +0.1 mm and P95 +0.25 mm; jitter +0.01 mm; no higher matched angle count/rate; aperture P95 at most SDK +0.5 mm; P95 complete callback/output cost below 0.1 ms/input hand on every stream. Tip/garbage peaks must each beat SDK, halve each family's worst SDK peak and stay within the same-run stabilizer +2 mm. Recovery maxima must be at most 50 ms and half SDK for tip/garbage, with every schedule within SDK and stabilizer plus one capture interval and recovered within 500 ms. Drop/digit peaks allow SDK +5 mm and stabilizer +2 mm. Whole-hand displacement is deliberately followed and checked for capture equivariance, not suppressed. Every failed cell remains a failure.

### Multiple configurations as separate columns

Give each configuration a unique `name` and serializable `configuration` metadata. Reuse the same pure function, closing over the selected settings; initial state is independent for every configuration and scenario. Pass the descriptors to `benchmarkRecording(frames, options, variants)` or `benchmarkFiles(files, options, variants)`. For the CLI, `--variants path/to/local-variants.ts` explicitly imports a **trusted local module** exporting a `variants` array and appends it to the two built-ins. Module code runs with normal Node permissions, not in a sandbox; it is not plugin discovery, installation or activation.

For example, a module using your own corrector API can export:

```ts
import { initialState, correct } from './my-corrector.ts';
export const variants = [false, true].map((jointLimits) => ({
  name: `corrector limits ${jointLimits ? 'on' : 'off'}`,
  sdk: true,
  configuration: { jointLimits },
  correction: {
    initialState,
    step: (frame, state) => correct(frame, state, { jointLimits }),
  },
}));
```

`correct` here denotes your adapter returning `{ frame, state }`, not a promised API of any parallel module. The table has separate columns for both configurations, and JSON records their names, settings and independent results. The CLI regression test exercises a dummy on/off correction with distinct numerical results.

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-refiner-variants.ts --json ../refiner-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --json ../refiner-evidence/cost.json
```

Create the external output folder first. The cost companion keeps nondeterministic timing out of the
quality JSON and reports every clean/injected stream with mean/P50/P95/P99 per input hand/frame and CPU.
Correction adapters can return an optional accepted `supported` mask, separate from untouched scores;
metrics intersect it with acquisition support rather than presenting held coordinates as new observations.
Unavailable refiner output is missing coverage, not raw fallback. Historical scores outside the refiner's
strict 0..1 domain are explicitly omitted, never clamped; raw/SDK columns remain unchanged.

## Deterministic faults and recovery

`stability-faults.ts` exports `faultSchedules`, `injectFault` and `faultRecovery`. Defaults use seed **12345**, a 32-bit integer PRNG, and independent fresh runs for each of 13 scenarios:

- Fingertip translated exactly **80 mm** in a seeded direction for **1/2/3 frames**.
- Joint score zero for **1/3/10 frames**, leaving its coordinates clean.
- Joint score zero with a **2 metre** finite garbage offset for **1/3/10 frames**.
- Four non-wrist joints of one finger offset together **80 mm** for **1/2/3 frames**.
- Whole hand translated **80 mm** for **one frame**.

Schedules preserve chosen hand/track/joints, frame indices, times and exact vectors. Eligibility requires contiguous supported target evidence, **100 ms pre-roll**, and **500 ms recovery plus display lead** after the first healthy frame. Missing eligible windows are explicit skipped results, not fabricated data. Different files can have different schedules even with the same seed; every variant of a file receives the same schedule. Fixtures are never changed.

Errors during each injected interval and the post-fault window compare all joints and affected joints against the **untouched recording at display time**. Output coordinates are scored even if output support is false, so zero-score garbage is not hidden. Same-variant excess is Euclidean deviation from the corresponding **clean-output run**, not subtraction of two scalar RMS values. It separates the fault response from ordinary smoothing/prediction lag, while clean-reference errors remain visible.

Recovery is the first of **three consecutive** eligible capture-index samples whose affected-joint deviations from that variant's clean output are all at most **2 mm**, within **500 ms**. Time zero is the first healthy capture after the injected interval. Missing output/reference breaks the good streak and never counts as recovery. Unrecovered means a full clean reference horizon was available without recovery; censored means the reference track ended early. Null recovery time is always accompanied by a status. Recovering promptly does not imply a low clean-reference lag error. Each scheduled scenario also carries
`metrics` for its complete fault-injected stream (still jitter, display-reference lag, per-track bones and
angle jumps); skipped scenarios have null metrics. Tables label these as whole fault-stream metrics, not
measurements confined to the corrupt interval.

## Measured initial baseline

Measured offline on Node 24.21.0, Windows x64, seed **12345**, lead **30 ms**, drops **1/3/10 frames**, default SDK options. Both fixture hashes and every exact schedule/per-bone result are included in emitted JSON; no runtime tuning was performed. Rig contains **5615 frames**, touch **203 frames** (including no-hand frames).

| Recording / variant | Still RMS mm | Display RMS / P95 mm | Bone CV median / worst % | Angle jumps / eligible | Jump P95 / max deg |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.478 | 6.183 / 14.691 | 7.431 / 19.763 | 4 / 50940 | 48.266 / 48.266 |
| rig / SDK | 0.291 | 4.502 / 8.968 | 7.728 / 19.677 | 18 / 50927 | 59.661 / 59.661 |
| touch / raw | 1.332 | 1.730 / 3.362 | 4.396 / 9.718 | 0 / 1200 | n/a |
| touch / SDK | 0.561 | 2.068 / 4.158 | 4.079 / 9.499 | 0 / 1200 | n/a |

Rig has **1029** still triples and **3389** display comparisons for each variant; touch has **19** and **79**, respectively. The SDK rig angle set excludes 13 unsupported transitions. CV summaries cover all 20 bones per continuous track (7 tracks in rig, 1 in touch), without pooling different tracks' lengths.

All **13 scenarios per recording** were eligible; none was skipped/censored/unrecovered. Raw recovers at **0 ms** for all scenarios because coordinates immediately return to the untouched stream, not because raw resists faults. SDK recovery times below are variant-relative, as defined above:

| Injected fault | Frames | Rig SDK recovery ms | Touch SDK recovery ms |
| --- | ---: | ---: | ---: |
| Fingertip 80 mm | 1 | 66.673 | 58.270 |
| Fingertip 80 mm | 2 | 33.246 | 49.830 |
| Fingertip 80 mm | 3 | 50.396 | 50.164 |
| Joint drop, clean coordinates | 1 | 0 | 0 |
| Joint drop, clean coordinates | 3 | 0 | 0 |
| Joint drop, clean coordinates | 10 | 0 | 0 |
| Zero-score 2 m garbage | 1 | 45.851 | 50.203 |
| Zero-score 2 m garbage | 3 | 116.684 | 142.408 |
| Zero-score 2 m garbage | 10 | 17.976 | 58.119 |
| Whole finger 80 mm | 1 | 83.511 | 108.860 |
| Whole finger 80 mm | 2 | 66.716 | 100.070 |
| Whole finger 80 mm | 3 | 150.359 | 92.226 |
| Whole hand 80 mm | 1 | 138.042 | 125.759 |

Important: SDK smoothing improves stillness but does not enforce bone lengths. It slightly worsens touch display error and increases rig angle-jump count under this heuristic. Zero-score clean-coordinate drops have zero fault-induced coordinate deviation; that is not evidence of robust joint imputation. Zero-score garbage is still processed: the maximum SDK affected-joint clean-reference error during these scenarios is **3621.902 mm** in rig and **3618.056 mm** in touch, versus roughly 2000 mm raw. SDK prediction can amplify brief corrupt coordinates. These are synthetic fault responses, not real-device error or mesh failure rates.
