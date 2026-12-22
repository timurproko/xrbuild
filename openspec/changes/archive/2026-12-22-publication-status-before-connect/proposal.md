## Why

The panel answers the project list with each publication's cached status and refreshes a stale one in the background, announcing a changed status with a `publication-status` event. The Apps page opens its event stream only after its first reads. When the refresh its first read started ended before the stream connected, the announcement reached no page, and the page kept showing the old status (for example "Publish this app before building for Headset" after a publish) until some other event arrived.

## What changes

- The project list carries the publication status revision it was read at.
- The Apps page hands that revision back when it opens its event stream.
- When a status has changed since that revision, the panel sends `publication-status` to that page as soon as it connects, and the page reads the list again.

## Capabilities

### Modified Capabilities

- `control-panel`: Publication statuses announced before an Apps page connects its event stream.

## Impact

An Apps page opened while a publication status refresh runs shows the refreshed status once its stream connects. A page whose statuses did not change in between connects as before, with no extra read. Other pages' event streams, the status cache and its refresh timing are unchanged.
