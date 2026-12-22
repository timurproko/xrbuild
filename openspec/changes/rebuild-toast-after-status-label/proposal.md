## Why

After a plugin setting that needs a rebuild was saved on the Plugins page, the Rebuild needed toast could appear while the status bar did not show Rebuild yet. The page learns from its host read that a rebuild is needed, but it tells the status bar only when a later project or plugin list read ends; any redraw of the Apps detail in between raised the toast first. The toast points at the status bar's Rebuild, so it should come after it, never before.

## What Changes

- The Rebuild needed toast appears only once the status bar shows Rebuild. While the bar does not show it yet, the toast waits.
- The status bar tells the page when it starts or stops showing an item, so a waiting toast appears as soon as Rebuild shows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the Rebuild needed toast follows the status bar's Rebuild.

## Impact

Only the Rebuild needed toast of a locked Publish or Build changes, on the Apps, Plugins and Settings pages. Its text, action and when it closes stay the same. While the bar shows Restart instead of Rebuild, or hides Rebuild while a rebuild settles, the toast waits until the bar shows Rebuild.
