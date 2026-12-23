## Why

While Update shows because the remote has new commits and its Update job is queued or running, the status bar could still
show Update lit and enabled beside Jobs, as if nothing had started. A Rebuild already gives way to `Rebuilding...`.

## What Changes

- While an Update is queued or running, the status bar shows `Updating...` with a spinner where Update was, instead of
  Update, the same way `Rebuilding...` and `Reloading...` show. Update returns when the job ends only if the remote still
  has new commits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the status bar's Update item gives way to `Updating...` while its own Update runs.

## Impact

Status bar only. What needs or blocks Update, and the Update job itself, are unchanged.
