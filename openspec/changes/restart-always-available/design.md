## Context

The status bar draws Restart from `STATUS_ITEMS`. An item in More with `idleRuns: false` is disabled whenever nothing
asks for it, so an up-to-date panel showed Restart greyed with the hover text Panel is up to date. Rebuild is a More
action of its own and is available whenever `maintenanceBlockers` names no reason. Both read the console's
`appRunning`, which is true from a launch's start until it has fully stopped.

## Goals / Non-Goals

Make Restart available whenever nothing blocks it, like Rebuild. Keep every real blocker with its reason. Leave Update
and the server's restart route unchanged.

## Decisions

- Restart's item sets `idleRuns: true`, so the status bar leaves it enabled when nothing needs it; its idle hover text
  becomes Restart the panel. Update keeps `idleRuns: false`.
- The console exposes `appStarted` beside `appRunning`: true only once the run is in its running phase, or while a
  Debug test holds the host. Restart waits for `appStarted`; Rebuild still waits for `appRunning`. A launch that hangs
  while starting or stopping is the case a Restart has to get out of, and the panel's restart route stops such a host
  cleanly first, because a manual Restart sends its confirmation.
- A Debug test keeps blocking Restart from its preparation on, as before: it owns the host for its whole run and is
  stopped from Debug Tests.
