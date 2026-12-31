## Context

Debug Tests takes the panel's capture for each test from its preparation to its end (`acquireTestCapture`). The Update
queue waits only for a starting or running app (`appHoldsHost`), and the status bar's maintenance blockers read only
the console's run state, so a preparing test with no app yet left all three actions open.

## Goals / Non-Goals

- Block or queue Restart, Rebuild and Update during a Debug test exactly as for a running app, with the same words, on
  every page, and release them when the test ends, fails or is stopped.
- No new wording, controls or routes; other capture owners keep refusing Update.

## Decisions

1. The test's hold counts as holding the host: `appHoldsHost` includes it, so Update is queued, and the Update queue
   does not refuse the Debug test's own capture. Releasing the hold starts a queued Update, as an app stopping does.
2. The panel emits `debug-test-hold` when the hold is taken and released, and sends the current hold to each page when
   its event stream connects, so a page loaded or reconnected during a test is current at once.
3. The console counts the hold as a running app (`appRunning`). The status bar's blockers and the Update dialog already
   read it, so Restart and Rebuild show Stop the running app first and an Update press opens no dialog.

## Risks / Trade-offs

- The bar says Stop the running app first while a test prepares with no app yet. This keeps the running app's words,
  as asked; Stop test is the way to free them.
