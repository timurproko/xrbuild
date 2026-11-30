# Proposal

## Why

After an Update that changes loaded code, the panel shows "Updated, restart needed" and waits for a Restart click. The person already asked for the update; the extra modal step only delays loading the new code.

## What Changes

- When an Update finishes successfully and reports that a restart is needed, the panel restarts itself in place and reloads the page, without showing the Restart/Close step.
- The automatic restart never forces active work: if an app is running or other panel work is active, the restart is refused and the dialog keeps offering Restart and Close as today.
- An Update that fails or partially fails keeps the result dialog open with its Restart control, so the failure stays readable.
- A running app shows its status and a Stop button in the header of every page (Hands, Debug, Cameras, Plugins, Settings and tool pages), so it can be stopped without returning to Apps. Debug and Hands sessions keep stopping when their page is left.

## Capabilities

### Modified Capabilities

- `control-panel`: Update activation restarts automatically after a successful Update when the panel is idle; a running app's status and Stop appear in every page header.

## Impact

`packages/control-panel/ui/rebuild-dialog.js` (Update follow-up), `ui/navigation.js` (a non-forcing in-place restart and the shared header), a new `ui/app-run-header.js`, `GET /api/run/state`, their tests.
