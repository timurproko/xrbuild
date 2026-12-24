# Proposal

## Why

The shared CI planner balances control-panel groups by measured test durations and narrows tests by footprints, but the repository gave it no duration map and recorded footprints only for the control-panel test files' own processes. Browser tests load the panel's modules in Chrome, so their footprints missed every UI file, and the Node and Embedded tests had no footprints at all.

## What Changes

- Commit a measured control-panel test duration map that the planner reads, and measure each control-panel file's duration on every run so the map can be refreshed from any full run.
- Record the modules each browser test's page was served in the nightly footprints.
- Record the footprints of the Node tests and the embedded owner tests in the nightly.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: The nightly footprints cover browser-served modules and the Node and embedded test files; groups are balanced by a committed measured duration map.

## Impact

CI only: `.github/workflows/ci.yml`, `.delivery/`, `tools/pr-automation/` and a recording hook in the control-panel server that is inert unless the nightly sets it. Pull request runs, test selection and the product do not change.
