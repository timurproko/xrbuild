## Why

Deleting a recording in the Recordings drawer left its tile in place for about 1.7 seconds, until the next list
refresh, which felt broken. Every Hands take refused to delete with "Recording changed; reload before editing",
because the drawer sent no revision. Hands takes had no Show in folder, the viewer had no Delete, and the hand glyph in
the run bar capture button looked smaller than the camera.

## What Changes

- A confirmed Delete takes the tile away at once and removes the file behind it; a refresh that still lists it does not
  draw it again; a failure brings the tile back in its place with a notice naming the recording and the reason.
- Deleting a Hands take names the revision the drawer last listed, so takes in the user folder and in the older
  workspace `recordings` folder delete the first time; the Recorder still refuses a stale revision.
- Each tile's menu offers Show in folder for Hands takes too, through the panel's one open-folder route.
- The viewer's menu ends with Delete; the Hands viewer gets the menu with Show in folder and Delete.
- Deleting a photo no longer waits for a plugin check before its files are removed.
- The hand glyph in the run bar capture button draws at 87.5% of the icon size instead of 75%.

## Impact

Affects the Recordings drawer and viewer, the screenshots open-folder and delete routes, and the Recorder's routes.
