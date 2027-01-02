## Why

Camera view should keep running when the panel cannot report which host and hand tracker builds it is using. The requested fix restores the existing fallback without changing the stale-build check.

## What Changes

- Log the host preflight failure and continue with the existing builds.
- Keep refusing to start when the panel reports an outdated hand tracker.

## Capabilities

### Modified Capabilities

- `pc-checks`: Camera view continues when host preflight cannot read build information.

## Impact

Camera view's run log and preflight; no changes to prerequisites or launch sequencing. The repair scope is approved by the task request.
