# Tasks

## 1. Correction modules declare filtering ownership and expose an experimental refiner through a shared registration hook

- [x] 1.1 Extend runtime and declaration contracts with validated filtering policies and distinct accepted, budget-exhausted, insufficient-measurement and unavailable outcomes; focused contract/catalog tests cover old v1 declarations, invalid policies and unchanged passive discovery.
- [x] 1.2 Add the provider-neutral registration/factory hook and thin per-identity Experimental refiner adapter using pre-filter, without depending on the parallel stabilizer; deterministic adapter tests preserve provider scores, solver outcomes, raw immutability and reset state.
- [x] 1.3 Document the two policies, registration API, capture-only experimental limitation and non-preemptive allowance in docs/hand-correction-plugins.md; examples match the focused contract fixtures and do not claim plugin-owned temporal behavior.

## 2. Shared ingress runs correction once per capture with immutable raw input, reset fences and repeated-failure latched bypass

- [x] 2.1 Add the optional correction controller at HandFrameIngress before prepareHandFrame and HandInput.push, retaining an explicit unchanged Off branch; ingress tests assert strict trace equality, complete hand sets, source admission and exactly one process call per accepted capture.
- [x] 2.2 Pass real provider/epoch/sequence/clock context from managed apps and hands-stream, retain bounded support history and validate held references; ingress tests reject duplicate/stale/foreign captures and history from retired/reused identities without changing raw buffers or scores.
- [x] 2.3 Implement source, epoch, clock, identity/handedness, geometry, correction configuration, failure, Stop and disposal resets with safe no-click interaction release and old mesh-generation retirement; targeted lifecycle tests include appearance-only non-reset and empty/stale precedence.
- [x] 2.4 Implement whole-frame raw bypass, three-consecutive-execution-failure latch and explicit recovery, keeping budget exhaustion and insufficient measurements distinct; fake-module tests cover throws, Promise returns, malformed output, returned overruns, reset/dispose errors and successful recovery.
- [x] 2.5 Document active/raw transition and latch behavior beside the existing correction contract; targeted ingress fixtures demonstrate unchanged provider clocks, native fields and observation evidence.

## 3. Corrected gestures and both filtering policies preserve held-start safety and final sampled bone lengths

- [x] 3.1 Add correction companion metadata to HandInput without changing its default path; ingress tests assert computed pinch/grab use corrected adjusted capture joints, held dependencies cannot accumulate start debounce, native gesture policy is preserved and repeated samples cannot start gestures.
- [x] 3.2 Implement owns-smoothing sample consumption and validation with SDK axis smoothing/prediction skipped; fake temporal-module tests cover moving sampled wrist, tokens, stale samples, age/grace, sample failures and no duplicate processing or gesture capture evidence on raw fallback.
- [x] 3.3 Implement pre-filter SDK composition plus parent-first fixed-length restoration after smoothing/prediction, preserving sampled wrist and recomputing positional aliases; ingress tests assert exact lengths under articulation, user scaling, prediction and degenerate filtered directions.
- [x] 3.4 Switch apps and Hands to the same correction-aware sampling seam before interaction and mesh; matched-consumer tests compare final poses, gestures and evidence while preserving each consumer's existing mesh policy, and docs explain capture versus sample ownership.

## 4. Existing-style correction selection and checked live delivery apply the same preset configuration to Hands and managed apps

- [x] 4.1 Add independent per-preset Off/default, identity, enabled and schema-versioned settings through existing revision-safe atomic writers; targeted state tests cover missing defaults, unknown-field preservation, duplicate/reset, retained missing selections and same-field conflicts.
- [x] 4.2 Build bounded checked content-addressed working artifacts and run-scoped same-origin loading for selected modules, including the experimental registration; targeted loader tests refuse changed hashes/unsafe paths, avoid unselected evaluation and fence late preparation/disposal without source-path leakage.
- [x] 4.3 Extend existing run/session configuration and acknowledgement/status payloads, not message kinds, with correction configuration and frame-boundary application; targeted delivery tests cover own-preset routing, Launcher inheritance, older consumers, stale acknowledgements, retry and no idle capture/module starts.
- [x] 4.4 Reuse the current layer picker/card, on/off/remove, declared setting controls and inline status/Retry before mesh; targeted browser fixtures cover Off, experimental label, quiet autosave, conflict recovery and no new control/message/option types.
- [x] 4.5 Update docs/hands.md and docs/hand-correction-plugins.md for live app/Hands support and explicit replay/distribution exclusions; targeted boundary tests assert retained raw recording/replay behavior and no live correction descriptors or paths in portable output.

## 5. Hands offers a faint paired raw skeleton through its existing Display checkbox without changing interaction or mesh

- [ ] 5.1 Expose only the current immutable raw/corrected pair with source/epoch/sequence/identity/configuration association; ingress snapshot tests cover bounded retention, matching transforms and invalidation on bypass, resets, stale/empty input and disposal.
- [ ] 5.2 Add Raw skeleton to the existing browser-local Display checkbox list while correction is enabled and reuse standard drawing faintly behind the corrected hand; targeted browser tests cover visibility, same scene mapping, unchanged interaction/mesh and no added control type.
- [ ] 5.3 Document that the overlay is a capture-reference drawing rather than ground truth or a recording feature; matched app/Hands fixtures and a fake final-pose mesh confirm the selected correction remains the only effective input branch.

## Deferred Roadmap Work

- Later slice 5: correction-aware recording format, corrected-frame recording/replay and exact frozen-module replay reproduction; existing raw bytes/readers remain unchanged and replay stays correction-off.
- Later slice 4: frozen correction modules/settings in packages, exports and publications, offline/redistribution acceptance and notices; only checked local working artifacts are included here.
- Later slice 6: broad real-module timing/quality evidence, hardware/physical accuracy proof and private fitter integration; this slice supplies deterministic ingress/consumer fixtures only.
- Separate work: plugin-owned full-refiner smoothing/prediction adapter, the independently developed bone stabilizer and existing production mesh-policy drift.
