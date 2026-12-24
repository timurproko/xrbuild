## Context

The panel's run state carries the host's status: `handState` (`off`, `starting`, `running`, `needs-setup`, `device-missing` or `failed`) and `handText`, the hand tracker's latest status line. While a first start on TensorRT builds the hand models, the tracker reports `starting` with a line naming the build and the seconds so far; closing the app throws the build away. The host's hand timeline covers the first 60 s after the host starts, and the panel's `startedMs` is taken as it starts the host.

## Decisions

- **Wait inside the start.** `AppRun.start` returns only once hand tracking runs, so every check that runs an app (hands, delay, sync, eyewidth, scene) records tracked hands without its own wait.
- **Wait, do not restart, while the tracker prepares.** A restart would throw away a TensorRT build; the check waits up to 6 minutes, above the 1.5 to 4 minutes such a build takes. A missing camera is waited for too, as the tracker itself waits for it.
- **Stop on setup or failure.** `needs-setup` and `failed` will not clear by waiting, so the check stops with the tracker's text.
- **Restart once for a late timeline.** With the hand timeline, the check measures lateness from the panel's `startedMs`, the timeline's clock. Tracking 15 s or more after the start leaves under 45 s of the timeline, so the check restarts once; the build is kept, so the second start tracks at once. A second late start is recorded as it is rather than restarted again.
- **Panels without the fields.** A status without `handState` (an older panel) counts as ready, as before; a status without `handText` shows the state alone.

## Risks / Trade-offs

- A run whose tracker reports `starting` for more than 6 minutes ends the check; the log names the tracker's last status.
- A timeline check whose tracking starts late takes one more app start, about 30 s.
