## Why

In a headset, the renderer's panel crop also cut the runtime's own hands, hand mesh and cursor at the virtual panel's edges, so fingers above the panel's top edge disappeared in a straight line. The crop exists for the app's content only.

## What Changes

- Draw the runtime's hand skeleton, hand mesh, pinch indicator, rays, pointer dot, controller models and scene cursor whole past the panel's edges, in VR, MR and the opaque VR run, in the headset and in its eye photo.
- Keep cropping the app's own content to the panel, in the same pass and draw order, with no extra pass.

## Capabilities

### Modified Capabilities

- `app-runtime`: The panel crop applies to the app's content, not to the runtime's hands, rays, controller models and cursor.

## Impact

Headset drawing in `@app/runtime` (hand, ray, controller model and cursor materials) and a Chrome pixel test with tracked hands and rays across each panel edge.
