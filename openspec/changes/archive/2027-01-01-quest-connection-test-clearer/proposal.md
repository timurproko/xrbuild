## Why

The Quest connection test asked many questions with many differently named buttons, and it was unclear what to check. It is rebuilt so the panel does what it can read itself and the person answers Yes or No.

## What Changes

- The test has three steps, Cable, Cable after Wi-Fi and Wi-Fi; the panel sleeps, wakes and reads the Quest over adb, and the person acts four times in All steps.
- Every Debug Test question is answered Yes or No; Other exists only where a stated reason requires it.
- One row of dots for the whole test, with finished dots green; the header keeps one bar and shows Launching, Running and Stopping.
- The Results menu gains Delete all results with a confirmation.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Quest connection requirement, the substeps row, and three new requirements (answers, header, delete all).

## Impact

`tools/pc-checks`, the Debug Tests server and window, and `docs/pc-checks.md`.
