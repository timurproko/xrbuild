## Why

While one app ran and another was selected in Apps, the header showed a disabled Play and a disabled Pause beside the running app's status, so the running app could only be stopped after selecting it again.

## What Changes

- While an app runs, the Apps header's Stop, Pause, capture and status belong to that app and act on it, whichever app, tab or nothing is selected. When nothing runs, they belong to the selected app as before.
- Stop's tooltip and the status tooltip name the running app, as the header of the other pages already does; no header text is added.
- Stop stays disabled while an app launches and is enabled once it runs. A selected app's Start blocker, such as a missing display, disables only its own Start when nothing runs and never the running app's Stop.

## Capabilities

### Modified Capabilities

- `control-panel`: The Apps header's run controls follow the running app.

## Impact

Only the Apps page's header run control changes (`run-dock.js`, `host-run.js`, `api.js`); launch and Stop on the server are unchanged. The other pages already show the running app's controls in their header.
