## Context

The shared planner balances control-panel groups by a duration map and narrows tests by footprints. The repository gave it no map, recorded footprints only from each control-panel test's own process, and recorded none for the Node and embedded tests.

## Decisions

- **Durations come from a reporter.** Each control-panel group runs a node:test reporter that sums each file's top-level test durations and uploads them; a script merges the groups of a full run into `.delivery/control-panel-durations.json`, which the planner step reads. A file missing from the map counts as the median.
- **Browser-served modules are recorded by the panel server.** A browser test's page requests modules from the panel server, which the test's own process never loads. While `XRB_SERVED_MODULES_FILE` is set, the server appends each file it sends; a wrapper runner turns the lines into the recorder's `browser-modules` file. The nightly sets it; pull request runs do not.
- **Node and embedded footprints reuse the shared record step.** Their tests start from package scripts, so a wrapper runner drops the reporter flags and runs the script with coverage on. Embedded tests run in a copy below `.artifacts`, so the wrapper rewrites those coverage entries to the repository path they were copied from.

## Risks and open items

- The recording paths run only in the scheduled run, so the first nightly after merge proves them.
