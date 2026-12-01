# Hand skeleton correction: declaration and contract

This is the **first slice only**: metadata parsing, passive catalog discovery, checked static module closure and
an immutable runtime capture contract. Installing a declaration does not enable correction. No module is loaded,
no preset/settings UI is added, and existing hand input, recording, mesh and build behavior remains unchanged.

## Approved execution and temporal ownership

The approved later pipeline runs a trusted synchronous TypeScript-authored module at shared hand ingress,
before user wrist-relative size/offset and SDK input. A **soft 2 ms** callback-plus-validation allowance leads to
latched bypass to current raw input on returned overruns/failures. It cannot interrupt an infinite loop, module
evaluation or other same-thread hang. The exported allowance constant is not active runtime enforcement.

A module declares `filteringPolicy`, never a user smoothing option:

- `owns-smoothing`: the plugin owns constraint-preserving capture smoothing and display-time prediction;
  SDK independent XYZ One Euro and prediction are skipped.
- `pre-filter`: the module cleans capture-time joints; the SDK retains its existing filters/prediction,
  then restores accepted capture bone lengths along the filtered directions, preserving the sampled wrist.

Computed gestures use corrected capture joints and capture-count debounce; sampling never advances debounce.
Held thumb/index tips cannot start computed pinch, and held curl/scale dependencies cannot start computed grab;
these captures clear start debounce rather than accumulating synthetic evidence. Native provider gesture policy
remains unchanged. Off retains today's complete processing exactly. Apps and Hands call the same ingress sample
seam before interaction and mesh. In pre-filter mode, final tip/marker aliases are rebuilt after length restoration.
In owns-smoothing mode, display samples are checked separately (their predicted wrist may move), preserve capture
age/grace and cannot refresh provider scores/support. A failed sample uses the retained current raw capture after
safe reset, once, without rerunning process or manufacturing additional gesture captures.

**Required follow-up:** the independently developed `@app/runtime/hand-refiner` / `refineHandStep` currently
returns corrected capture-time joints, provenance and residuals only. A temporal adapter supplying smoothing,
constraint-preserving display prediction, sample validation and reset/evidence/budget tests is still required.
It must not be advertised as supplied by capture-only refinement. The **Experimental refiner** adapter
truthfully declares `pre-filter`, not plugin-owned prediction. It is not enabled by default or a quality claim.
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
`handCorrectionRegistry` are server-side passive APIs; they are not mounted as new UI or routes here.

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
changed dependencies. A future snapshot builder must recheck before copying/activation; discovery is not an
authorization to execute a stale source path. These are consistency checks for **trusted code**, not a sandbox
against malicious code, global APIs, same-user writers or arbitrary side effects. Nothing installs, downloads,
executes or writes user state during discovery.

## Runtime contract

Import types/helpers from `@app/runtime/hand-correction`. This dependency-free entry is not imported into the
live ingress path by this slice.

- `CorrectionCaptureInput`: version 1, provider identity, consumer epoch, source sequence, ingress/geometry/
  configuration generations, original provider capture/publication clocks, mapped capture and arrival times,
  nullable mapping uncertainty, and the complete up-to-255-hand set. Each hand has 21 finite panel-metre joints,
  handedness/ID and acquisition score/support/last-supported mapped time. Scores keep provider meaning; unknown
  stays null. Original native optional fields/flags remain in the provider packet outside this editable skeleton
  contract; correction output cannot overwrite them.
- `correctionCaptureInput(value)`: validates, owns copies and deeply freezes input. It does not perform live
  sequence/epoch admission, source freshness, hand score gating or history management; those remain required
  integration work at ingress. Zero-score joints can have finite coordinates, but cannot claim current support.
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
  `process(capture)`, `sample({token,samplePageMs})`, `reset(context)` and `dispose()`. `process` owns capture
  correction/smoothing; `sample` owns constraint-preserving prediction and returns its target sample time
  separately from source/capture identity. Repeated sampling cannot refresh evidence. Runtime call scheduling,
  output sample validation, soft-budget enforcement, latched bypass and safe no-click mode resets are later work.

The shared ingress now owns source/epoch/clock/hand-identity, geometry/configuration, failure and Stop
reset fences. It admits a capture once, deeply freezes its provider skeleton/evidence, and runs one callback
before user size/offset. Off is the original prepare/push path with no capture copy or callback.
A returned callback-plus-validation overrun (2 ms), throw, asynchronous result, invalid output or false held
reference bypasses the **entire current frame** to raw, not a mixture or an old corrected pose. Three consecutive
execution failures latch correction off; explicit Retry/configuration or a new run is required. Reset/dispose
errors retire the instance. Valid solver budget exhaustion and bounded insufficient-measurement holding are
separate labelled outcomes, not execution failures. Mode boundaries clear downstream holds without click;
appearance edits preserve state. Empty/stale source rules take precedence; correction cannot extend grace.

Reset boundaries include source/epoch/clock/hand identity, geometry/configuration, failure and Stop.
Sampled joints still need the single user transform and common scene mapping. No provider ABI, HANDS packet,
raw recording format or mesh protocol is changed by publishing this contract.

## Focused checks

```text
node --test packages/runtime/test/hand-correction-contract.test.ts packages/control-panel/test/hand-correction-plugins.test.ts packages/control-panel/test/hand-mesh-plugins.test.ts
```

Fixtures use fake modules and isolated files; no camera, refiner, model, server or application starts.
