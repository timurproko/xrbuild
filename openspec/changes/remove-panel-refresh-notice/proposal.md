## Why

Development file saves raise an unwanted Panel files changed toast over open dialogs. Removing only its button would leave unsolicited reloads and notice-only tracking behind.

## What Changes

- Remove the file-change toast, Refresh action, and automatic page reload path.
- Remove its unsaved-field/dialog tracking and job-status endpoint, along with obsolete tests.
- Keep shared asset-change detection and loaded stylesheet replacement without page reloads.
- Document the remaining stylesheet-only behavior and cover silent non-stylesheet saves.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Development asset changes update loaded stylesheets only; other changes neither notify nor reload.

## Impact

Affects the panel browser reload client, its dedicated status endpoint, focused tests and development documentation. Shared toast components/styles and the asset watcher/event stream remain in use and are preserved.
