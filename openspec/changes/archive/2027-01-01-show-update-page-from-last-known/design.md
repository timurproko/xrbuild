## Context

Measured in a disposable copy of the project, most of the time from the end of an Update to the new page was the new page's
own read chain: the apps, then the selected app's Run and Build views, then the packages and plugins. Each of those reads waits
for the new panel's first plugin discovery, which after a restart includes component readiness. The hidden page could only tell
the page in view to switch once that chain had finished and the restart hand-off was gone.

## Decisions

- The page in view keeps a snapshot in sessionStorage just before it starts loading the updated page: the last project list the
  panel answered, the run, the workspace, the packages and the selected app's Run and Build views. A page loaded out of sight
  gets a copy of sessionStorage when its load begins, and a page loaded the held way reads the tab's own, so both paths see it.
  It is taken once and is ignored after two minutes, as long as a restart hand-off is honoured.
- The new page draws from the snapshot before its reads, then reveals its content and sets `data-restart-drawn` on its root.
  The hidden page tells the page in view that it can switch once it is drawn this way; Restarting stays until the reads that
  the Update hand-off already waits for have loaded.
- The Run and Build stores take the snapshot's views through a seed that never replaces a view read on this page; the first
  live project list reloads both views as before.
- `state.lastKnown` marks the page as drawn from the snapshot. The run control shows Refreshing and is disabled, and Build and
  Publish wait with Refreshing, until the first live project list has shown and the Update hand-off's reads have loaded.
- The page holds background project reloads from the moment an Update job runs, and after one that ended needing a restart,
  until the page is replaced or carries on with the new panel. A held reload runs once when an Update fails, is cancelled or
  needs no restart. A list read during the hold is not kept for the snapshot.

## Risks

- For a few seconds the new page shows the apps as the panel before the Update described them; a change the Update made to an
  app's manifest shows once the new panel answers.
- The Debug tab and the Output list of the settings card read the new panel as before and show their own Refreshing state
  until it answers.
