# Proposal

## Why

The leak and completeness gates only protect output when they run. Without CI coverage, a core change that adds a marker or an undeclared dependency is discovered only when someone exports for a client.

## What Changes

- A CI job builds the desktop and source targets for the app template and one embedded project with fixture plugins, without private workspace credentials.
- The job runs the pipeline gates and fails with each finding's staged path and reason.
- A fixture test plants a marker and an undeclared file and expects the gate to refuse them.

## Capabilities

### New Capabilities

- `ci-build-gate`: CI coverage of public build targets and their gates.

### Modified Capabilities

- None.

## Impact

`.github/workflows/`, test fixtures under `packages/control-panel/test`, `docs/development.md`.
