## Why

On a Windows PC with a 3D display, a hand timeline capture showed each frame's hand sample lighting the panel 44 to 60 ms
later, while the page predicted hands only 8 ms ahead, so hands were drawn 36 to 52 ms behind where they were. Eye poses
were 49 to 66 ms old at the vblank and not predicted at all: the display runtime's cached head pose is smoothed, not
predicted to a display time.

## What Changes

- The host measures the delay from each page frame's copy to the vblank that first showed it, from DXGI frame
  statistics and without GPU queries, and sends its median and the newest copy times after every presented frame.
- The page measures its own share, from a frame's hand sample to the host's copy of that frame, and sets its display
  lead to the host's delay plus that share plus 8 ms of scan-out, at most 150 ms. The app's `displayLatencyMs` becomes
  the fallback where no host measures.
- The hands' late-pose window (where the look-ahead starts to fade, where it stops, and the 150 ms ceiling), the fade of a
  hand missing from the newest pose, and the glide from the last draw all move later by the lead beyond 8 ms, so the
  output at the old 8 ms lead is unchanged.
- A 3D display's eye poses are predicted to the same display time from their filtered velocity, only while the head
  moves, at most 100 ms ahead.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-display-timeline`: the hands are predicted to a measured display time, and the late-pose window follows it.
- `app-runtime`: a 3D display's eye poses are predicted to the frame's display time.

## Impact

Apps that set `displayLatencyMs` keep it only where the host measures nothing (a browser or an older host). The host
channel gains message type 26; pages built before it ignore the message. WebXR sessions keep the headset's own
prediction. The correction-stage Smoothing layer keeps its own prediction setting.
