## 1. Wait for hand tracking in the PC checks script

- [x] 1.1 Wait after each app start until the run's hand tracking runs, up to 6 minutes, logging each new tracker status, and stop with the tracker's reason when it needs setup or fails.
- [x] 1.2 Restart a hand timeline run once when its hand tracking ran 15 s or more after the app started.
- [x] 1.3 Name the tracker's status in each per-second sample where hand tracking did not run.
- [x] 1.4 Test the wait, the stop, the restart and the samples against a stand-in panel, and describe the wait in `docs/pc-checks.md`.
