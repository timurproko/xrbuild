# Design

## Context

The shortcut's startup coordinator (`tools/panel-bootstrap/bootstrap.mjs`) probes `/api/ping` and only knows `matching`, `other` and `free`. An XR Build panel with a different core or workspace counts as `other`, so the coordinator spawns a new panel. The panel's `launch()` compares only workspace and projects, finds a match, logs "already running" and exits 0. Every Retry repeats this.

## Decisions

- **Identify the holder.** The probe returns `matching`, `xrb-other` (an XR Build panel with its core, workspace and projects), `foreign` (anything else, with the listening process name and id from the OS) or `free`.
- **Idle XR Build closes without a question.** For `xrb-other` the coordinator sends that panel's `POST /api/quit` and shows "Closing the other XR Build — Waiting for port 5181 to free up…".
- **Ask only when closing stops something.** A quit answered 409 with `needsConfirm: 'quit'` becomes state `confirm` with the panel's reason; a `foreign` holder becomes `confirm` with its name and process id. Buttons: Keep it running, Stop and switch.
- **Stop and switch.** For a busy panel it repeats the quit with `confirm: true`; for a foreign program it ends that process id after re-checking it still holds the port.
- **30 s fallback.** When an XR Build panel still holds the port 30 s after a successful quit request, the coordinator ends its process (verified as the holder of the port) and continues.
- **Keep it running** ends the session without starting a panel; nothing is closed.
- **Panel check agrees.** `launch()` treats a running panel with a different core as `workspace-mismatch` too, so a mismatch can never exit as success.

## Risks

- Ending a process is irreversible. Mitigated: it happens only after Stop and switch, or after the panel itself accepted the quit, and only for the process verified to hold the port at that moment.
