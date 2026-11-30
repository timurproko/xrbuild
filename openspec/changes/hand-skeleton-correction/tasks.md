# Tasks

The person approved the execution and temporal-ownership decisions recorded in `design.md` and authorized **only slice 1 in this PR**. The single group matches its single Implementation outcome. No ingress, temporal adapter, UI, run loading, replay, mesh or packaging implementation is authorized here.

## 1. Correction plugins have a passive checked declaration and immutable current-capture contract

- [x] 1.1 Add neutral correction input/output/provenance/reset and plugin-owned smoothing/display-prediction interface types with contract documentation; verify finite 21-joint layout, immutable copies, unchanged capture wrist, evidence separation and token matching with focused contract fixtures.
- [x] 1.2 Add `handCorrection` manifest parsing, owner-qualified catalog availability and bounded settings validation; verify disabled/conflicting/missing owners and passive discovery without module evaluation in targeted panel tests.
- [x] 1.3 Validate contained regular module files and their relative static dependency closure; verify traversal, remote/bare/dynamic imports, links, bounds and changed contents are rejected in closure tests, and document the trusted-code boundary.

## Required follow-up (not current implementation tasks)

- After refiner PR 91 and benchmark PR 90 merge, implement the correction plugin's smoothing and constraint-preserving display-time prediction around `@app/runtime/hand-refiner` / `refineHandStep`; capture-only correction does not fulfill that responsibility. Add sample validation, temporal/reset/evidence tests and measure total capture/render callback cost before enabling it.
- Slice 2: ingress and corrected-input policy, safe callback/budget/failure/reset integration; computed capture-joint gestures; exact off-path compatibility.
- Slice 3: per-preset selection, existing layer controls and managed run/configuration acknowledgement.
- Slice 4: checked active module loader and portable run/build snapshots.
- Slice 5: raw/corrected comparison and versioned raw recording/replay.
- Slice 6: downstream mesh integration under unchanged existing limits; touched package/spec drift reconciliation. Production mesh-limit parity repair remains separately approved.
