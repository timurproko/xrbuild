## Why

The headset Render preview should show how pixel density and Foveation change without suggesting that Render scale changes the view. Its appearance should match the approved plain-room prototype.

## What Changes

- Draw the plain room in the Pointer preview's flat style, with a pixel inset and scale-dependent Foveation tiles.
- Keep the preview live, responsive and usable when Foveation is unsupported.
- Clarify when Foveation saves GPU time and where its subtle effect is visible.

## Capabilities

### Modified Capabilities
- `control-panel`: Update the headset Render preview and its Foveation hint.

## Impact

The headset Render tab, preview drawing, browser coverage and control-panel specification change. Saved settings and runtime behavior do not change.
