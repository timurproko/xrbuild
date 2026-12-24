## Context

`POST /api/run/cameras` with `{ enabled }` switches the running app's camera view without a restart and answers with the run state, whose `cameraView` says what holds. It refuses an app with no camera input. With the view on, the host streams the cameras' images, as it does while a Cameras card shows them, and host.log says `[host] camera images on` or `off` at each change. The panel's status line carries hand tracking fps but no camera rate. The hand timeline holds one camera record per frame the hand tracker takes from a camera, and covers the first 60 s of a run.

## Decisions

- **One run per view.** The app starts with the hand timeline, the view is switched right after the start, and the run is held for 60 s. Each view then has its own timeline, and the check stops each run and reads its host.log before the next start replaces it.
- **Camera frames from the timeline.** Each camera's frames a second are its camera records over the last 30 s of its run's timeline, after the view is switched and settled.
- **Verdict bands.** Tracking fps holds when the median with the view on is within 5% of the median with it off. A camera gives about 60 frames a second when it reads between 57 and 63 in both runs; above that the tracker counted deliveries without a new frame, below it the camera gave fewer frames.
- **Builds checked first.** The check reads the panel's host report before it starts the app and stops when the host or the hand tracker needs Rebuild, so a log is always of the tracker the workspace holds.
- **Images streamed with the view off.** The view off run is a reading without streamed images only when host.log has no `camera images on` line; when it has one, the log says a Cameras card showed them and to run the check again with it closed.

## Risks / Trade-offs

- Hand tracking fps varies with how the hand moves, so the 5% band can be crossed by movement alone; the samples table in the log shows each second of both runs.
- The check takes about 4 minutes because the app restarts for the second view.
