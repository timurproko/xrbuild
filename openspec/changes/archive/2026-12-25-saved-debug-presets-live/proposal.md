# Proposal

## Why

A preset edited and saved on the Debug page reached an app already running from the panel only after a restart, so checking a change to the in-app overlay meant stopping and starting the app each time.

## What Changes

- After a Debug library write, the panel composes the presets the running app shows again; when their cards changed, the run takes them through its existing live overlay revision, with no restart.
- Saves that leave the run's cards as they are (another preset, the board's unsaved Custom values, only the overlay options) give the run nothing, so its overlay does not remount.
- A run started with the overlay off stays off, and a save that would take the run past 64 cards leaves its overlay as it was.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: saved presets reach a running app at once.

## Impact

The panel server's Debug library write route; one server test; the Debug guide. No change to the preset store, the Debug page, the runtime or packages.
