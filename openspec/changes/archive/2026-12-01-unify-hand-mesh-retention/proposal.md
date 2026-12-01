# Proposal

## Why

Managed apps discard compensated hand meshes at 100 ms source age or 10 mm joint residual, whereas Hands overrides those values to 500 ms, 20 mm and 250 ms carry. This contradicts the shared-validity contract and can cause avoidable app flicker, while worker omissions remain a separate source of missing geometry.

## What Changes

- Extend the existing virtual-clock and real-transport mesh benches to attribute unavailable hand-renders to age, residual, unsafe input, transport failure and processor omission, including overlapping causes.
- Introduce one runtime-owned retention policy for managed apps and Hands, selected from paired measurements against both existing policies.
- Add bounded per-hand hysteresis with current-pose compensation and clean reacquisition, without retaining unsafe, unrelated or retired geometry.
- Replace viewport-local overrides and frozen-transform carry with shared behavior; add policy-parity and safety regressions.
- Update the hand-postprocessing requirements and motion documentation with the selected bounds, before/after unavailable fractions and visible-residual/source-age distributions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: One measured retention policy, bounded hysteresis, immediate safety invalidation and separate processor-omission/client-rejection accounting.

## Impact

Runtime mesh client, protocol age policy and motion limits; app runtime wiring; Hands viewport; SDK compatibility reexports; existing SDK motion bench, panel wall-clock bench and worker fixture; focused mesh client, generation, drawing-state and viewport parity tests; `docs/hand-mesh-motion.md`. No private plugin implementation, provider/filter/gesture changes, model downloads or new dependency is proposed. Planning only: final numeric bounds and measurement results are produced after approval, not claimed by this proposal.
