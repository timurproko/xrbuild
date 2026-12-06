## Why

Development file saves raise an unwanted Panel files changed toast over open dialogs. The person wants the existing status-bar Restart instead when a stylesheet swap cannot load the changed files, without unsolicited reloads.

## What Changes

- Remove the file-change toast, Refresh action, and automatic page reload path.
- Remove its unsaved-field/dialog tracking and job-status endpoint, along with obsolete tests.
- Keep shared asset-change detection and loaded stylesheet replacement without page reloads.
- Mark the existing bottom-left Restart item for other assets, unmatched CSS or a failed CSS swap, retaining normal work blockers and clearing after a fresh document loads.
- Reuse the current Restart action, which already restarts the server and replaces the browser document; prioritize that action until the changed browser assets are loaded.
- Document and cover status-bar signaling without toast or automatic refresh.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Development asset changes update loaded stylesheets in place; other changes require the existing status-bar Restart without a toast or automatic reload.

## Impact

Affects the panel browser reload client, existing status bar, obsolete dedicated status endpoint, focused tests and development documentation. Shared toast components/styles and the asset watcher/event stream remain in use and are preserved. No new control, persistence or restart implementation is introduced.
