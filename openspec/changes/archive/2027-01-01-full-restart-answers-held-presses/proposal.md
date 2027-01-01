## Why

When XR Build restarts fully, for example after an Update changed the front's own files, its front closes the public port. A press the front was still holding for the next panel at that moment was dropped: the connection closed with no answer, the page treated it as the panel being away and said nothing, so the press was silently lost.

## What Changes

- A full restart answers each press its front still holds, and never sent to a panel, as not started before the port closes. Nothing runs, so nothing runs twice.
- The page shows an XR Build restarted notice saying the action was not started and can be tried again once XR Build is back, instead of staying silent.
- Rebuild follows the restart when its own Restart request was held, as it does when the panel answers that it is restarting.
- Reads, event streams and upgrades close as before; the page reads again once the panel is back.

## Capabilities

### Modified Capabilities

- `control-panel`: a full restart answers the presses its front holds.

## Impact

The control panel's front and handoff supervisor, the page's request error handling and Rebuild's restart follow, with front, page and Rebuild tests.
