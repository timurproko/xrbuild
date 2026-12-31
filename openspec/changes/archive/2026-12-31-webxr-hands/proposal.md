## Why

The Recorder's Hands mode only worked for runs that publish native raw hands. Runs in the Browser and on a Headset read
hands through WebXR, so Hands stayed unavailable there. A Browser or Headset run with Hands on should record Hands too.

## What Changes

- A running page reports the joints WebXR gives it (21 per hand, a validity flag each, the page's own clock, a reference
  frame epoch and any gap) to the panel; the panel offers them to the Recorder as a read-only source.
- Hands arms only when the run is live, Hands is enabled, the WebXR session is active and a verified joint stream is
  current, whether or not the run also takes Mouse. Otherwise the Recorder says why and starts nothing.
- A take from such a run is a distinct `webxr-hands` track: it is stamped Browser or Headset by the run, keeps joint
  validity and gaps, and carries no confidence or gesture.
- Its skeleton plays in the Recordings viewer. Replay into a running app stays unavailable for these takes, with the
  reason shown; native Hands takes replay as before.
- Debug Tests gains a WebXR Hands recording check for Browser and Headset runs.

## Impact

Affects `hand-recorder`, the control panel's capture discovery, the run page runtime and Debug Tests. Native raw Hands,
Mouse capture and existing takes are unchanged.
