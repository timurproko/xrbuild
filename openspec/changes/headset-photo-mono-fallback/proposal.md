## Why

Nobody has run the two-eye headset photo on a real Quest, so a headset photo must not depend on it. Taking a photo worked before it existed and must keep working when the app cannot give two frames.

## What Changes

- When the app cannot give two eyes (it is old, the session is paused or absent, the link was lost, or it was too slow), the headset photo is the single system photo, saved as mono with the case, and never marked Stereo.
- The Debug Tests list gains one test, Headset stereo photos, that compares eye markers, layers, VR and MR over Cable and Wi-Fi in one log.
- The eye capture lives in its own runtime module, so the runtime entry keeps its size ceiling.

## Impact

Affects the headset runtime page, the control panel's screenshot service, the Recordings tile and viewer details, and Debug Tests.
