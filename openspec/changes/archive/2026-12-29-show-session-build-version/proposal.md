## Why

The Debug overlay's Session card shows which app session is running but not its build version. A version readout lets people identify the build they are diagnosing without leaving the app.

## What Changes

- Add a read-only **Build version** row immediately below **Uptime** in Session.
- Show the version already assigned to the running app at launch, or the usual `--` when none is known. The row uses Session's existing item visibility setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Session shows the running app's build version.

## Impact

The existing host Session topic gains one optional text reading. The shared Session renderer and item settings use the existing field machinery. No package format, version selection, overlay control, or host status line changes.
