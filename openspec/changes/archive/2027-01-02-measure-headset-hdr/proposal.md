## Why

A decision on shipping HDR environments needs comparable package and headset measurements without exposing unfinished HDR controls. The requested measurement-only scope is approved by the request.

## What Changes

- Prepare private Color and HDR test packages and ship only the selected panorama in the latter.
- Draw saved Color until a test-selected HDR panorama is ready, and compare the two variants under the shared Debug Test deadline.
- Keep ordinary Environment controls Color-only and preserve the existing saved settings.

## Capabilities

### Modified Capabilities

- `app-runtime`: render a privately selected HDR panorama after its saved Color fallback.
- `debug-module`: prepare and compare the two Environment variants.

## Impact

Runtime rendering, headset package staging, Debug Tests preparation and measurement, and vendored panorama assets.
