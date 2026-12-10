## Why

Several panel annoyances surfaced in daily use: a development snapshot kept stale plugin code after a fresh launch, a
prepared runtime mirror dropped lock files, a finished Update could bring its dialog back asking for a Restart click,
and pressing Install for prerequisites first showed a second Install button.

## What Changes

- Development snapshots adopt the source plugin code on every launch and copy prepared runtimes byte for byte; only a
  changed plugin settings file still warns.
- A successful Update that needs a restart restarts the panel by itself once it is idle, with no dialog; a refused
  automatic restart reopens the dialog with Restart.
- The finished Update dialog shows Updated successfully with one line of what moved, has no Autoclose toggle, and a
  shown Restart is its only button.
- Pressing Install opens the setup dialog already installing, with the spinner and Cancel from the first frame.
- Plugin settings store only values that differ from their defaults, so a plugin's changed default reaches people who
  never chose otherwise.
- A plugin setting can show what the running app actually uses right after its field, such as a loaded library
  version.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: development snapshot freshness, Update activation, Update result and dialog actions, and the
  prerequisite install dialog, and plugin settings storage.

## Impact

`packages/control-panel` (dev workspace, rebuild dialog, navigation, setup view, prerequisite resource pin) and its tests.
