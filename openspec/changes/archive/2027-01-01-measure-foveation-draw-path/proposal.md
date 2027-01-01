## Why

Headset Render variants showed Foveation 0 and 1 stored on the layer, but that does not show the Quest draws with it:
Foveation applies only to drawing into the final frame buffer, and three.js copies its own multisampled picture into the
projection layer when the layer keeps depth. No run has read the draw path or what the Quest's GPU drew.

## What Changes

- The runtime's XR readback adds the projection layer's `ignoreDepthValues`, whether WEBGL_multisampled_render_to_texture
  exists, and the draw path: straight in, straight in multisampled, or into three.js's own buffer then copied.
- A test-only page marker makes the projection layer without a depth format, so three.js keeps its own depth and draws into
  the layer multisampled; it survives the live layer remake.
- The Render test runs three Foveation lanes (Anti-aliasing Auto, Off, On with the marker), each from Foveation 0 to 1 while
  running. During each hold it traces the eye surface with Meta's GPU profiler over the cable, logs its size, MSAA, bins, ms
  and stages, counts bins with a Fov factor above 1, and ends each lane with whether Foveation reached the drawing.

## Impact

Affects `app-runtime` (readback fields, marker) and `pc-checks` (check 14 lanes and report.json). The test gains about
3 minutes. No shipped behaviour changes without the marker.
