# Proposal

## Why

Provider-independent correction needs a distinct, checked module contract before it can safely sit between raw acquisition and SDK input. This first slice establishes declarations, passive discovery and immutable capture data without changing today's pipeline.

## What Changes

- Publish the neutral correction module/capture/provenance/reset types and capture validators at `@app/runtime/hand-correction`.
- Parse a separate version-one `handCorrection` declaration with bounded boolean/number/select settings, independent of `handProviders` and `handMesh`.
- Discover owner-qualified installed correction modules passively, validate their contained static JavaScript dependency closure and hash its contents, without executing code, writing preferences or starting devices/processes.
- Record the approved architecture in `design.md`: trusted synchronous in-process correction at ingress, soft 2 ms allowance with latched raw bypass; correction-on skips SDK axis filters/prediction and assigns constrained smoothing/display-time prediction to the plugin, with computed corrected-joint gestures. Off remains unchanged.
- Explicitly defer runtime integration and temporal implementation: the independent `refineHandStep` core currently returns capture-time correction only. Its smoothing/prediction adapter is a required follow-up after the refiner and benchmark merge, not a feature delivered here.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: Published immutable correction capture/provenance contract and explicit plugin temporal-ownership interface, without enabling correction in SDK input.
- `hand-postprocessing`: Separate passive correction declaration, bounded settings and checked static module discovery.

## Impact

Only contract helpers/types, a runtime package subpath export, plugin metadata parsing, a passive server registry/closure checker, documentation and focused tests change. No `HandFrameIngress`, `HandInput`, provider ABI/wire, UI, preset persistence, run loading, recording/replay, mesh policy or packaging behavior changes. The full approved architecture and six-slice roadmap remain in `design.md`; later behavior needs separately scoped changes, not this PR's finalization marker.
