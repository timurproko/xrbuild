## Why

The person reviewed the Recordings drawer and its full-screen viewer and found faults: the viewer's More options menu
did not open, and a Desktop photo of an app run in 3D showed both eyes side by side instead of one eye with the eye
switch and Compare. Further review items join this change as they are reported.

## What Changes

- The viewer's More options menu opens above the viewer on the press that opens it, and Escape closes the menu before
  the viewer.
- A Desktop photo is side by side, like a Station photo, exactly when the display host reports that its view was 3D.
  Photos already saved as a single picture stay as they are.
- The viewer shows Previous and Next arrows beside its count; they and the Left and Right keys step across photos and
  Hands takes and turn off at the first and last recording.
- A photo's viewer has the panel's copy button before More options; it copies the eye on screen as an image at full
  resolution and says Copied or Copy failed.
- The viewer's header is one line with the name and platform; a real fact, such as why a headset photo has one eye, is
  the only line under it.
- The Recordings drawer's scrollbar sits at the drawer's right edge, like the page's main scrollbar, never over a tile.
- Each recording in the drawer is one card: the picture edge to edge, a details row with the name and platform, stereo
  and kind marks together in the top right corner, and a prominent outline on the recording opened last. The Design
  library gains the card as Media card.
- The full-screen viewer follows the final design approved for it, with the same components for every format.

## Impact

Affects `hand-recorder` (the Recordings drawer and its viewer), the `control-panel` Screenshots panel's tile, the design
system's new media card, and the panel's photo capture service.
