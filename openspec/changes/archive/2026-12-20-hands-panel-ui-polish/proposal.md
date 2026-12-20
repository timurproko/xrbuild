## Why

Related Hands and control-panel refinements are easier to inspect together. Fix visibility, alignment and loading feedback without requiring separate changes for each control.

## What Changes

- Keep the Hands Display card visible in fullscreen and put the sidebar toggle before fullscreen.
- Move Joint axes to Constraints, show individual layer outputs in Display, and align layer swatches, grips and switch labels.
- Align sidebar headings and the status bar; keep the Runtime title steady on a fold and label the Application tab App.
- Choose the first publisher when unset and distinguish display loading from unavailability.
- Remove the active Record divider and the Debug drawer's Hand timeline controls, retaining opt-in capture and download APIs.

## Capabilities

### Modified Capabilities

- `hands-module`: Fullscreen controls, layer presentation and layer preview selection.
- `control-panel`: Shared layout, settings and workflow feedback, and the Debug drawer.

## Impact

Control panel UI and its audited setup stylesheet bytes, the Hands preview sampler, documentation, and browser/runtime checks. The Hands layer chain still delivers only its final skeleton to app and mesh consumers.
