# Proposal

## Why

XR Build rebuilt only when a person pressed Run, Build or Publish, or accepted the Rebuild label. Even when the rebuild was quick, it appeared in front of the work as a label and a dialog. Part 1 of this plan made "is it out of date" accurate; this part does the rebuild itself while the panel is idle, so the work is already done when the person asks.

## What Changes

- A keeper in the control panel watches app folders, core sources, plugin sources and components, and schedules a content check about 2 s after the last change. It also checks at panel start, when a job, run or Update ends, and after a settings save. Watchers only schedule; the content checks decide.
- When a piece is not current and the panel is idle, the keeper starts one background job per piece in the preparation list's order, reusing its entries and the stale-app rebuild. Jobs carry a background mark and show in Jobs and Logs.
- A person's action cancels a running background job and the keeper reschedules; background work never refuses or delays it.
- The keeper starts nothing while an app, Debug scene or Hands session runs or starts, a job a person started runs, an Update is queued or desktop setup runs. It starts at Stop.
- Automatic refresh replaces only unedited core copies. An edited copy stays as it is, with one log line.
- A needed panel restart uses the existing quiet restart, at most once in two minutes.
- A failed background job is not retried until a watched input changes.
- Missing desktop prerequisites skip the native step silently; a person's own action still reports them.
- A setting (`GET/POST /api/background-rebuild`, a saved file, or `XRB_BACKGROUND_REBUILD`) turns it off. Managed test runs default to off.
- The Rebuild label, toasts and dialog stay as the fallback.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: stale parts rebuild in the background while the panel is idle.

## Impact

Control-panel keeper module, job runner (background mark and cancel), panel wiring, core copy refresh, the HTTP server's yield for a person's requests, three status-bar and Apps page filters, and tests. No visible control is added; the setting is reachable by route and environment only.
