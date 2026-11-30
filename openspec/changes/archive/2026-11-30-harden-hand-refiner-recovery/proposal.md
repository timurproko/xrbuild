# Proposal

## Why

Prediction-dependent rejection can keep the constrained refiner attached to a wrong accepted pose, while its current evidence and solver result hide why a joint was held or a fit stopped. Harden the existing capture-time mathematics without rebuilding the provider, SDK or mesh pipeline.

## What Changes

- Priority 1: add measurement-initialized recovery beside normal tracking, prediction-independent candidate comparison, selective finger recovery, velocity reset and coherent-motion handling.
- Priority 2: complete palm-local unsupported-articulation holding, time-based velocity decay and explicit support age without extending existing grace deadlines.
- Priority 3: retain and instrument existing cost-reducing DLS acceptance/rollback; expose bounded-work exhaustion and insufficient-measurement outcomes with best accepted output.
- Separate provider score, scalar noise estimate, geometric flags, robust weight and accepted-support age; normalize joint residuals before Huber and keep the fixed 8 mm baseline for comparison.
- Rename the configuration-change penalty to articulation continuity, preserving the old option as a deprecated alias, and measure its lag separately. Use scaled relative-rotation temporal residuals, scale-fixed palm registration and stronger near-collinear support detection that accepts planar palms.
- Add module-level acceptance regressions and an opt-in stability variant module, with before/after comparisons against the unchanged SDK column on both existing recordings and all injected faults.
- Keep display smoothing/prediction, gesture policy and plugin failure fallback as separately owned follow-ups; no live integration or default SDK change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: extend standalone constrained refinement with recovery, local support holding, interpretable weighting, explicit bounded solver outcomes and reproducible comparative evidence. Reconcile the existing aligned-shape requirement from merged PR 91 into articulation-continuity terminology while preserving the old option alias.

## Impact

- Adapt `packages/runtime/src/hand-refiner.ts`, `hand-refiner-math.ts`, their focused tests/fixtures/cost runner and `packages/runtime/README.md` from merged PR 91.
- Add a test-side refiner variant under `packages/sdk/test/` using the existing `Variant` and `--variants` seam; add focused benchmark coverage and update `docs/hand-stability-bench.md` with results and limitations.
- No new optimizer/device/model dependency, provider ABI/wire changes, source activation, plugin implementation, gesture changes or mesh changes.
- Planning branch was fast-forwarded to current `main` at `5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a` after PR 91 merged. Its audited source/tests match `origin/feature/hand-refiner-core` at `ea4e76ff5e05509f189f252775b4bb04e2ea00ae` exactly. Implementation waits only for plan approval; no dependency files were copied or cherry-picked. PR 92 provides the separate correction contract, not an active ingress integration.
- See `audit.md` for the item-by-item code audit and `design.md` for boundaries, measurements and implementation choices.
