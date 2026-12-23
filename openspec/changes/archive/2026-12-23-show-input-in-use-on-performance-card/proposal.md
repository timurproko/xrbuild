## Why

The Debug overlay's frame card was titled FPS although it shows more than the frame rate, and nothing in the overlay said which engine ran the hand models. A tracker set to TensorRT can fall back to CUDA, which slows tracking, and that fallback showed only in the panel's Hands section, not in the app being watched.

## What Changes

- The FPS card is renamed Performance, on the Debug page, in the overlay and in the frame topic the runtime declares.
- A plugin setting's `inUse` declaration whose pattern is fixed text around one group of fixed choices, such as the hand model engine's, is turned by the panel into the exact status lines it matches and the text each shows. Runs and packages carry those lines for the selected inputs in the host config's `inUse`.
- The host compares each input status line with those lines and publishes the last match as a session topic field (`inUse1`, `inUse2`, ...) under the setting's label. It never compiles a pattern from a manifest.
- The Performance card shows each of those fields as a row after Hand latency, so Hand model engine reads CUDA, TensorRT or TensorRT (partly). The Session card lists the same fields.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: the frame card is titled Performance and shows what the selected inputs report they use; the session topic carries those values.

## Impact

Debug card library, runtime frame topic declaration, panel run and package configuration, and the native host's session topic. The prerequisite producer's reviewed digest moves with the host sources.
