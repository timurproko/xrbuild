# Proposal

## Why

Deliver small control-panel improvements together on one cumulative branch and draft PR, with a checklist that grows as changes are approved.

## What Changes

- Show green Running in the Apps Hands preset chip when the selected app's hand provider actually runs, including without mesh. Keep idle readiness and diagnostic feedback. Show Ready and Running in Design.
- Share the Apps sidebar list's spacing and card structure across Apps, Plugins, Settings and Design without changing page interactions. Show the shared list in Design Main and run the cross-page regression in browser-enabled CI.
- Keep the managed Vite watcher out of app scratch folders and report watcher errors without terminating the dev server.
- Keep session health and read-only run state independent of plugin discovery; bound requests that do need discovery and log slow stages.
- Keep the Runtime label in place while folding and reveal the tabs from left to right when they appear.
- Keep development snapshot generations (PR #217) separate.

## Capabilities

### Modified Capabilities

- `control-panel`: Live Hands preset status, consistent sidebars, dev watcher resilience, panel availability during plugin discovery, and the Runtime fold transition.
- `ci-build-gate`: Browser-enabled coverage of the shared sidebar list and live Hands preset status on all pull requests.

## Impact

Control-panel UI, shared styles, Design examples and focused UI regressions. Use this single OpenSpec change for the batch, folding in the source changes' spec deltas rather than importing separate active change folders.
