## Why

The debug overlay drew its toolbar and widgets at the same pixel size on every output. The host draws pages at device scale 1, so on a 4K display the overlay was half as tall as on a 1080p one and its text was too small to read.

## What Changes

- The overlay's toolbar and widgets grow with the output's height: Medium draws at 1x on a 1080-pixel-high output and at 2x on a 2160-pixel (4K) one, in 2D and in each 3D eye, so it covers the same share of the screen with the same cards per row.
- Size stays a choice on top: Small and Large multiply that size.
- Outputs lower than 1080 pixels keep the 1080 size.
- On a 3D display whose mouse spans the panel, the toolbar still takes clicks where both eyes show it, and the cursor is still drawn above the widgets, at every size.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: The overlay grows with the output's height.

## Impact

The runtime's debug overlay layout changes. The Debug page, its overlay settings, saved presets and packages do not change; the same Size choice now draws larger on outputs taller than 1080 pixels.
