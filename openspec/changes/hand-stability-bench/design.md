# Design

## Context

See proposal.md for motivation. `packages/sdk/test/recording.ts` reads the two existing binary fixtures. `replay.ts` pushes at mapped capture time and samples 30 ms later; its accuracy reference is the recorded index tip interpolated at display time, with no interpolation across gaps over 50 ms. Its stillness metric is second-difference RMS on index-tip triples spanning at most 50 ms when the last raw step is below 0.03 m/s. `tune.ts` provides a human-readable settings grid but no skeleton metrics or JSON.

`packages/sdk/src/hands.ts` re-exports the production `packages/runtime/src/hands.ts`. Calling `HandInput` from test tooling therefore exercises current runtime behavior without changing it. Existing hand-input requirements preserve default processing and provider evidence; this tooling changes neither. Specification deltas are intentionally skipped.

## Goals / Non-Goals

**Goals:** isolate metrics, deterministic fault generation, variant execution and serialization so a later corrector can become another column without changing metric definitions; publish coverage and reference assumptions alongside numbers.

**Non-Goals:** implementing or integrating the parallel corrector, plugin configuration/UI, anatomical calibration, mesh fitting, changing SDK defaults, new recordings, physical ground-truth claims, native builds or camera acquisition.

## Decisions

### Offline runner and correction seam

Add `stability-bench.ts` as an explicit CLI plus reusable test-side modules as needed, next to replay tooling. Defaults are `rig-2026-10-08.hands` and `touch-2026-10-09.hands`. Options include seed, display lead, dropped-joint duration and JSON destination. Defaults: seed 12345, lead 30 ms, dropout durations 1/3/10 frames. No root test-suite expansion or dependency installation is required.

Built-in variants are provider raw (a copied frame, not HandInput with smoothing off, since HandInput still gates/coasts) and current SDK defaults. All variants share the same recorded schedule and display/reference times. Preserve IDs and timestamps; use a fresh SDK instance for every recording/scenario. Copy outputs immediately because HandInput reuses state.

Expose a pure correction step taking `(frame, state)` and returning corrected frame plus next state, with an initial-state factory. This is the explicit-state form of `(frame, state) -> corrected frame`; neither input frames nor previously supplied state may be mutated. A variant descriptor selects raw output or correction followed by SDK processing, allowing a future refiner-before-SDK column. SDK's existing mutable internals remain confined to its adapter; the correction seam itself has no hidden state, clocks or I/O. Reset state for each recording/scenario and retire per-hand history on disappearance/identity changes. Do not import or guess the parallel corrector's API tonight. The approved follow-up requires independently configured columns: descriptors carry serializable configuration metadata, and an explicit trusted `--variants` module may export multiple uniquely named configurations of the same pure corrector. Each configuration gets fresh state and the identical fault schedules.

Alternative rejected: pretending that disabling SDK filtering is provider raw, or teaching the benchmark about any one provider/model. Both obscure what is actually measured.

### Baseline metrics and coverage

- Reuse the existing index-tip stillness second-difference and interpolated display-time error definitions exactly, including gating, lead and gap policy. Report stillness RMS and display error RMS/P95 in millimetres, with eligible/evaluated sample counts. Compare raw hold-at-capture against the same display-time reference used for SDK prediction.
- Enumerate the canonical 20 parent-child edges (four per finger, including each wrist-to-finger base). For each hand identity and bone, collect supported finite endpoint distances and report mean, standard deviation and population coefficient of variation `stddev / mean`; never combine different hands' absolute lengths into a single distribution. JSON preserves all 20 bones per track; the table may summarize median/worst CV with the complete per-bone values in a separate section.
- Measure bend angles at the 15 internal finger joints from adjacent bone vectors. For consecutive supported nondegenerate poses with a positive interval at most 50 ms, report jump count, eligible transition count, jump magnitudes P95/max and excess over a documented speed allowance. Default jump allowance is 20 degrees plus `speed * dt / localBoneLength` in radians, capped at pi, where speed is the median displacement speed of supported wrist and finger bases and localBoneLength is the smaller adjacent bone length. This robust whole-hand speed proxy avoids explaining a single fingertip teleport by its own corrupted velocity. Publish threshold and speed statistics; this is a diagnostic heuristic, not an anatomical limit or proof of faulty articulation.
- Never bridge gaps, identity changes or invalid geometry for bone/angle statistics. Report missing/unsupported and degenerate counts, and use null rather than a convincing zero for empty sets. The legacy replay metrics' zero-on-empty result is wrapped with coverage rather than silently presented as a measured zero.

Alternative rejected: only aggregate bone variability or unqualified angle spikes, which hide individual bad bones and confound genuine fast motion.

### Deterministic fault scenarios and recovery

Build a seeded integer PRNG and select eligible contiguous same-ID windows with adequate clean pre-roll/post-roll. Inject each event into an independent copy/run, so faults and lingering filter state cannot contaminate the next scenario. Record seed, hand ID, joint/finger, start/end frame, capture times, offset direction/magnitude and duration in JSON. Report skipped scenarios explicitly if a recording cannot supply an eligible window; never silently move a fault across a gap.

Required cases:

1. A fingertip translated exactly 80 mm in a seeded direction for 1, 2 and 3 frames.
2. A joint score set to zero for configurable N frames while retaining clean coordinates, separating lost support from coordinate corruption.
3. A zero-score joint carrying large finite garbage coordinates for the same durations, demonstrating whether unsupported coordinates leak into output.
4. A whole finger's four non-wrist joints offset together by 80 mm for 1–3 frames.
5. A one-frame whole-hand translation of 80 mm.

The untouched recording is the coordinate reference, not the corrupted input. Measure affected-joint and all-joint error RMS/peak during the fault and a bounded post-fault window, against clean positions at the same display time. Also compare faulted output with the same variant's clean-output run to isolate fault-induced excess from ordinary filter/prediction lag. Recovery is the first post-fault time with affected-joint deviation from that clean-output run at or below 2 mm for three consecutive eligible samples, within 500 ms. Report recovery time from fault end, recovered/unrecovered/censored status, coverage and missing output; missing output cannot count as successful recovery. Clean-reference error remains visible even when variant-relative recovery is fast.

Alternative rejected: scoring against corrupted data rewards reproducing the fault; only comparing variant outputs hides baseline lag; reporting null without a status hides unrecovered/censored faults.

### Table, JSON and focused tests

One results object drives both formats. Table rows identify recording/variant and summarize jitter, lag, bone CV, angle jumps and each fault recovery. JSON is versioned, unit-labelled and deterministic; include fixture basename/content hash, frame count, seed, effective SDK options, thresholds, lead, metric coverage, all per-bone results and full fault schedules/results. No wall clock or author-machine paths enter reproducible results. Keep JSON separate from table output (explicit file, or a JSON-only stdout mode). Error messages stay on stderr and malformed options fail nonzero.

Add focused tests for seeded repeatability/different seeds, input/state immutability, all fault kinds and durations, exact 20-bone enumeration/CV, zero/degenerate coverage, rigid translation versus isolated angular jumps, clean identity recovery, persistent corruption/unrecovered cases, adapter agreement with `replayAccuracy`, and parseable matching table/JSON CLI output. A dummy pure corrector proves the third-column seam without depending on parallel work.

After approval, run the focused benchmark tests and existing hand-signal tests only, then execute the benchmark on both fixtures and record actual baseline numbers with units and seed in developer documentation and the handoff. Do not run the full suite or wait for CI.

## Risks / Trade-offs

- Recorded data is not independent anatomical ground truth → label lag as error relative to interpolated provider coordinates; injected faults use untouched recordings, not physical truth.
- Whole-hand motion allowance cannot perfectly classify articulation → publish the formula/settings/counts and test rigid motion, fast motion and isolated jumps rather than claiming clinical validity.
- Short touch recording or missing support can reduce fault eligibility → expose coverage, skip/censor reasons and per-scenario schedules instead of inventing observations.
- Default SDK filtering may pass zero-score garbage or distort bone lengths → measure it honestly without adding repairs or weakening tests.
- Existing replay code reports zero on empty samples → retain compatibility while the new report distinguishes no evidence using counts/nulls.
- New corrector module arrives later → keep a pure test-side adapter contract and demonstrate it with an identity/dummy implementation, without runtime/plugin coupling.

## Migration Plan

No production migration is needed. Add tooling and documentation only; revert those files to remove it. Existing recordings, replay tests and runtime defaults stay unchanged. This plan must be approved before any benchmark code or baseline execution is added.
