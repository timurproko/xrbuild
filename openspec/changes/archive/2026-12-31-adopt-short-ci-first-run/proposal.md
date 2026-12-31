## Why

The shared planner already limits the control-panel groups, but the Node and Embedded jobs still use broad path inputs on the first pull request run. Repository-wide checks such as the file-size guard need to block pull requests without making unrelated package suites run.

## What Changes

- Adopt the shared `always` job for the Name guard, full frozen install, type checks, temporary-folder usage check, and the three module-boundary files. Preserve vendored verification and OpenSpec validation.
- Adopt `covers` for Node and Embedded, excluding panel tests from Node and including the two explicit Embedded fixtures. Remove the duplicate type check from Node and the obsolete control-panel `smoke` key.
- Keep the existing workflow triggers, concurrency, protected aggregate, and full nightly regression. Do not copy planner logic into this repository.
- Update the CI policy tests and the CI documentation to describe the actual short plan.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: Keep repository guards in short CI and select whole test jobs by their covered tests.

## Impact

Only repository checks, their documentation and policy tests change. Unreached package tests wait for the full regression rather than blocking the first pull request run.
