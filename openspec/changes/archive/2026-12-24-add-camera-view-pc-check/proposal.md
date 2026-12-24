## Why

The hand tracker now skips frame sets that carry no new camera frame, so tracking fps should hold while the cameras' images stream to a Cameras card. That was measured only by replaying recorded timing and with a software camera. No PC check shows the camera view, so whether tracking fps holds on the PC with the real cameras is still unmeasured.

## What Changes

- Add the `cameraview` check, menu number 9, to the PC checks script: it runs the app with the camera view off for 60 s, then restarts it with the camera view on for 60 s, while the person moves a hand, switching the view for each run only through the panel's camera route.
- The log gives, per run, page fps, hand tracking fps and each camera's frames a second from the run's hand timeline, then a verdict: whether tracking fps with the view on stays within 5% of off, and whether each camera gives about 60 frames a second in both.
- The log says when the host streamed the cameras' images, from its host.log, so a Cameras card left open during the view off run shows in the log.
- Before the app starts, the check stops and says to press Rebuild when the host or the hand tracker build is not current. An app with no camera input ends the check with a message saying so.
- The host pacing summary gives each run its own pacing and starts a new state at each camera images line.
- `docs/pc-checks.md` lists the check.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a ninth check compares tracking fps and camera frames with the camera view off and on in one session.

## Impact

`tools/pc-checks/pc-checks.mjs`, its tests and a fixture of hand timeline camera records, and `docs/pc-checks.md`. No saved setting changes and no app, panel or host code changes: the check uses the panel's existing routes to switch the camera view during a run and to export the hand timeline.
