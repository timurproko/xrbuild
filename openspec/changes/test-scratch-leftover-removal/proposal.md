# Proposal

## Why
A test command that is killed never reaches its own cleanup, and tests run without the test runner put their folders straight into the Windows fallback scratch folder, so old runs, test folders and browser profiles pile up there and nothing removes them. A Browser launch's preview profile that could not be removed also stayed in the person's temp folder without a word.

## What Changes
- Each test run in the Windows fallback removes old leftovers of earlier runs, only with positive evidence that no live run uses them, and keeps a run's marker until the rest of it is gone.
- Browser launch waits for what ran with a preview profile to exit before removing it, logs one line when it still cannot, and removes old preview profiles at a later launch.
- The Browser launch check with the runner's Chrome, in the nightly Host build and tests job and the native lane, keeps its scratch below the runner's temp folder.

## Capabilities

### Modified Capabilities
- `control-panel`: repository test scratch consumption, and removal of Browser launch preview profiles.

## Impact
`tools/test-runner` (run removal, the new fallback sweep), `packages/control-panel/src/preview-browser.ts`, `.github/workflows/ci.yml`, `.github/workflows/ci-lanes.yml`, their tests and `docs/development.md`.
