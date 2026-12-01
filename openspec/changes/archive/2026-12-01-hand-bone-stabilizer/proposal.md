# Proposal

## Why

The constrained capture refiner still introduces substantially more provider-reference error and still jitter than today's SDK, while the downstream defects needing correction are narrower: variable segment lengths and occasional unsupported or isolated corrupt joints. A second, causal, geometry-only corrector will test whether preserving provider positions and directions can address those defects without compact-model fitting.

## What Changes

- Add an explicitly invoked immutable per-hand bone stabilizer with robust persistent segment-length learning, bounded diagnosed re-estimation, palm-local outlier holding and observation/correction/hold provenance.
- Preserve the wrist and measured finger roots, including the articulated thumb root; stabilize the fifteen finger segments rather than forcing five wrist-to-root spokes into a rigid template. Publish both subsets and the unchanged twenty-bone benchmark, never call the palm spokes fixed.
- Share dependency-free geometry and scalar calibration utilities with the refiner where behavior is genuinely common, preserving its existing defaults and tests.
- Add standalone and SDK-composed offline variants, matched provider-distance and fault metrics, epoch-separated segment variation, pinch displacement diagnostics and isolated timing on both existing recordings.
- Publish pass/fail results against explicit SDK-relative targets. This experiment supplies neither live pipeline integration nor a complete correction plugin.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: add standalone direction-preserving bone stabilization, bounded acquisition-evidence gating and comparable offline quality/cost evidence alongside, not in place of, constrained refinement.

## Impact

Planned runtime files: `packages/runtime/src/hand-bone-stabilizer.ts`, shared scalar-calibration/topology helpers and the explicit runtime package entry. Planned tests/adapters: `packages/runtime/test/hand-bone-stabilizer*.ts`, `packages/sdk/test/hand-bone-stabilizer-variants.ts`, existing `stability*.ts` and reusable cost runner. Planned human documentation: runtime README, stability benchmark guide and new bone-stabilizer results document.

No new dependencies, model assets, provider ABI/wire changes, preset/settings controls, recording rewrites, mesh-process changes or live SDK processing changes. PR 96 is an inspected but unmerged dependency for reusable calibration and matched provider-distance metrics; its code must be reconciled before implementation, not copied from an unreviewed parallel branch. All files in this change are planning artifacts until approval.
