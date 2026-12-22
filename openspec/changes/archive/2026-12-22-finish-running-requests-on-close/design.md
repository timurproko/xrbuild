## Context

`server.close()` calls back once every connection has ended. A page that disconnects ends its connection while the panel's handler for its request keeps running, so close could close tools, dispose the panel and resolve under that handler. The server already tracks mutating requests in `activeMutations` for Restart, but close never waited for them.

## Decisions

1. Keep each request's handler promise beside its request. `activeMutations` stays the set of requests that may write; the new map holds every running handler.
2. Wait twice. Before closing tools, wait for running mutations, so an admitted save finishes with the services it uses still open. After the panel is disposed, wait for every handler still running, so a read that waited for a job disposal cancelled ends before close resolves.
3. Bound each wait by `serviceCloseMs`, the limit the panel already uses for cancelled jobs and service closes. When it passes, log that the work did not finish and continue, so a stuck request cannot hold Quit or Restart.
4. Requests that arrive after close begins are still refused as restarting; they end at once and add nothing to either wait.

## Verification

Exercise the real panel server with a real Run settings save whose page disconnects while the save is held. Close must not close services or resolve before the save is written. A save held past a short shutdown limit must not keep close waiting, and must write nothing.
