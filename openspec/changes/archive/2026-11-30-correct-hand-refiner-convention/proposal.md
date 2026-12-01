# Proposal

## Why

The standalone refiner curls fingers away from the palm under positive flexion and starts from undersized anatomy that its all-joints calibration gate rarely replaces. These defects dominate the 22–31 mm provider-reference errors on the two existing recordings and are invisible to tests generated solely by the refiner's own forward kinematics.

## What Changes

- Correct positive flexion to bend palmward for both hands while retaining the provider handedness labels and local-X mirror; document the convention evidence and independently test it.
- Seed hand size and individual proportions from an early robust supported window, then accept calibration per supported dimension rather than requiring every joint simultaneously. Keep active lengths fixed between explicit accepted updates, reject isolated noise, and expose update diagnostics. The approved follow-up permits sustained bounded re-estimation after cooldown, with best-support/upper-envelope evidence and protection against foreshortening-induced shrink.
- Add provider-coordinate regressions using both existing recordings and both synthetic-provider hands, including independently authored curls and per-joint-group error bounds.
- Replace the refiner result tables with matched before/after measurements against unchanged current SDK defaults, including capture-reference distances, stillness, fixed-bone behavior, angle jumps, all existing faults and runtime cost.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: Positive flexion follows provider palmward conventions; partially supported reliable windows can progressively personalize fixed anatomy with visible accepted updates; provider-derived quality evidence complements self-generated fixtures.

## Impact

Primary implementation: `packages/runtime/src/hand-refiner.ts`, its focused tests and runtime README. Offline adapters/metrics/tests under `packages/sdk/test/` and `docs/hand-refiner-results.md` will be updated as needed. No new dependency, provider ABI change, live ingress activation, display smoothing/prediction or gesture change is proposed.

Implementation must use default-branch code after PR #95 has merged; its recovery/solver/evidence behavior is retained. The plan can be reviewed beforehand, but implementation waits for both explicit plan approval and that merge. Separately queued solver-status, recovery-threshold and re-anchor-weight follow-ups remain separate.
