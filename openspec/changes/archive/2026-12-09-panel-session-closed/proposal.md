## Why

When a panel's server stops while a page is still open (its terminal closed, its process ended, a development panel
stopped), the page keeps the last state it knew. The status bar can still offer Restart, which asks the stopped
server to restart itself and fails with the browser's raw "Failed to fetch". Nothing tells the person that the
session is over or what to do.

## What Changes

- An open page whose panel stops answering, with no preparation or restart under way, shows a Session closed dialog:
  an icon, the title, a description naming the panel address and how to continue, and Reload. It has no spinner.
- While the panel is gone the status bar offers no maintenance action; it shows Session closed, which opens the
  dialog again after Close.
- The page reloads by itself as soon as the panel answers again.
- Restart that reaches no panel and no preparation shows Session closed instead of Restart failed with a network error.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: open pages and Restart when the panel has stopped.

## Impact

`packages/control-panel/ui`: the status bar (`status-bar.js`), the restart flow (`navigation.js`), the shared icon set
(`design-system.js`) and their styles. Every panel page that mounts the status bar gets the behaviour. No server change.
