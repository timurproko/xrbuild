## Why

On a display whose window shows each eye narrower than its page width, the host averages each page row's neighbouring pixels away. A 3D display reports 3840-pixel eyes, so a page of 7680 x 2160 pixels is drawn and then squeezed to 3840 x 2160. Half of the drawn pixels never reach the screen, yet the GPU pays for all of them. A synthetic stereo scene drew at 3.02 ms per frame at full width and 1.79 ms at the shown width.

## What Changes

- Render gets a per-app Eye width setting with Full (default, today's drawing) and Panel. Panel sizes the canvas drawing buffer to the width the window shows while the canvas keeps its CSS size with nearest sampling, so the host's squeeze returns the drawn pixels.
- The host tells the page how wide each eye is shown. The setting is saved, travels as the launch parameter `app-eye-width`, changes live during a run and is reported in the run's rendering report.
- Each eye's passes, Upscale and ambient occlusion work from the drawing size, and the Debug renderer topic's eye width is the drawn width. `viewSize()`, pointer mapping and HTML overlays keep CSS sizes.
- On a display that does not squeeze, a run shows Eye width as the one value Full.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-runtime`: Apps can draw each eye at the width the display shows, and the runtime reports the shown width.
- `control-panel`: Render offers Eye width after Render scale, saved, live and carried into packaged apps.

## Impact

Nothing changes for an app that leaves Eye width at Full. At Panel, edges lose the smoothing the host's squeeze gave a full-width draw, which MSAA 2x restores. Panel is exact at Render scale 100%; at other scales the nearest enlargement is not a whole-number ratio. A host from before this change does not say the shown width, so its runs show the one value Full. The reviewed prerequisite producer fingerprint changes with the host sources.
