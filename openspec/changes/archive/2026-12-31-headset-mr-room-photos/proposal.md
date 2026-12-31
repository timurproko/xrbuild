## Why

A headset photo taken while the app showed MR held only the app's own scene on an empty background, because two app-drawn
eyes cannot contain the passthrough room. A photo should show what the wearer sees, and in MR that includes the room.

## What Changes

- While the wearer sees the room behind the app, the page says so instead of drawing two eyes, and the photo is the Quest's own
  single picture, which holds the room. It is saved as one MR picture, with no Stereo mark, eye switch or fallback wording.
- What the wearer sees at that moment decides: an app switched to VR inside a passthrough session, or one whose own background
  covers the room, is VR and keeps the two app-drawn eyes, as does an app on a browser without passthrough.
- A page older than this answer that still draws an MR session as two eyes gets the Quest's own picture as well.
- When the Quest's own picture fails in MR, the person reads its error in the existing notice and nothing is saved.
- The Headset stereo photos Debug Tests test expects one picture with the room in MR and two distinct eyes in VR.

## Impact

Affects the headset runtime page, the control panel's headset photo route and the Headset stereo photos test. Photos already
taken are untouched, and the Recordings viewer is unchanged: an MR photo shows like any single photo.
