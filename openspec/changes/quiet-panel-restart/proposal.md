# Proposal

## Why

A panel restart locks the page behind a Restarting dialog for about 19 seconds, and the reloaded page shows the same dialog until it is ready. People asked that restarts happen without a modal, labelled only as an automatic reload, so they barely notice.

## What Changes

- No restart path opens a modal. One status-bar label, Reloading automatically…, replaces Restart while the panel is away; the page stays visible, scrollable and readable.
- Controls that send to the panel wait, disabled with a tooltip, while it is away. Nothing is queued.
- `/api/ping` gains `ready` (first plugin discovery settled) and `uiRevision` (fingerprint of the served `ui/` files plus the SDK, chart, viewer, React and loaded panel-extension files served from outside it). The swap waits for `ready`, for a 10 s grace at most once the replacement answers.
- Apps, Plugins and Settings stay loaded when `uiRevision` is unchanged: they reopen their event stream and read their data again. Other pages reload.
- Before a reload the page saves scroll positions, focus and typed unsaved text, and restores them once startup reads settle.
- A restart that fails or takes over 30 seconds shows the readable notice with Restart and Close.

## Capabilities

### Modified Capabilities

- `control-panel`: replaces the requirement that the Restarting dialog stays until the page is ready.

## Impact

Panel server ping, status bar, navigation, restart wait, page loading, update activation, console data refresh and tests. No dependency or migration.
