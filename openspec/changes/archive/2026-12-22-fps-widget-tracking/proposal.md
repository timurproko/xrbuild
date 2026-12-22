## Why

The debug Frame widget shows page fps and frame time but not how fast hands are tracked, and the Apps and Hands header badges name tracking in Hz while the Adaptive FPS steppers say fps. Tracking is a rate of frames, so one unit, fps, is clearer everywhere.

## What Changes

- The Frame widget is renamed FPS. Its headline is Render, fps and Tracking, fps (the host session's hand rate, the same reading as the header badge). The fact row is Average, 1% low, Frame time, Render time and Hand latency; the 0.1% low leaves the card.
- The card library names the card FPS itself, and the card also watches the session topic, so apps built with an older runtime show it without a rebuild.
- The header badges on Apps and Hands get a screen icon before the render value and a hand icon before the tracking value, both in fps. The Hands tooltip and the Session card name the tracking rate in fps.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: the frame topic's card and its readouts.
- `control-panel`: the header rate badges.
