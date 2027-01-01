## Why

Small fixes to the control panel's interface, delivered together. In the status bar's More menu, Rebuild showed the
hover text "Rebuild everything from zero" and Restart showed "Restart the panel"; both only repeat the row's label and
are not wanted. Recordings showed a yellow note that the headset keeps a copy in the person's Meta account, with Got it;
that note is not wanted either, and the headset media sync reading behind it served nothing else. A Hands take was
saved as Untitled take, while a photo from the same app is named after it; a take should be named after its app too.
The running Debug test dialog kept Next and Stop test at the header's right, squeezing a step name such as Each
connected monitor in turn onto three lines, with Running before the step count while the step rows keep their pills at
the right; the page header's run control already has Stop. In a test's Tests list a step showed Done only while it was selected, so what was done could not be seen.

## What Changes

- Rebuild and Restart in More show no hover text while they are available and nothing needs them. A reason still shows:
  why a row is unavailable, or why a restart is needed.
- Recordings no longer shows the media sync note, its Got it button or the saved Got it state. The panel no longer reads
  the Quest's media sync after a headset photo, and Headset stereo photos no longer logs media sync or asks about
  meta.com/gallery. Photos, Copy, Save and Delete are unchanged.
- A Hands take recorded in a running app is saved under the app's name, the one its photos take, so its card and the
  viewer's title show it. A take without an app, and one saved before, keep their names; a rename still replaces it.
- The running Debug test dialog's header holds the title across its full width, with the step count under it at the
  left and Running at the right, on the edge of the step rows' pills. Stop test and Next leave the dialog: the page
  header's run control shows Stop, then a Next step icon button, then the camera and Running while a test runs. The
  dialog keeps the answers, Other and Record.

- Each step in a Debug test's Tests list shows the outcome of the newest result that reached it on the platform and app
  chosen in Run, selected or not, read from the saved results; All steps shows its own runs' outcome.

## Capabilities

### Modified Capabilities

- `control-panel`: hover text in the status bar's More menu.
- `debug-module`: the running test dialog's header, Stop and Next step in the page header's run control, and each
  step's latest result in the Tests list.
- `hand-recorder`: no media sync note in Recordings, and Hands takes named after their app.
- `pc-checks`: no media sync reading in Headset stereo photos.

## Impact

The status bar's More menu, Recordings, the running Debug test dialog and its Design samples, the panel's screenshot routes and headset link, the Headset stereo photos test,
their tests and `docs/pc-checks.md`; the run's capture target metadata and the Recorder's save. Rebuild and Restart still do the same thing, and headset photos are taken as before.
