## 1. Camera view comparison check in the PC checks script

- [x] 1.1 Add the `cameraview` check as menu number 9 with its step count.
- [x] 1.2 Stop before the app starts when the host or the hand tracker needs Rebuild, and end the check with a clear message for an app with no camera input.
- [x] 1.3 Run the app once per view with the hand timeline, switch the view for that run only, and hold 60 s sampling page and hand rates.
- [x] 1.4 Read each camera's frames a second from the last 30 s of each run's timeline and when the host streamed images from each run's host.log.
- [x] 1.5 Write per-view readings, each run's pacing and the verdict into the log; test the results, the camera rates, the pacing states and both stops; list the check in `docs/pc-checks.md`.
