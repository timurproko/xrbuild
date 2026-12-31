## Why

The person reviewed the Recordings drawer and its full-screen viewer and found faults: the viewer's More options menu
did not open, and a Desktop photo of an app run in 3D showed both eyes side by side instead of one eye with the eye
switch and Compare. Further review items join this change as they are reported.

## What Changes

- The viewer's More options menu opens above the viewer on the press that opens it, and Escape closes the menu before
  the viewer.
- A Desktop photo is side by side, like a Station photo, exactly when the display host reports that its view was 3D.
  Photos already saved as a single picture stay as they are.

## Impact

Affects `hand-recorder` (the Recordings drawer and its viewer) and the panel's photo capture service.
