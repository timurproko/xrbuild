# Design

## Context

See `proposal.md` for motivation and explicit later-slice exclusions. This is a plan only; implementation waits for approval.

Observed seams:

- `packages/runtime/src/hand-source.ts`: admitted frames currently take exactly `prepareHandFrame -> HandInput.push`; correction is not imported or called. Native and browser providers converge here.
- `packages/runtime/src/hands.ts`: validity requires 11 positive scores; computed gestures use adjusted capture joints, while drawing uses independent XYZ One Euro plus bounded prediction. Native pinch is off by default and native grab on. `rawKeypoints` means adjusted pre-filter SDK input, not original provider data.
- Apps in `packages/runtime/src/index.ts` and Hands in `packages/control-panel/ui/features/hands/hands-view.js` construct the same ingress but currently sample HandInput directly. Both sampling sites must adopt the same correction-aware sampling seam; wrapping only the viewport would diverge.
- `ui/services/hands-stream.js` already admits epoch/sequence/clock-checked complete frames and clears empty/stale sessions. Its actual epoch/provider metadata must reach ingress; do not infer identity merely from numeric hand ID.
- `hand-correction.ts` publishes immutable capture/output validators and synchronous process/sample/reset/dispose, but has no policy or solver outcome field. The manifest parser rejects unknown keys. Discovery is passive and its checked paths are server-private, not executable client descriptors.
- `ui/features/hands/hands-postprocessing.js` has the existing Add layer picker, card, switch/remove, declared settings, quiet autosave, conflict handling and inline failure/Retry patterns. `ui/pages/hands.js` has a browser-persisted Display checkbox list; this already permits a raw overlay without inventing a control.
- Default/named presets and managed run/session delivery already fence updates by preset and revision. Adjustment v1 deliberately contains no correction selection.
- The existing refiner returns capture joints, provenance, explicit solver status and unavailable results. It has no complete temporal module adapter and is not acceptable as an automatically enabled quality improvement.

## Goals / Non-Goals

**Goals:** opt-in live correction shared by Hands/apps; exact Off path; complete immutable evidence; two explicit module-owned filtering policies; fixed lengths after display filtering; minimal existing-style controls; honest outcomes and recovery.

**Non-Goals:** algorithm development/tuning; implementing the parallel stabilizer; new source acquisition; mesh policy changes; a new recording format or corrected replay; frozen package/export/publication correction snapshots; hard timeout isolation; physical tracking accuracy claims.

## Decisions

### 1. Extend the existing contract, not provider transport

Add a module-level `filteringPolicy` with `owns-smoothing | pre-filter`. Mirror this in declaration metadata for passive listing, validate agreement before activation, and treat omission in existing v1 declarations as the original owns-smoothing policy. Invalid explicit policies are rejected; there is no user policy selector. New runtime modules explicitly declare their policy. Keep the existing process/sample interface source-compatible; pre-filter sampling is owned by the SDK and does not invoke a module predictor.

Extend the checked output contract with bounded optional outcome metadata separating accepted/converged, stalled, budget-exhausted and insufficient-measurement results. Provide an explicit insufficient-measurement unavailable outcome for cold/expired support; it does not fabricate a full held pose. Existing output forms without outcome metadata remain ordinary accepted results. A labelled unavailable capture uses current raw input for the whole capture without incrementing the execution-failure counter. No partial corrected/raw frame is published, and no outcome can edit provider evidence.

Add a shared registration/factory hook for core modules and checked plugin modules. The existing refiner gets a thin per-identity adapter registered as **Experimental refiner**, explicitly `pre-filter`: it performs capture correction only, while existing SDK smoothing/prediction and final length restoration provide temporal behavior. Do not invent a nominal sample method and claim plugin-owned prediction. The full refiner's owns-smoothing temporal adapter remains later work. The independently developed stabilizer can register with this hook after it merges; this branch imports none of that in-flight code.

**Alternative rejected:** implement a new constrained temporal solver now. The requested pre-filter mode gives a truthful, much smaller route to live testing without algorithm/smoothing work.

### 2. One ingress controller and one sampling seam

Keep an explicit early Off branch whose operations remain today's `prepareHandFrame(frame, profile)` and `input.push(prepared, capturePageMs)`. It performs no correction copy/import/callback. Off sampling delegates directly to existing HandInput sampling. Existing native flags, score gates, custom filter options and event traces remain unchanged.

For an enabled ready module:

1. Admit current source/consumer epoch/sequence/clock and generation before callback invocation; duplicate/stale captures cannot be solved twice. Preserve original provider capture/publication clocks and known mapping uncertainty; unknown uncertainty stays null. Browser adapters without an upstream sequence use a consumer-local monotonic capture sequence, never a render count.
2. Build the deeply copied/frozen complete capture from raw panel-metre joints and exact provider scores. Retain the original packet separately; raw recording taps remain upstream. Maintain bounded per-identity support/reference history for validating held provenance against actual admitted captures, never a prior different hand.
3. Call process exactly once for the admitted capture, validate/copy output and outcomes, measure callback plus validation against 2 ms, and retain only the current accepted capture/raw pair.
4. Replace only joint coordinates in an owned frame, apply existing wrist-relative size/offset once and push effective capture joints plus correction companion metadata to HandInput. No raw native fields, capability masks, scores or timestamps are rewritten.
5. Use the same ingress sampling API in apps and Hands before interaction, pointer, standard visual and optional mesh. This avoids separate viewport correction logic. Capture-derived gestures remain capture-based; final samples never update debounce or observation evidence.

Companion metadata is optional internal SDK data, not a new HANDS packet, provider ABI, WebSocket message kind or adjustment-profile semantics version. `Hand.rawKeypoints` keeps its existing adjusted effective-input meaning; a separate immutable paired snapshot identifies provider and corrected coordinates.

### 3. Filtering and final fixed-length restoration

- **owns-smoothing:** HandInput receives validated corrected capture joints with independent XYZ smoothing and velocity prediction disabled for this stream, regardless of author options. Display samples come from module.sample, validated for token, complete identities, finite coordinates/provenance and requested sample time. Capture wrist preservation is NOT applied to display samples, whose predicted wrist may move. Apply the same user transform exactly once and use existing capture age/grace gates. Repeated sampling cannot refresh support.
- **pre-filter:** existing One Euro and velocity/prediction settings still run after corrected capture input. Cache the accepted module capture's parent-child lengths and finite directions per identity; scale lengths once by the profile's size factor. After each SDK sampled pose, restore lengths in parent-first skeleton order along filtered directions, preserving the filtered/predicted wrist. Use the accepted corrected direction for a degenerate filtered direction, never division by zero. Recompute final tip, pinch marker and other positional aliases from restored joints so interaction/drawing/mesh agree.

The correction contract already guarantees finite wrist-anchored capture output, so lengths can be derived from its accepted skeleton without a second algorithm-specific anatomy schema. A stabilizer's learned fixed lengths are therefore honored automatically; a module that updates accepted anatomy gets the new lengths on that same capture. Final restoration changes only sampled geometry, not capture gesture decisions or provider observation evidence.

**Alternative rejected:** filter corrected joints with no restoration. Independent coordinate filters/prediction measurably break fixed lengths; a fixed-bone fixture must assert the final sample, not just process output.

### 4. Capture gestures and native compatibility

Feed corrected adjusted capture geometry to existing computed pinch/curl tests and existing debounce. Carry the held mask alongside that capture without modifying scores. If a not-yet-active computed gesture depends on held joints, clear its start count and refuse entry; fresh eligible captures must complete the original debounce. Pinch dependencies include thumb/index tips; grab dependencies include palm/scale anchors and the four fingertips used by curl. Held output does not create new start evidence. Existing release hysteresis and bounded loss behavior remain.

The brief explicitly retains native provider gesture meaning. Unlike the older roadmap proposal to override native flags when enabled, this slice preserves the current nativePinch/nativeGrab option/capability policy. Native decisions remain independent of computed held-start guards. No module returns gesture flags or confidence.

### 5. Reset, failure and latch policy

Fence correction state by provider, run/session epoch, hand ID/handedness, capture continuity, ingress/geometry/configuration generations. Reset on source/epoch/clock discontinuity, observable identity retirement/reacquisition, geometry, correction on/off/selection/settings, Stop and disposal. Retire only affected identity state where supported. Appearance-only edits do not reset. Empty/stale session behavior takes precedence over correction holds; no new grace extension.

Every active/raw transition clears temporal/debounce state and releases interactor/pointer holds without click through the existing safe reset path, retiring old mesh generations. Mesh-only changes still cannot reset skeleton input.

- Valid budget-exhausted/stalled solver results within the wall allowance use their best accepted joints; those labels are not runtime failures.
- Insufficient measurements produce labelled bounded held output, or explicit unavailability without fabricated history; neither increments execution failures.
- Throws, Promise returns, malformed output/provenance/token, false held references or returned overruns discard the whole corrected capture/sample, clear old correction state and use the retained current raw capture through the legacy pipeline.
- Use **three consecutive execution/validation failures** as the fixed core-owned latch threshold; an accepted healthy capture clears the count. Reset failed instance state before another capture attempt. A throwing reset/dispose retires the instance immediately. Once latched, no more callbacks until explicit existing-style Retry, changed configuration or a fresh run; never retry the module continuously after latch.
- Cache failed-sample handling per capture so repeated renders neither repeat a bad callback nor manufacture repeated capture pushes. A sample failure rebuilds raw fallback state from the retained raw capture after safe reset, without a second process call or extra gesture-start evidence. Add a regression for sample failure after capture acceptance.

The allowance measures each process/sample callback plus validation, not solver iteration count. A valid budget-exhausted result that also exceeds 2 ms is an execution overrun, not an exemption. Same-thread evaluation, creation and infinite loops cannot be interrupted. Loading occurs outside frame processing; a retired async load is fenced even though synchronous evaluation is trusted.

### 6. Per-preset selection and minimal live delivery

Persist correction as an independent versioned section with selected owner/id or null, enabled state and schema-versioned per-module values, alongside—not inside—adjustment v1 or mesh configuration. Absent selection is Off. Reuse existing revision-checked atomic preset writers and field-wise conflict handling; include correction in duplicate/select/reset while preserving unrelated state.

Mount correction before mesh with the existing layer picker/card/switch/remove and generic bounded settings rendering. No new tab, control type, Save/Apply, source-specific fields, smoothing dropdown, timeout slider, message kind, default status banner or success notification. An empty selection means Off; disabling a card retains its identity/settings. Missing choices remain visible and do not resolve to another owner. Use the existing compact state/reason/Retry slots for actual failure.

Resolve the same correction envelope at run start and committed preset edits for Hands and managed native/dev/browser consumers that have compatible hand input. Extend the existing run/session configuration payload and acknowledgement/status machinery rather than add a new message type. Bind applied evidence to run, preset, saved revision and correction generation at a frame boundary; stale status cannot claim current application. An app launched from a managed Launcher inherits that running preset's live correction configuration like other hand settings. Editing another preset does not retarget a run; no source is hot-switched. Retained replay stays correction-off.

For local execution, recheck the selected closure hash and copy only checked bytes into an owned immutable content-addressed working artifact; serve through a run-scoped same-origin descriptor, never raw filesystem paths or arbitrary source URLs. Do not dynamically import unchecked plugin sources from discovery results. Retire stale loads/descriptors on replacement/Stop; keep bounded active/newest preparation. Bundled experimental modules use the same validated registration/configuration path. Portable package/export/publication snapshots and distribution approval remain deferred; no live descriptors leak into those outputs.

### 7. Drawing-only comparison using an existing checkbox

Add **Raw skeleton** to the existing viewport Display checkbox list only while correction is enabled. Default unchecked, browser-local like current display choices. It is not a new control type or a raw-only processing mode. Keep at most the current matched raw/corrected pair identified by source/epoch/sequence/hand/configuration. Apply identical user size/offset and scene mapping to both, then render raw as a faint standard skeleton behind the corrected one; no extra temporal filter or second ingress. The overlay is a capture-reference comparison, not a second predicted physical truth.

Never route raw overlay geometry to interaction, gestures or mesh. Clear on bypass, Off, reset, stale/empty input, Stop and disposal. If implementation reveals the shared checkbox/visual pattern cannot support this without a new kind of control, omit the overlay and explicitly report that narrow gap rather than invent a control; current inspected UI supports the planned reuse.

### 8. Focused acceptance and deferred work

Each outcome lands its own tests/docs. New ingress fixtures must cover: strict Off trace equality; once-per-capture; complete hand sets; immutable raw/native evidence; source/epoch/clock/identity/geometry/configuration/Stop reset; thrown/Promise/invalid/overrun bypass and three-failure latch/retry; false held references; warm/cold insufficient measurements versus solver budgets; held pinch/grab start guards; native policy; both filtering modes; owns-smoothing sample validation/failure; exact post-SDK lengths including scaling/degenerate directions; display sampling without debounce/evidence changes.

Targeted panel tests cover absent defaults, revision conflicts, retained missing choices, per-preset delivery, old consumers, checked hash/path refusal, retired import completion and no idle side effects. Browser fixtures compare app/Hands semantics and verify the existing-style layer controls/raw checkbox without a device or private runtime. A fake mesh consumes the same final pose without changing existing mesh validity settings.

No full local suite, real hardware quality claim or native host build is needed for the plan. During implementation, use only relevant Node/browser tests, record commands/results, and keep proof/scratch outside the working copy as the task brief requires. Stop disposable processes before handoff.

The exclusions in `proposal.md` remain deliberate: corrected recording/replay, frozen distribution snapshots, full refiner temporal adapter, broad performance/physical acceptance and unrelated mesh policy repairs are not hidden unfinished outcomes here.

## Risks / Trade-offs

- [Trusted synchronous module can hang] -> Explicit non-preemptive limitation; soft overrun fallback only after return, never claim containment.
- [Experimental refiner exceeds budget or distorts real joints] -> Default Off, honest experimental label, identical allowance/latch, no quality promotion or algorithm tuning.
- [Pre-filter restoration changes filtered articulation] -> Preserve filtered directions/wrist and assert final lengths, aliases, gestures and evidence separately.
- [Held inference creates false interaction] -> Start guards use provenance, not score rewriting; transitions release without click.
- [Duplicate pushes on sample failure] -> Retain one raw capture, safe rebuild and per-capture failed-sample fence with event-trace regression.
- [Scope spans later roadmap seams] -> Pull forward only selection, checked live artifacts and raw drawing; explicitly defer replay/recording and portable snapshots.
- [Consumers falsely claim active after save] -> Run/preset/generation-bound acknowledgement at application, existing failure/status display, old-consumer relaunch guidance.

## Migration Plan

1. Land contract/registration and deterministic module fixtures without enabling any existing preset.
2. Land ingress and policy processing with an unchanged explicit Off branch and targeted regressions.
3. Expose existing-style correction controls only with checked live loading/delivery available in both apps and Hands.
4. Add the paired raw overlay and document live-only support, experimental quality and deferred distribution/replay boundaries.
5. Roll back by selecting Off or disabling the layer; safe generation reset clears interaction/filter state while retaining settings and all user recordings/calibration data.
