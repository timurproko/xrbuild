# Proposal

## Why

The shared CI planner now reads its footprint map from the newest scheduled or manually dispatched full run on `main`, so pull requests can test only what a change reaches. This repository recorded footprints only on the scheduled run, and merged them only when every control-panel group passed. One failing group therefore left pull requests without a map, although every group had uploaded its part.

## What Changes

- Record footprints, including the modules each browser test's page was served, on a manual dispatch as well as on the scheduled run.
- Merge the footprint parts whenever the plan succeeded and the run was not cancelled, even when a test group failed.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: A manual dispatch records footprints like the nightly, and a failing test group no longer withholds the merged map.

## Impact

CI only: `.github/workflows/ci.yml`, `docs/ci-build-gates.md` and `tools/pr-automation/ci-policy.test.mjs`. Pull request and `main` push runs record nothing new. A dispatched run adds the recording and one short merge job.
