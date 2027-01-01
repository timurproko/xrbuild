## Context

The headset frame sets the panel's four crop planes as the renderer's clipping planes for the scene pass, which draws the hands, and again for the pass that draws hands and cursor after the controller overlay. Three.js applies the renderer's planes to every material; only the controller overlay pass ran without them.

## Decisions

- Each runtime material that must stay whole (hand joints, bones and pinch indicator, hand mesh, rays and their dot, controller models, scene cursor) leaves the clipping chunks out of its shader and keys its program apart. The crop planes stay set for the pass, so app content is cut as before.
- No pass is added or moved: hands still draw last over the scene, or depth-tested with `handsOverScene: false`, and transparent content keeps its order. The eye photo draws the same scene with the same planes, so it matches the headset.

## Risks

An app material under the runtime's hand group is not marked and stays cropped, as before.
