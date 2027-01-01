## 1. Remove old leftovers in the fallback scratch folder at each run

- [x] 1.1 Keep a run's marker until everything else in it was removed, and record whether the run was kept.
- [x] 1.2 Sweep the Windows fallback at each run start, removing only leftovers no live run uses, within the run's time budget.
- [x] 1.3 Test the sweep's evidence rules and a killed run's removal at a later start, and document the sweep.

## 2. Remove Browser launch preview profiles after their browser exits

- [x] 2.1 Wait for what ran with a preview profile to exit before removing it, and log one line when it still fails.
- [x] 2.2 Remove old preview profiles no running process names at a later launch, never this panel's own.
- [x] 2.3 Test the wait, the log line, the later removal and the real process query, and document them.

## 3. Keep the Browser launch check's scratch below the runner's temp folder

- [x] 3.1 Set the check's test scratch below the runner's temp folder in the nightly job and the native lane, with a CI policy test.
