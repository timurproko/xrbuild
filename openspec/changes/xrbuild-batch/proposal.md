# Proposal

## Why

Deliver small control-panel improvements together on one cumulative branch and draft PR, with a checklist that grows as changes are approved.

## What Changes

- Show green Running in the Apps Hands preset chip when the selected app's hand provider actually runs, including without mesh. Keep idle readiness and diagnostic feedback. Show Ready and Running in Design.
- Share the Apps sidebar list's spacing and card structure across Apps, Plugins, Settings and Design without changing page interactions. Show the shared list in Design Main.
- Keep the managed Vite watcher out of app scratch folders and report watcher errors without terminating the dev server.
- Keep development snapshot generations (PR #217) separate.

## Capabilities

### Modified Capabilities

- `control-panel`: Live Hands preset status, consistent sidebar lists and managed app dev watcher resilience.

## Impact

Control-panel UI, shared styles, Design examples and focused UI regressions. Use this single OpenSpec change for the batch, folding in the source changes' spec deltas rather than importing separate active change folders.
