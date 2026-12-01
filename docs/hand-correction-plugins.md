# Hand skeleton correction: declaration and contract

This is the **first slice only**: metadata parsing, passive catalog discovery, checked static module closure and
an immutable runtime capture contract. Installing a declaration does not enable correction. No module is loaded,
no preset/settings UI is added, and existing hand input, recording, mesh and build behavior remains unchanged.

## Approved execution and temporal ownership

The approved later pipeline runs a trusted synchronous TypeScript-authored module at shared hand ingress,
before user wrist-relative size/offset and SDK input. A **soft 2 ms** callback-plus-validation allowance leads to
latched bypass to current raw input on returned overruns/failures. It cannot interrupt an infinite loop, module
evaluation or other same-thread hang. The exported allowance constant is not active runtime enforcement.

When correction is on, the SDK's independent XYZ One Euro smoothing and prediction must be skipped. The
**correction plugin owns constraint-preserving smoothing and display-time prediction**; computed pinch/grab use
corrected capture joints with existing capture-count debounce, and sampling does not advance that debounce.
Off retains today's complete processing/native-gesture policy exactly.

**Required follow-up:** the independently developed `@app/runtime/hand-refiner` / `refineHandStep` currently
returns corrected capture-time joints, provenance and residuals only. A temporal adapter supplying smoothing,
constraint-preserving display prediction, sample validation and reset/evidence/budget tests is still required.
It must not be advertised as supplied by capture-only refinement. Runtime integration follows the refiner and
benchmark work, not this declaration change.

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
- `HandCorrectionModule.create({version:1, settingsVersion, settings})` returns a synchronous instance with
  `process(capture)`, `sample({token,samplePageMs})`, `reset(context)` and `dispose()`. `process` owns capture
  correction/smoothing; `sample` owns constraint-preserving prediction and returns its target sample time
  separately from source/capture identity. Repeated sampling cannot refresh evidence. Runtime call scheduling,
  output sample validation, soft-budget enforcement, latched bypass and safe no-click mode resets are later work.

The planned reset boundaries include source/epoch/clock/hand identity, geometry/configuration, failure and Stop.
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

Fixtures use fake modules and isolated files; no camera, refiner, model, server or application starts.
