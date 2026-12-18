# Proposal

## Why

Clearing Jobs, dismissing Update progress, and a failed passive Settings read can each hide information the person needs to recover. Fullscreen close also needs an explicit way for encapsulated app controls to clear held input, and Reset Run settings should say what it could not remove.

## What Changes

- Keep the latest maintenance attempt separate from clearable job history so failed Rebuild recovery stays available.
- Let queued errors appear after Update Retry progress is dismissed, even while the job-status read is pending.
- Carry a receipt refresh notification past an older failed passive read without extending the existing action wait.
- Export a runtime hook for app-owned input cancellation when fullscreen close confirmation takes over.
- Show every kept path and reason from Reset Run settings, after the upstream Reset report lands.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Maintenance recovery, error queue handoff, receipt refresh recovery, Reset diagnostics, and the close modal's key-target boundary.
- `app-runtime`: App-owned input cancellation registration and cleanup.

## Impact

Control panel job state, status bar, dialogs, and Apps Settings; the standalone runtime public entry and README. Use focused tests and leave the audited prerequisite resources unchanged.
