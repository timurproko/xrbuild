## Why

A headset photo was a single system JPG, so a stereo app could not be viewed one eye at a time or compared. The Recordings viewer
already shows Left, Right and Compare for stereo stills; a headset photo should feed it two real eyes.

## What Changes

- A headset photo draws the app's own scene once through each eye of one XR frame and saves a left-then-right PNG.
- The photo is labelled "App scene only": it leaves out the room's passthrough, the system's hands and menus, controller
  rays and models, and post effects. A passthrough session saves the scene over transparency.
- A frame whose two views are not apart, or that has no named left and right view, is refused with a reason; a single view is never saved as stereo.
- The Meta capture service's Both Eyes route is not used: it is not proven to give separate, synchronized eyes.
- When the app cannot give two eyes (old, no session, paused, lost link, too slow, same view), the photo is the single system photo, saved as mono with the case and never marked Stereo.
- The Headset stereo photos Debug Tests test compares eye markers, layers, VR and MR over Cable and Wi-Fi in one log.
- The Recorder Debug Tests check reads a headset photo back and reports how far its eyes differ and how much is transparent.

## Impact

Affects the headset runtime page, the control panel's screenshot service and the Recordings viewer label. Photos already
taken are untouched. Video is later work.
