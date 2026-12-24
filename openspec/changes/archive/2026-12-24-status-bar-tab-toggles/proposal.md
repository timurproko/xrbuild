## Why

The status bar put More and the maintenance chips on the left and the console tabs (Jobs, Logs, Debug and contributed
views such as Recordings) at the right end, and every tab always showed. People want the tabs they open most next to More,
the maintenance labels out of the way at the right end, and a way to keep only the tabs they use in the bar.

## What Changes

- The status bar reads More, then the console tabs, from the left; Rebuild, Update and the Rebuilding, Updating, Exporting
  and Reloading labels sit at its right end. The handoff bar a restarted page shows before the real bar mounts puts
  Reloading at the right end too.
- More's menu ends with a separator and one checkbox per console tab, in the bar's tab order. Unticking a tab hides it from
  the bar on every page; ticking it brings it back in its place. The choice is kept in this browser across reloads, and
  every tab, including a newly contributed one, starts shown.
- Hiding the tab the open drawer shows closes the drawer. The drawer otherwise opens, switches, resizes, closes and keeps
  its tab order as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the status bar's left and right sides swap, and More gains a checkbox per console tab.

## Impact

Panel pages only: the status bar view, the console's saved state and the bar's styles. A Reloading label that takes the
Update chip's place now ends where the chip ended, at the bar's right end, instead of starting where it started. No server
route, setting file or plugin contract changes.
