## Context

`Panel.cachedStatus` answers from its cache and starts a background read for a status older than its maximum age, then sends `publication-status` to every connected page when the result differs. The Apps page (`ui/features/apps/live-events.js`) calls `connect()` only after its first reads, deliberately, to keep the browser's few connections for those reads. An event sent between a page's project read and its connection is therefore lost to that page.

## Decisions

1. Count the announcements. The panel increments a counter whenever it sends `publication-status` and exposes a revision made of its instance id and that counter, so a revision from another panel instance never matches.
2. The project list reads the revision before it reads any status. An announcement made while the list is composed is then newer than the revision the page holds, so it is never lost; at worst the page reads the list once more.
3. The page keeps the revision of the list it last applied and passes it to `/api/events` as `publicationStatus`. When it differs from the current revision, the panel writes one `publication-status` event to that connection alone before adding it to the hub. The page already reloads the list on that event.
4. Other alternatives were rejected. Connecting the stream before the first reads would take a connection from them and run event handlers before the page has its state. Reading the list again on every connection would add a read and a redraw to every page load.

## Verification

A Chrome test holds the Apps page's event stream request in the browser until the refresh its project read started has been announced to no page. Once the request continues, the Publish tab's Live list must show the published app without a reload.
