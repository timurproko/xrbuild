## Why

Photos and Hands takes lived in two drawers, and new data landed in the workspace. One Recordings drawer with one capture
slot, and one user-profile place for new data, is what the person asked for.

## What Changes

- The bundled recorder is named Recorder on every surface and uses the video-camera glyph.
- One Recordings drawer lists photos and Hands takes newest first, with platform and format filters, a photo viewer
  (eye switch, compare wipe, save and copy) and a Hands viewer (skeleton poster, local transport, explicit replay).
- The run-bar capture slot takes a photo on press; a context menu arms Hands, and Hands records with the same glyph pressed.
- New photos and takes are written under the user profile's `.xrbuild/recordings/{photo,hands}`; older workspace
  `screenshots` and `recordings` content is listed in place and never moved.
- A take remembers the platform it was captured on.

## Impact

Affects `hand-recorder` and the control panel's Recordings drawer. Video capture, the Debug Tests header slot and headset
checks are later parts.
