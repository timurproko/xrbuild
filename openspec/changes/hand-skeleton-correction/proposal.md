# Proposal

## Why

Provider skeletons can contain unstable or anatomically implausible joints, while independent downstream smoothing and prediction can stretch bones further. A provider-independent correction stage must improve the skeleton used for interaction and subsequent mesh fitting without changing raw acquisition evidence or the existing disabled path.

## What Changes

- Add a distinct optional `handCorrection` plugin declaration and per-preset on/off selection, separate from skeleton acquisition and the asynchronous, mesh-only `handMesh` contract.
- Propose a trusted synchronous runtime module at `HandFrameIngress`, before user size/offset and `HandInput.push`; execution location remains a person-approved decision with alternatives, measured transport evidence and limitations in the design.
- Define current-capture input, corrected joints, per-joint provenance, clock/identity/reset fencing, bounded admission, explicit failure bypass and unchanged provider ABI/wire formats.
- When correction is active, use corrected, adjusted joints for computed pinch/grab and bypass independent SDK axis filtering/prediction so those operations cannot undo constraints. Preserve native signals as raw evidence rather than combining native decisions with corrected geometry.
- Keep immutable provider raw recording and same-capture raw/corrected comparison; expose acquisition evidence separately from correction provenance and fit diagnostics.
- Reuse existing passive catalog, contained module, preset writer, layer controls and managed delivery patterns. Ship only checked selected module closures, not private source or machine-local paths.
- Reconcile contradictory hosted-package exclusions in preset requirements and document Hands mesh-limit drift for separate approval; correction does not change existing consumer mesh limits. Mesh fitting remains downstream, asynchronous and geometry-only.
- Leave correction disabled by default. Enabling correction intentionally changes joint and gesture semantics; disabling preserves today's behavior.

## Capabilities

### New Capabilities

None; the existing hand pipeline capabilities own this behavior.

### Modified Capabilities

- `hand-input`: Optional canonical correction before adjustment/SDK input; explicit filtering and gesture policy; separate raw, corrected and observation provenance.
- `hand-postprocessing`: Separate correction declaration/selection/module contract from mesh supervision; unchanged consumer mesh policy and consistent hosted-package scope.
- `hand-provider-session`: Raw tap before correction, correction-aware replay and generation/freshness retirement without changing acquisition ownership.

## Impact

Planning only: no provider, runtime, UI, host, fitter or algorithm implementation changes in this PR. Future work touches `packages/runtime/src/hand-source.ts`, `hands.ts`, launch/profile delivery, plugin metadata/catalog and preset persistence in `packages/control-panel/src`, Hands layer/view components, checked runtime/app build snapshots, and focused SDK/panel fixtures. The independently developed refiner supplies the first module through an adapter; its algorithm, private fitters, models and tuning are outside this change. No physical-device accuracy or execution-time guarantee is claimed.
