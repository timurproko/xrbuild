## Why

Small fixes to the control panel's interface, delivered together. In the status bar's More menu, Rebuild showed the
hover text "Rebuild everything from zero" and Restart showed "Restart the panel"; both only repeat the row's label and
are not wanted. Recordings showed a yellow note that the headset keeps a copy in the person's Meta account, with Got it;
that note is not wanted either, and the headset media sync reading behind it served nothing else. A Hands take was
saved as Untitled take, while a photo from the same app is named after it; a take should be named after its app too.

## What Changes

- Rebuild and Restart in More show no hover text while they are available and nothing needs them. A reason still shows:
  why a row is unavailable, or why a restart is needed.
- Recordings no longer shows the media sync note, its Got it button or the saved Got it state. The panel no longer reads
  the Quest's media sync after a headset photo, and Headset stereo photos no longer logs media sync or asks about
  meta.com/gallery. Photos, Copy, Save and Delete are unchanged.
- A Hands take recorded in a running app is saved under the app's name, the one its photos take, so its card and the
  viewer's title show it. A take without an app, and one saved before, keep their names; a rename still replaces it.

## Capabilities

### Modified Capabilities

- `control-panel`: hover text in the status bar's More menu.
- `hand-recorder`: no media sync note in Recordings, and Hands takes named after their app.
- `pc-checks`: no media sync reading in Headset stereo photos.

## Impact

The status bar's More menu, Recordings, the panel's screenshot routes and headset link, the Headset stereo photos test,
their tests and `docs/pc-checks.md`; the run's capture target metadata and the Recorder's save. Rebuild and Restart still do the same thing, and headset photos are taken as before.
