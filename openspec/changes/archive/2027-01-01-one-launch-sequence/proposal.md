## Why

Two presses of Play on Browser or Desktop could both get in, because the launch was marked busy only after admission, which took up to 6 s. One of the two then failed with a dialog. Stop during admission or the job queue answered 200 and the app opened anyway, and a failed launch left only scattered log lines.

## What Changes

- One launch sequence in the run feature takes the launch lock when a press arrives, before run settings or screens are read. A second press is answered at once, starts nothing and shows no dialog.
- Stop ends a launch at any step (admission, job queue, Dev server, window wait) and ends what it started, naming anything it could not show ended.
- Every failed launch writes one log line with the app, platform, failing step, time in each step and the step's evidence.
- The lock is released in one place, however the launch ends, so a launch refused before it acquired anything, or stopped with its cleanup shown complete, can be pressed again at once.
- The page ignores a second Play press from the first.
- Stop reports any process it could not show ended. Dev processes stay on the polling tracker, whose limit tasks.md names, until the standalone launcher takes them over.

## Impact

Affects the control panel's launch entry (run feature, panel routes), the host runner's start hooks and the Apps page run dock. Headset Run takes the same lock and Stop and keeps its own steps.
