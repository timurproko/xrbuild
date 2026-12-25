# Design

## Context

See `proposal.md` for motivation. The person approved the architecture and authorized only slice 1 in this PR. The remainder below is a roadmap, not an implemented pipeline.

### Recorded approval and current scope

- **Approved decision 1:** correction runs in-process as a trusted synchronous TypeScript module at `HandFrameIngress`, with a soft 2 ms callback/validation allowance and latched raw-skeleton bypass on failure. The same-thread non-preemptive limitation is accepted.
- **Approved decision 2:** with correction on, SDK per-axis One Euro and prediction are skipped; the correction plugin owns both constrained smoothing and display-time prediction, and computed pinch/grab use corrected joints. Off retains today's processing exactly.
- **Required follow-up, not delivered here:** the parallel refiner (`@app/runtime/hand-refiner`, `refineHandStep`, public PR 91) returns corrected capture-time joints/provenance/residuals only. It does NOT yet satisfy the plugin's smoothing/display-time-prediction responsibility. Implement and benchmark that temporal adapter before enabling correction, after refiner PR 91 and benchmark PR 90 merge. This PR must not present capture-only refinement as a complete enabled plugin.
- **Current PR scope:** declaration/settings parser, passive catalog and checked static module closure, immutable capture contract/types/validators, documentation and focused tests. No ingress calls, callback budget enforcement, SDK behavior change, settings UI, run loader, replay, mesh or packaging integration. Public source inspection grounds the following seams:

- `packages/runtime/src/hand-source.ts`: `HandFrameIngress.push` currently calls `prepareHandFrame` then `HandInput.push`. Native and browser joint adapters already converge here; Hands uses it through `ui/services/hands-stream.js`.
- `packages/runtime/src/hands.ts`: 21 independent XYZ One Euro filters, guarded per-axis velocity and up to 50 ms prediction; pinch/curl classification uses adjusted incoming joints, not display-predicted joints. Native pinch is off by default, native grab on. Scores gate a hand at 11 supported joints; zero-score joints still have finite coordinates.
- `packages/runtime/src/index.ts`: apps sample with a default 8 ms display lead; browser XR samples at now. Neither is a measured photon latency.
- `docs/hand-mesh-protocol.md`, `hand-mesh-plugins.md`: mesh is a contained asynchronous process, one executing plus newest pending frame, returning geometry only from final SDK samples. It cannot correct shared joints.
- `native/host/src/main.cpp`, `hand_recording.cpp`, and `docs/hand-provider-sessions.md`: raw recording already precedes SDK transforms. Provider-session admission preserves complete wire frames (up to 255 hands); standard visuals/mesh have two-hand capacity.
- `packages/control-panel/src/hand-mesh-contract.ts`, `hand-mesh-plugins.ts`, `plugin-manager.ts`, `extension-catalog.ts`: reusable metadata, owner qualification, bounded setting schema and contained-file checks. These are trust/consistency checks, not a code sandbox.

## Goals / Non-Goals

**Goals:** One explicit provider-independent skeleton-correction stage; current-capture corrected input and truthful evidence; exact disabled-path compatibility; same semantics in Hands/apps; immutable raw data; small independently reviewable delivery slices.

**Non-Goals:** Implementing or tuning the independently developed refiner, changing provider acquisition/calibration/fusion, exporting private code/models, changing mesh process protocol to return joints, arbitrary plugin chains, mesh-derived interaction, automatic runtime installation, hard real-time or anatomical-accuracy claims. The two private mesh fitters remain unchanged consumers of the corrected final skeleton.

## Decisions

### 1. Execution location — approved in-process module

**Approved: a trusted, synchronous TypeScript-authored module, built to a contained browser-compatible ES module and run inside the consuming runtime at ingress.** This avoids another IPC/HTTP round trip before interaction, works for every admitted provider, and permits a pure dependency-light adapter around the parallel refiner. It is NOT safe containment for a hanging or malicious plugin. The person accepted the non-preemptive timeout limitation. The alternatives below retain the decision's evidence; no execution integration is included in slice 1.

| Option | Repository timing evidence and incremental cost | Trade-off |
| --- | --- | --- |
| In-process runtime module (recommended) | No measured isolated correction or runtime-call benchmark exists. Adds copy/validation plus solve time, no extra transport hop. Proposed two-hand ingress target: P95 <= 1 ms and P99 <= 2 ms on a named machine, measured before enabling the real module; these are NEW targets, not existing measurements. | Best shared seam and lowest expected transport cost; trusted code shares the renderer thread and cannot be interrupted. |
| Native correction stage in host/provider-session | No isolated native correction benchmark exists. Would add solve/copy before existing delivery, without a new hop if embedded there. Provider-session currently polls at `Sleep(20)` in `native/provider-session/main.cpp`: 20 ms scheduling quantum, NOT a measured native solve cost. Does not cover browser joint providers; requires ABI/module loading and a second implementation or path. | Native performance potential, but duplicates ingress semantics, risks baking correction into raw publication/recording and expands native lifecycle surface. A contained worker would still be needed to interrupt a stuck native module safely. |
| Contained external worker before ingress | `docs/hand-mesh-motion.md` reports an actual Windows fake-processor pipe/HTTP/browser run: HTTP-to-headers P50/P95/P99 = 26.5/33.3/44.5 ms with injected 3–10 ms compute delay and 1% 45 ms tail; body decode/render additional. This is whole-path evidence, NOT pure IPC cost or a correction-worker benchmark. At 60 Hz those times exceed 1/2/2 frame intervals respectively. A direct binary worker could be faster, but is unmeasured. | Hard kill/timeout isolation and language freedom; needs current-frame deadline protocol, bounded queue, ordering and bypass. Existing latest-only mesh replies cannot simply replace current input. |

The virtual mesh fixture's 18–33 ms schedule/80 ms tail is injected, not a measured transport result. The 100 ms mesh age allowance, 2 s watchdog, 50 ms prediction cap, and 8 ms display lead are policies, NOT available correction budgets. No real fitter, physical tracker or correction benchmark was run for this proposal. Do not subtract injected compute from HTTP percentiles to invent an IPC number.

A future worker choice must use exact source-sequence replies, a person-approved bounded wait then same-frame bypass, drop late replies and kill its own hung job. It must not reuse old corrected poses to mask current acquisition loss. It is a separate execution contract, not v1's module hidden behind a Promise.

### 2. Placement, filtering and gestures

Proposed enabled path:

```text
provider calibration/panel conversion
 -> validated immutable provider frame + existing raw recording tap
 -> correction.process(current raw capture, evidence, identity)
 -> wrist-relative user size and offset, exactly once
 -> HandInput.push in corrected-input mode
      no independent XYZ One Euro; no XYZ velocity extrapolation
      compute pinch and curl grab from corrected adjusted capture pose
 -> correction.sample(target display time), plugin-owned constrained prediction
 -> HandInput.sample (age/grace, no independent SDK spatial prediction)
 -> interaction/pointer and common scene mapping
 -> copy of same final panel-space pose -> existing optional mesh fitter
```

The approved enabled policy bypasses **both** SDK One Euro filtering and prediction. Applying independent joint filters or prediction after a constrained solve can stretch bones again. The correction plugin MUST supply its own constraint-preserving smoothing at capture cadence and display-time prediction through `sample({token,samplePageMs})`; the SDK must not silently substitute its axis filters. `process` returns a corrected capture pose; `sample` returns a separately time-labelled pose without refreshing evidence or capture-count gestures. Sampling does not create new observations or alter capture debounce. The temporal adapter and sample validation/reset/budget integration are REQUIRED follow-up work: `refineHandStep` currently solves capture-time anatomy only. No such adapter or sampling implementation is added in this slice. Uniform wrist-relative size/offset applies once to both capture and sampled corrected poses. A future ingress integration must consume the plugin sample before interaction/mesh, rather than call a second independent SDK predictor.

None/off follows today's `prepareHandFrame -> HandInput.push -> sample` unchanged, including constructor filter/gesture options, native grab policy and grace behavior. Do not implement disabled mode by using new options with approximately equivalent defaults. Active correction overrides author axis-smoothing/prediction and native-gesture choices only for that corrected stream; explicit status/API identifies the policy without adding user-facing tuning switches.

When correction is active, **both pinch and grab are computed from corrected adjusted joints**, with existing thresholds, two-capture hysteresis/debounce and indicator placement. Pinch strength uses that same pose. Repeated renders cannot advance debounce. Native flags/capabilities and optional palm/gesture geometry remain intact in the raw snapshot, but do not override corrected interaction or become labelled recomputed. Corrected effective palm/markers, if needed by interaction, derive from corrected joints; ambiguous/degenerate geometry is unavailable, not a raw native orientation pasted onto changed joints. The plugin cannot return gestures or capabilities. Existing raw validity/score gates remain; inference cannot make an inadmissible hand valid.

Correction v1 preserves wrist position, hand IDs, handedness, order, count and capture identity. It changes only the other joint coordinates and adds correction provenance. Anchoring the wrist avoids interpreting anatomy correction as a new global tracking transform. Optional raw native positions remain available with the existing user transform about the raw wrist (identical to the corrected wrist), never called corrected positions.

### 3. Version-one module contract

Slice 1 publishes the contract at `@app/runtime/hand-correction`, with capture validation/copy/freeze helpers. It does not load a module or invoke this interface in a running app.

- `create({version:1, settings, settingsVersion}) -> instance`; synchronous `process(input) -> captureOutput`, `sample({token,samplePageMs}) -> sampledOutput`, `reset(context)`, `dispose()`. Both smoothing and display-time prediction belong to this plugin interface. The standalone refiner core is only one component of its future adapter. No asynchronous per-frame return, model loading, network or DOM work in callbacks. Creation/import happens outside frame processing. Pure module imports have no acquisition side effects; a selected module is trusted installed code.
- Input: read-only owned snapshot in panel-centred metres, 21 ordered joint XYZ and exact provider scores per hand; the original native packet/signals are retained outside this editable skeleton contract, not rewritten by outputs; raw provider ID/clock stamps plus mapped `capturePageMs`, arrival page time, mapping uncertainty (null if unknown), provider/session identity, epoch, source sequence, ingress generation, geometry generation and correction configuration generation. Optional existing per-joint observation support/last-supported mapped capture time is separate from scores. Per-camera/depth quality is unknown unless a future negotiated provider extension supplies it.
- Output: exactly matching identity token and hand set, 21 finite corrected XYZ per hand, same wrist, and exactly 21 joint provenance entries. No new hands, ID reassignment, native-field edits, gesture flags, capture timestamp edits, score changes or mesh output. Capture results preserve the wrist; a separately labelled display sample can predict wrist motion without overwriting capture evidence. The core owns/validates/copies returned arrays before publishing them; mutation of input/output after return cannot alter SDK or recorder state.
- Joint provenance: `kind: unchanged | constrained | inferred | held`, bounded reason code, raw-to-corrected displacement in metres and nullable constraint residual in metres. `held` additionally identifies the original supporting source sequence/capture time; it cannot be later than current input. Core verifies unchanged means identical, computes displacement itself, and checks all provenance bounds. Mixed constraints with imputation use `inferred`/`held`, not `unchanged`. Diagnostic residuals are never measurement confidence.
- Acquisition evidence: retain exact provider scores, whether this capture actually observed a joint, and last-supported capture time; unknown stays null. Inferred/held coordinates with raw score zero remain unsupported with ageing or unknown evidence. Even a constrained observed joint retains the provider's score and original supporting time, not solve completion time.
- Core attaches state `off | preparing | active | bypassed | failed`, correction owner/id/version/content hash, configuration generation and timing (`durationMs`, completion time on page clock). Time spent solving is not added to or substituted for capture time. Consumers distinguish corrected capture coordinates from the plugin's display-time sample. The contract assigns prediction to the plugin, but slice 1 and the capture-only refiner do not implement it.

Do not add these fields to HANDS v2 or native ABI, or overload a float score. They are renderer-side companion metadata on the new processing snapshot/optional SDK fields. A negotiated future mesh metadata capability can expose correction provenance; old mesh v1/v2 continue receiving their existing XYZ/evidence contract, now from the corrected final SDK sample. No fitter upgrade is required just to fit corrected XYZ.

### 4. Clocks, identity and reset fences

Temporal state keys include provider owner/source, consumer run/session epoch, hand ID and handedness, mapped capture continuity and correction configuration generation. The module sees capture cadence, not render cadence; duplicate source sequences are not solved twice. Non-increasing sequence, nonfinite/backwards mapped time and retired generations are rejected before processing, consistent with existing session admission. A geometry edit also starts a fresh ingress generation even though correction is pre-size; this clears downstream holds and prevents mixed old/new output.

Reset correction and SDK state at source/session replacement, clock remapping/discontinuity, geometry change, selected module/settings/on-off change, hand identity/handedness change, hand retirement/reacquisition, Stop and disposal. Appearance-only changes preserve state. Resetting one retired hand must not transfer its prior to another hand with a reused numeric ID; another continuously tracked hand need not lose its prior. If a provider silently reuses an ID without any observable boundary, the generic stage cannot prove identity; the refiner must guard implausible jumps and must not claim solved association.

Mode/configuration changes and active-to-failure bypass atomically release held interaction and pointer presses **without a click**, reset filters/debounce, retire pending mesh poses/generations, then admit current/new raw input. Appearance changes and mesh failures do not do this. Empty input and existing session stale clears have precedence over correction: no solve, held output, grace extension or late resurrection. Existing app grace and Hands explicit empty/250 ms clearing remain their current policies; no new anatomical hold timer extends them.

### 5. Failures, timeout and bypass

No selected/enabled plugin means no import, callback or correction copy on the legacy path. Preparing/missing/incompatible/failed correction uses current validated provider input through the legacy pipeline, with a compact existing-layer reason; never another plugin/source. Selection and intended on/off remain saved. Applied is acknowledged only at a frame boundary for the matching run, preset and correction generation, not merely after a save/import.

Approved v1 soft allowance: **2 ms for each complete process/sample callback plus its output validation**, core-owned, not an extra slider or plugin-provided infinite timeout. Benchmark total capture/render cost as well; this is an approved allowance, not a measured capability. Slice 1 publishes the constant only, without invoking callbacks or enforcing a running budget. If a callback returns after allowance, throws, returns a Promise, modifies input, changes IDs/count or the capture-result wrist, or supplies malformed output/provenance, discard the whole corrected frame, reset/retire that instance and enter latched failed-bypass on the current raw frame. No partial corrected/raw hand mix, no queue, no automatic retry on every frame. Retrying through the existing failed-layer Retry, a new valid configuration or a new run creates a fresh fenced instance. A failing reset/dispose also retires the instance, with bounded errors and no further callbacks.

**A synchronous infinite loop cannot be timed out on the same thread.** Measuring elapsed time only discards an overrun after return; a timer/AbortSignal cannot preempt it. Import/creation has the same trusted-code limitation. Async loading can retire a late completion after a proposed 3 s preparation deadline, but cannot interrupt synchronous module evaluation. Do not describe these as hard deadlines or guarantee uninterrupted interaction for hostile/hung modules. Requiring that guarantee rejects this recommendation in favor of contained external execution.

Callback inputs are bounded by current wire admission (up to 255 hands); transport/raw retention must not truncate to two. Benchmark the typical two-hand case and the admitted maximum. Frame-level over-budget failure falls back for the complete frame rather than silently dropping excess hands. Persistent preparation/processing failures never stop the provider or retain acquisition ownership.

### 6. Raw preservation, comparison and recording/replay

Maintain three explicitly named coordinate domains:

1. `providerKeypoints`: immutable original panel-metre capture, before correction and user transform.
2. `correctedKeypoints`: same capture, physical panel metres before user transform; absent when bypassed, not silently an old corrected pose.
3. Existing `Hand.rawKeypoints`: the effective, adjusted pre-filter SDK input. Its existing meaning stays; it is NOT renamed or represented as original provider raw. `Hand.keypoints` is the final sampled pose.

An optional bounded SDK processing snapshot/subscription pairs raw and corrected by epoch/sequence/hand/configuration token, with correction provenance. For a comparison overlay apply the **same** current wrist-relative user transform to both branches and the same scene mapping; never compare a raw optical frame to adjusted scene coordinates. Keep only the current paired frame and unsubscribe on disposal. Add one Raw/Corrected/Compare selection to the existing Hands diagnostic/view controls, available when a pair exists; no new recorder controls, page, toolbar action, capture side effect or save-success message. The branch is drawing-only and never dispatches raw pose to mesh or interaction.

Native `.hands` and retained provider `.xrbhands` raw packets remain byte-identical, before correction. The latter's currently reachable API hooks, not a Record button, are the integration point. Old files decode with correction off. Introduce provider recording format **v2** for an optional frozen correction selection/settings/module-content identity alongside the existing frozen adjustment profile, because the v1 portable profile does not carry correction. No module code, local paths, credentials or corrected joints go in raw samples. Keep v1 readers supported; do not silently add new mandatory fields to v1.

V2 replay uses its recorded correction identity/settings and user profile exactly once in a fresh replay epoch, not the live preset. If that exact checked module version/hash is unavailable, report corrected replay unavailable and allow explicit correction-off/raw playback through the retained replay API; never claim identical corrected replay or silently substitute a newer module. Replay can reproduce capture inputs but wall-clock overrun/failure history is not losslessly reproducible; comparison reports must identify processing version, bypasses and timing. No guarantee that inferred anatomy equals measured truth.

### 7. Declaration, selection and minimal UI

Example **proposed** `xrb-plugin.json` member (no proprietary implementation embedded here):

```json
{
  "handCorrection": {
    "version": 1,
    "id": "anatomy",
    "label": "Skeleton correction",
    "module": "dist/correction.js",
    "settingsVersion": 1,
    "settings": []
  }
}
```

One local declaration per plugin, stable catalog owner plus local ID (for example `workspace:example/anatomy`), same enabled/origin conflict behavior as `handMesh` and `handProviders`. Runtime code is a plugin-shipped module, not a provider DLL or mesh executable. Validate bounded metadata and a regular unlinked contained module and its complete statically declared relative dependency closure; no absolute/traversing/link escapes, bare/remote imports, dynamic arbitrary imports, native addons or ambient runtime search. Discovery reads metadata/stats and bounded static source syntax only, never evaluates/builds/installs/acquires. Content hashes bind snapshots; checks are not a sandbox. Bundling rejects nonportable closure/dependencies before activation.

Use the mesh schema's limits: at most eight boolean/bounded-number/select settings, defaults mandatory, select options 1–16, 2 KiB values, section bound 8 KiB. Do not reuse the mesh `program` or its preparation/job semantics. Core selects fixed stage order and failure policy; plugins cannot declare arbitrary order or bypass switches.

Per-preset storage: `correction:{version:1, selected:null|{owner,id}, enabled:boolean, settings:{...schemaVersionedPerPlugin}}`, independent of `postprocessing` mesh. Absent means off, no auto-selection. Reuse profile/registry revisions, exclusive atomic writer, field-wise conflict handling and preservation of unknown fields/unselected settings. Missing saved identity stays visible; toggling off retains it/settings. A legacy consumer never acknowledges correction active; use existing rebuild/relaunch guidance.

Mount a correction layer in the existing Post-process area, **before Mesh**, using its standard layer selector/on switch and existing finished-edit autosave/settings controls. No separate Apply/Save/Reload, default status banner, new Start, timeout controls or per-provider presets. Hide the empty new selector when no declaration/selection exists. Successful saves stay quiet; failed active correction uses the existing inline failed/bypassed state and bounded Retry. Changes apply only to runs bound to the edited preset, atomically at the frame boundary; source changes still wait for next launch. Reset follows existing layer/preset conventions without changing source or destroying another layer's settings.

### 8. Module delivery and contexts

Module availability must not depend on an author's filesystem at runtime. Resolve and build a checked, content-addressed selected module closure into the existing immutable app/runtime working snapshot. Hands and compatible managed native/dev/browser consumers load only a run-scoped same-origin artifact descriptor, never an absolute source path or arbitrary module URL. Retire descriptor/generation on owner loss; keep only bounded active/newest preparation. Changing to a module not present in the active snapshot requires a checked new artifact; unavailable/legacy clients bypass honestly until rebuilt/relaunched, not ad-hoc source serving.

Unlike a native mesh sidecar, the proposed portable correction module can run in browser joint contexts too. It does not enable Hand in a disabled app or make native acquisition compatible with a browser preview. Capability/version and supported source context must still be checked. Managed selection delivery follows existing profile run/preset fences; correction identity/configuration is a separate versioned envelope from adjustment v1, so old profile parsers cannot silently claim it applied.

Hosted Desktop/headset packages, source exports and browser publications include only the selected module's reviewed distributable built closure, schema values, version/hash and notices under neutral paths. No workspace sources, package managers, setup modules, model runtimes or paths are implicitly shipped. A selected nonredistributable/missing closure blocks a build that promises correction; opting correction off permits existing output. Packaged/published consumers freeze the selection and never follow author presets. Existing browser exclusions continue to concern **mesh**, not this portable correction module. Full distribution acceptance is a separate gate from metadata support.

### 9. Touched contract drift and delta ownership

The two delta files in this change cover ONLY the published capture/module contract and passive declaration/discovery. The previously proposed runtime/profile/replay/package deltas are deferred to their owning slices; they must not be finalized as delivered by this first slice. Main specs are not edited here. The following list retains the later slices' intended delta ownership.

- `hand-input`: qualify unchanged/default behavior by correction off; make correction-before-user-size and computed gesture semantics explicit; preserve native evidence; add optional raw/corrected/provenance without changing provider wire. Mesh remains input-neutral relative to whichever skeleton mode is active.
- `hand-postprocessing`: add separate correction contract, selection, checked module and soft failure semantics. Preserve mesh-only output and independent supervision. Reconcile `Mesh selection per hand preset`, whose last scenario currently incorrectly excludes offline mesh packages, with existing `Excluded contexts remain skeleton-only` and `Supervised local desktop lifecycle` hosted-package support. Scope the browser exclusions to mesh.
- `hand-provider-session`: raw recorder tap precedes correction; v1/v2 replay and epoch reset/freshness; correction never owns the camera lease.
- **Mesh policy drift:** `ui/features/hands/hands-view.js:setMeshRuntime` currently overrides SDK limits to 500 ms/20 mm/250 ms carry versus documented shared 100 ms/10 mm/no carry (`docs/hand-mesh-motion.md`, `hand-postprocessing` shared compensation requirement). Recommend a separately approved follow-up PR removing the viewport exception. It may visibly increase dropout for slow fitters, so it is NOT bundled into correction activation or disabled-path compatibility. Until that follow-up, preserve today's production limits in both correction modes; compare correction off/on within each consumer, and use an explicitly matched policy only in isolated cross-consumer fixtures. Do not relax SDK validity to make a correction demo look successful.
- The spec also says malformed/retired mesh clears immediately while ordinary `HandMeshClient.invalidate` can preserve carry. Record this in the same separate mesh-policy follow-up, including all failure/configuration invalidation paths, not just numeric limits. Correction's own mode reset must still retire all associated old mesh state; it must not silently change unrelated existing mesh failure policy.
- `docs/hand-adjustments.md` still describes offline mesh settings as unshipped; update the touched package wording with the same existing hosted-package policy, without adding unrelated packaging features.

### 10. Small pull-request sequence

The person authorized **only slice 1 in this PR**. Its narrowed proposal/specs/tasks and PR outcome cover that declaration/contract foundation; the architecture below is retained for later tasks. Slices 2–6 remain separate tasks/changes after refiner PR 91 and benchmark PR 90 merge. They are not current implementation checkboxes or acceptance claims.

| Slice / outcome | Narrow code boundary and focused acceptance |
| --- | --- |
| 1. Correction declaration and immutable contract | New neutral contract/types and catalog parser/contained closure discovery; mesh/provider registries unchanged. Fake modules only; ownership, passive discovery, unsafe paths and bounded settings tests. |
| 2. Canonical corrected ingress and effective input policy | `hand-source.ts`, `hands.ts` and pure test adapter for the parallel refiner API; exact bypass, all identity/reset/failure paths, fixed-length fixture through sampling and corrected gestures. Do not author the algorithm or import private source. Depends on slice 1. |
| 3. Preset selection and managed layer delivery | Server preset writes, existing Post-process layer controls and run-bound config acknowledgements; own-preset only, on/off autosave, missing/legacy/conflict/late ACK fixtures. Depends on slice 2; do not expose active controls until checked runtime loading is available. |
| 4. Checked module loading and portable snapshots | Working app/runtime artifact loader, dev/Hands same-origin delivery and frozen package/export/publication closure; version/hash and distribution rejection fixtures. Depends on 1–3; keeps acquisition independent, allows real selected activation. |
| 5. Raw comparison and versioned replay | Optional SDK paired snapshot, existing viewport diagnostic selector and v2 provider recording reader/writer; v1 unchanged, exact module mismatch explicit, no recorder button. Depends on 2–4. |
| 6. Downstream mesh input and integration acceptance | Fake mesh observes exact corrected final XYZ and ignores correction metadata when unnegotiated; off/on comparisons preserve each consumer's existing mesh policy. Fix the contradictory hosted-package wording and record mesh-policy drift for a separately approved follow-up. Capture benchmark/replay boundaries with the real refiner supplied by its owning task. Depends on 2–5. |

No slice promises proprietary fitter tuning, physical hardware proof or algorithm delivery by this worker. A minimal identity module fixture proves plumbing, not stability. The parallel module may implement a different API; its owning worker and this stage's implementer agree a thin adapter to this contract rather than rewriting either algorithm or generic transport.

## Risks / Trade-offs

- [Renderer blocking/hung trusted module] -> Explicit non-preemptive limitation and approval gate; benchmark real module, latch overruns off; require external containment if hard interruption is necessary.
- [Capture-only core mistaken for complete temporal stabilization] -> Require the plugin-owned constrained smoothing/display-time prediction adapter before activation; compare latency and jitter honestly rather than silently restoring SDK axis filters.
- [Native/computed gesture change and automatic bypass can release a hold] -> Explicit corrected gesture policy; all mode changes release without click and restart capture-count debounce; off remains baseline.
- [Plausible inferred joints mistaken for evidence] -> Preserve raw score/support/age; per-joint inferred/held provenance, no confidence inflation, no correction-based hand admission.
- [Different existing mesh policies distort cross-consumer comparisons] -> Preserve them for exact off-path compatibility, disclose both, use matched policies in isolated fixtures, and seek separate approval for production parity repair. Existing wall-benchmark 7% fast unavailability and severe-articulation >80% are limitations, not solved anatomy or real fitter rates.
- [Silent provider ID reuse] -> Reset at observable identity/epoch gaps and module plausibility guards; generic metadata cannot prove physical identity.
- [Exporting private modules/assets] -> Neutral core contract only, separately reviewed distribution closure and explicit licensing/export approval; no private report/source inventory in repository artifacts.

## Migration Plan

1. Execution location/non-preemptive allowance and plugin-owned smoothing/prediction/computed gestures are approved. Deliver only the declaration/contract slice now; production mesh parity repair remains a separate approval decision.
2. Land scoped slices disabled by default; old presets, raw recordings and consumers behave unchanged. Do not auto-enable the parallel refiner merely because it is installed.
3. Use fake identity/constrained/throwing/overrun modules and raw replay first, then adapter-level real-module timing. Refuse activation/release claims if targets are missed; revisit execution location instead of hiding stalls.
4. Check focused fixtures: fixed-bone variance before/after, partial support, still jitter, fast/reversal articulation, pinch/fist, crossing/reused IDs, empty/stale/Stop mid-hold, geometry and settings fences. Replay "truth" is provider interpolation, not independent anatomical ground truth. Report maximum length deviation after sampling/user scaling as well as timing P50/P95/P99 and bypass counts.
5. Mesh validation compares off/on using identical raw input, standard final SDK samples and each consumer's unchanged current policy with a fake fitter first; isolated cross-consumer fixtures explicitly select common 100 ms/10 mm/no-carry limits without changing production defaults. Real fitter/provider acceptance belongs to the owning private task/person, not a public CI dependency.
6. Rollback by disabling correction in the preset, with a safe generation reset and unchanged saved identity/settings. Packages/publications need rebuild to change their frozen mode. Existing raw recordings remain readable regardless of module availability.
