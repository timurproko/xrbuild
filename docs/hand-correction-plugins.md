# Hand skeleton correction

Hands → Mesh offers an independent correction layer before mesh, using the existing layer picker, on/off,
remove, declared settings and Retry controls. Off is the default. Presets save correction independently of
source/adjustments/mesh. Idle edits reach compatible Hands consumers of that preset; while a managed app runs,
Hands starts from its launch snapshot and keeps correction edits as run-only overrides, discarded on Stop without
writing presets. Opening the page or discovering/installing a declaration never enables correction or starts capture. Apps and Hands share
the same ingress and sampling policies. Existing raw recordings and portable build behavior remain unchanged.

## Layer stack

A preset's correction is an ordered list of skeleton layers (correction format version 2), each with an enabled flag and its own
settings; a version 1 preset reads as one layer. There is one layer per place: the Smoothing place (any non-post-filter module)
and the Constraints place (`core/constraints`). The list's order is the run order: a new layer joins at the end, an edited or
replaced layer keeps its index, and the Layers tab saves a new order when a skeleton card is dragged (`order` on the correction
PUT, naming every layer's `owner/id`). With Constraints first, Constraints solves each capture and Smoothing works on the solved
joints and gives the final ones. Layers share one 2 ms allowance per capture push and per display sample, so the later layer is
the one bypassed when it runs out. The live descriptor is a stack of the enabled layers in order; its key joins the layers' keys
and is what a run acknowledges. The Hand an app reads carries no rotations. While Constraints is the last layer, the Hands viewer
draws its joint rotations in the preview only, through the Joint axes checkbox in the Constraints card's Show row, and hand mesh plugins that declare
`joint-frames-v1` get them, with any `thumbRestFrame`, from the chain's final output; with Smoothing last there are none.
Build and Publish leave every layer out and the Build report names each one.
With both layers on, the viewer's Display lists each layer in run order; the first layer's row is off by default and
draws that layer's own output in the preview only. Each layer's skeleton has its own colour, kept per browser and picked
from the swatch in its card header.

## Approved execution and temporal ownership

The live pipeline runs a trusted synchronous TypeScript-authored module at shared hand ingress,
before user wrist-relative size/offset and SDK input. A **soft 2 ms** callback-plus-validation allowance leads to
latched bypass to current raw input on returned overruns/failures. It cannot interrupt an infinite loop, module
evaluation or other same-thread hang. The core enforces the returned soft allowance; it is not a hard deadline.

A module declares `filteringPolicy`, never a user smoothing option:

- `owns-smoothing`: the plugin owns constraint-preserving capture smoothing and display-time prediction;
  the SDK's One Euro filter and prediction are skipped.
- `pre-filter`: the module cleans capture-time joints; the SDK retains its existing filters/prediction,
  then restores accepted capture bone lengths along the filtered directions, preserving the sampled wrist.
- `post-filter`: core only (a plugin declaration with it is refused). The module runs on the final joints, after the SDK
  filter or after Smoothing, at capture and on every shown frame's predicted joints; it may also return 21 joint rotations
  per hand and a `thumbRestFrame` when it supplies meaningful thumb rotations. The runtime keeps both from the same
  sample and sends them under `joint-frames-v1` (see the [mesh protocol](hand-mesh-protocol.md#optional-joint-frames-joint-frames-v1)).
  A post-filter module never owns smoothing, and a selected Smoothing module keeps its own policy. The
  **Constraints** layer (id `constraints`) is the only post-filter module; see [measured results](hand-correction-results.md#constraints-measured-results).

Computed gestures use corrected capture joints and capture-count debounce; sampling never advances debounce.
Held thumb/index tips cannot start computed pinch, and held curl/scale dependencies cannot start computed grab;
these captures clear start debounce rather than accumulating synthetic evidence. Native provider gesture policy
remains unchanged. Off retains today's complete processing exactly. Apps and Hands call the same ingress sample
seam before interaction and mesh. In pre-filter mode, final tip/marker aliases are rebuilt after length restoration.
In owns-smoothing mode, display samples are checked separately (their predicted wrist may move), preserve capture
age/grace and cannot refresh provider scores/support. A failed sample uses the retained current raw capture after
safe reset, once, without rerunning process or manufacturing additional gesture captures.

The **Smoothing** (id `experimental-refiner`) is a pose-space engine that declares `owns-smoothing`: it filters
the palm pose and the bone directions itself and predicts the display pose, so the SDK's axis filter and prediction are skipped.
It is not enabled by default. The earlier capture-only refiner (`hand-refiner.ts`, `hand-correction-refiner.ts`) stays in the
repository for offline benchmarks only; no live registration loads it. See [measured results](hand-correction-results.md).
`handCorrectionModules()` lists lazy metadata/factories. `registerHandCorrection({owner,id,label,filteringPolicy,load})`
adds a neutral module through the same hook; duplicate identities are refused. Registration never calls `load`.
The experimental implementation loads only when explicitly selected. Another corrector can register without
provider-specific ingress changes or a dependency on an in-flight algorithm branch.

## Manifest

One optional `handCorrection` in `xrb-plugin.json`, independent of `handProviders` and `handMesh`:

```json
{
  "title": "Example correction",
  "type": "plugin",
  "version": "1.0.0",
  "handCorrection": {
    "version": 1,
    "id": "anatomy",
    "label": "Skeleton correction",
    "module": "dist/correction.js",
    "settingsVersion": 1,
    "filteringPolicy": "pre-filter",
    "settings": []
  }
}
```

The qualified catalog owner plus local ID identifies the correction, for example
`workspace:example/anatomy`. Labels are not identities. Disabled, ambiguous, malformed, missing and unsafe
modules do not win by directory order or borrow another owner's module. Availability means declaration/closure
checked, **not runtime ready**, selected in a preset or active. `discoverHandCorrectionPlugins` and
`handCorrectionRegistry` remain server-side passive APIs. The live catalog adds explicit lazy core registrations,
including Smoothing. A module exports its `HandCorrectionModule` as the ES-module default export.

A registration may carry `settingsVersion` and `settings` (the declarations the Layers card draws), and an instance may
implement `configure(settings)`. When only setting values change, the module is the same and `settingsVersion` is unchanged,
ingress calls `configure` on the running instance: no new stage, reset or boundary, so tracked hands and learned lengths stay.
A module without `configure`, or one whose call fails, is rebuilt as before.

Settings reuse the existing mesh **data** schema only: at most eight boolean, finite bounded number or select
fields with valid defaults, 1–16 unique select choices, and at most 2 KiB of supplied values. Unknown keys,
text/path/command fields, duplicate setting keys, `program`, `args`, runtime setup, stage order and bypass policy
are refused. `handCorrectionSettings` resolves declared defaults but does not persist preferences.

The module is built browser-compatible `.js` or `.mjs`, not raw TypeScript or a native executable. Discovery
validates each file as an ES module, including strict-mode early errors (such as duplicate lexical bindings,
illegal control flow and invalid regex literals), without importing, linking or evaluating code. It then follows
static `./` imports and reexports only, including cycles. Nested files are allowed; `../`, absolute, bare, remote, query/fragment, dynamic imports and
`require(...)` calls are rejected. Build dependencies into this portable closure rather than looking them up
in an ambient package tree. Existing contained-file checks reject symlinks/junctions/hard links. Bounds are
64 files, 1 MiB per file and 4 MiB total. Invalid UTF-8 or syntax is refused.

`checkCorrectionModuleClosure(root, entry, expectedHash?)` returns a sorted relative file inventory with sizes,
SHA-256 hashes and a closure hash binding the entry and inventory. Rechecking against an expected hash refuses
changed dependencies. Live activation rechecks before and after copying the closure, bundles only those checked
owned bytes into a bounded immutable working artifact, and serves a run-scoped content-hashed descriptor.
The consumer verifies its hash and imports a document-origin blob; no ambient dependency, arbitrary URL or raw
source path is imported. Local native/dev consumers fetch only from their launch-bound panel origin. Retired
runs cannot fetch artifacts; late preparation cannot reactivate a replaced configuration. Async preparation has
a three-second allowance, without pretending to interrupt synchronous evaluation. Discovery alone is not an
authorization to execute a stale source path. These are consistency checks for **trusted code**, not a sandbox
against malicious code, global APIs, same-user writers or arbitrary side effects. Nothing installs, downloads,
executes or writes user state during discovery.

## Runtime contract

Import types/helpers from `@app/runtime/hand-correction`; lazy registration is available through
`@app/runtime/hand-correction-modules`. Module factories and settings are checked before active configuration.

- `CorrectionCaptureInput`: version 1, provider identity, consumer epoch, source sequence, ingress/geometry/
  configuration generations, original provider capture/publication clocks, mapped capture and arrival times,
  nullable mapping uncertainty, and the complete up-to-255-hand set. Each hand has 21 finite panel-metre joints,
  handedness/ID and acquisition score/support/last-supported mapped time. Scores keep provider meaning and lie in
  0 to 1; unknown stays null. A tracker score a little over 1 (the rig recording reaches 1.04) reaches the module as 1,
  while the provider packet keeps the tracker's value. Original native optional fields/flags remain in the provider
  packet outside this editable skeleton contract; correction output cannot overwrite them.
- `correctionCaptureInput(value)`: validates, owns copies and deeply freezes input. It does not perform live
  sequence/epoch admission, source freshness, hand score gating or history management itself; shared ingress
  owns those checks. Zero-score joints can have finite coordinates, but cannot claim current support.
- `CorrectionCaptureOutput`: matching token and same hand order/identities/count, 21 corrected joints preserving
  the capture wrist, and 21 joint provenance entries. It cannot return scores, gesture decisions or native fields.
- `correctionCaptureOutput(input, value)`: validates/copies/freezes capture results, checks identity/token/wrist,
  and computes raw-to-corrected displacement. It is **not** the validator for display-predicted samples, whose
  wrist may legitimately move. Input acquisition evidence is never rewritten by this helper.
- Provenance kinds: `unchanged`, `constrained`, `inferred`, `held`; bounded lowercase reason code (48 characters),
  nullable nonnegative residual in metres, and only for `held` an original sequence/capture reference no later
  than the input. `unchanged` requires identical XYZ. Residual/displacement are diagnostics, not confidence.
  Live history must establish that a held reference really belonged to the same prior identity; a pure current
  capture validator cannot prove that history.
- Optional capture `status` distinguishes `converged`, `stalled`, `budget-exhausted` and
  `insufficient-measurements`. A valid best accepted budget result is not an execution failure.
  Cold/expired insufficient measurements can instead return `{version:1,token,available:false,status:'insufficient-measurements'}`.
  Neither form rewrites scores. `correctionProcessOutput` checks these forms, while `correctionSampleOutput`
  validates separately time-labelled prediction (whose wrist may move).
- `HandCorrectionModule.create({version:1, settingsVersion, settings})` returns a synchronous instance with
  `process(capture)`, `sample({token,samplePageMs,displayLeadMs})`, `reset(context)` and `dispose()`. `process` owns capture
  correction/smoothing; `sample` owns constraint-preserving prediction and returns its target sample time
  separately from source/capture identity in owns-smoothing mode. Pre-filter never invokes module.sample.
  In owns-smoothing mode `displayLeadMs` says how far `samplePageMs` lies past the page's draw: the measured time until
  the frame lights the panel, 8 ms where nothing measures it ([display lead](hands.md#to-the-time-the-frame-lights-the-panel)).
  A look-ahead limit tuned for 8 ms moves out by the rest; Smoothing predicts to this time itself. A runtime that sends no
  `displayLeadMs` means 8 ms.
  Repeated sampling cannot refresh evidence. Runtime scheduling, sample validation, returned soft-budget checks,
  latched bypass and safe no-click resets are shared by Hands and apps.

The shared ingress now owns source/epoch/clock/hand-identity, geometry/configuration, failure and Stop
reset fences. It admits a capture once, deeply freezes its provider skeleton/evidence, and runs one callback
before user size/offset. Off is the original prepare/push path with no capture copy or callback.
A returned callback-plus-validation overrun (2 ms), throw, asynchronous result, invalid output or false held
reference bypasses the **entire current frame** to raw, not a mixture or an old corrected pose. Three consecutive
execution failures latch correction off; explicit Retry/configuration or a new run is required. A good capture
ends a run of capture failures even when no frame was drawn between them, so isolated overruns while a busy page
starts two hands do not add up to a latch; once a sample has failed, only a good sample ends the run. Ordinary empty,
stale or cleared Hands input uses an identity reset, not a new-run epoch reset, and cannot clear that latch or
re-enter the latched module's callbacks. SDK track expiry also retires the module's per-hand anatomy/support
history, whether expiry is detected while sampling or before the next admitted capture. A backwards capture
clock immediately clears downstream tracks/holds and comparison output before rejecting that capture. Reset/dispose
errors retire the instance. Valid solver budget exhaustion and bounded insufficient-measurement holding are
separate labelled outcomes, not execution failures. Mode boundaries clear downstream holds without click;
appearance edits preserve state. Empty/stale source rules take precedence; correction cannot extend grace.

Reset boundaries include source/epoch/clock/hand identity, geometry/configuration, failure and Stop.
Sampled joints still need the single user transform and common scene mapping. No provider ABI, HANDS packet,
raw recording format or mesh protocol is changed by publishing this contract.

## Capture-only bone stabilizer

The opt-in `@app/runtime/hand-bone-stabilizer` is another capture kernel, not an activated correction plugin. `stabilizerCaptureFrame` maps a checked hand/token into explicit kernel context; `stabilizerCaptureOutput` converts a complete matching result set through the existing output validator. It preserves the capture wrist and scores. Standalone historical scores above 1 remain untouched, but the existing checked capture contract still enforces its original 0..1 domain. Nonfinite raw faults are tested at the standalone boundary, never by weakening that contract.

Exact current points are `unchanged`, supported length corrections are `constrained`, supported descendants depending on held guides are `inferred`, and missing/rejected joint guides are `held` with their real original sequence/time. Acquisition support and direction-dependency support stay separate. Held guides follow supported palm motion without velocity extrapolation; staggered losses cannot restart another joint's deadline. A missing/rejected wrist, cold missing history or expired required joint yields explicit unavailability, not a held wrist or raw substitution.

The module supplies no general smoothing, display prediction, ingress scheduling, budget enforcement or gesture policy. Existing SDK filtering/prediction remains untouched; its composition with this kernel is measured offline only.

## Gate-only capture experiment

`@app/runtime/hand-joint-gate` reuses shared raw-evidence gating without learning or replacing lengths. Its admitted provider XYZ coordinates and scores remain exact; only rejected joints use bounded palm-local holds, with observed/held provenance. Checked capture conversion maps observed to unchanged and retains genuine historical references. See [policy](hand-joint-gate.md) and [measured results](hand-joint-gate-results.md), including the explicit fault and cost failures.

This kernel declares **pre-filter** intent: today's SDK owns subsequent One Euro filtering and prediction. It is not a complete plugin under this first-slice temporal-owner contract. Live registration must use the separately reviewed ingress hook once it reaches the default branch; until then the supplied variants are benchmark-only. No second ingress path, preset controls or default activation is added here. The hook's proposed final sample-time capture-length restoration is separate from the gate and from the plain SDK composition measured offline.

## Focused checks

```text
node --test packages/runtime/test/hand-correction-contract.test.ts packages/control-panel/test/hand-correction-plugins.test.ts packages/control-panel/test/hand-mesh-plugins.test.ts
```

Contract/catalog fixtures are passive. Ingress/loader and isolated local API/browser fixtures additionally cover
live composition without devices or private sources; the explicit adapter fixture runs the experimental refiner.

## Raw capture comparison

Hands reuses its Display checkbox pattern for **Raw skeleton** while a correction layer is enabled. It is off
by default and browser-local. Ingress exposes only the current immutable capture pair with provider and corrected
physical coordinates kept separate from their identically transformed adjusted coordinates, plus identity/token
and provenance. Stale/retired/bypassed pairs are unavailable. The faint overlay uses the same scene mapping but
never feeds input, gestures, pointers or mesh; those continue to use the final sampled corrected skeleton.
While the comparison is on, ingress also feeds the same tracked frames to a separate viewer-only SDK filter with correction
Off and samples it at the same display time as the corrected skeleton, so the two differ only by the correction. That
filter never feeds input, gestures, pointers or mesh. Before its first frame arrives the overlay shows the capture-time
provider frame. Neither skeleton is independent truth.

## Current standalone replay and portable boundary

The new core recorded-input Hands target uses the current running ingress/correction and local replay input
clock, with causal bounded warm-up and reset-owned contact barriers. It never loads a captured correction
snapshot or enters the legacy frozen-profile replay path. Correction wall budgets remain wall based; optional
mesh observes only the final current sample, not muted acquisition or historical reconstruction.


Recording/replay of corrected frames and frozen correction snapshots in Desktop/headset packages, source exports
and web publications remain later slices. Existing raw packets/readers are untouched and legacy frozen-profile replay is
correction-off. Portable output contains no live correction descriptor, author path or credential. Rebuilds do
not promise correction in those outputs. The full refiner temporal adapter and broad performance/physical-quality
acceptance remain separate work. Mesh retention now follows the shared runtime policy in both apps and Hands,
without a viewport override; see [retention policy and measurements](hand-mesh-motion.md).
