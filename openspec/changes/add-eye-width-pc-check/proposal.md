## Why

Comparing Eye width Full and Panel on the PC with the 3D display meant switching the setting by hand in the Render tab, reading the fps widgets after each switch and typing the readings into a reply. A comparison check should run every setting it compares by itself and leave one log that covers all of them.

## What Changes

- Add the `eyewidth` check to the PC checks script: one app run at Eye width Full for 40 s, then Panel for 40 s, switched for that run only, sampling page and hand tracking fps and the drawn eye size every second.
- At the end the check keeps Panel on screen and asks what the person sees at thin edges, small text and the hand; Enter alone switches between Panel and Full to compare, and the typed answer goes into the log.
- The log gives both readings, their difference, whether the display squeezes each eye at all, and the typed answer.
- The host pacing summary reads the tracking rates the host now names in fps and splits its reports by Eye width as well as by Sync render with tracking.
- `docs/pc-checks.md` lists the check and tells agents that a comparison check switches every variant itself in one run.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a fifth check compares Eye width Full and Panel in one run, and the pacing summary follows the host's fps naming and Eye width changes.

## Impact

`tools/pc-checks/pc-checks.mjs` and its tests, and `docs/pc-checks.md`. The check uses the panel's existing route for temporary Render changes during a run, so no saved setting changes and no app, panel or host code changes. An app the core ships is read-only and cannot change Render settings, so the check needs an app of the person's own.
