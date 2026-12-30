## Why

In a headset the pointer dot was drawn away from the tip of its ray while Live Pointer and Input passed: its aim questions do not ask about the tip, and its distance from the aim comes from where the dot is placed, which stayed on the ray. The test needs a question and a reading that catch a dot drawn in the wrong place.

## What Changes

Live Pointer asks, once for a hand ray and once for a controller ray, to point at a button, lean back about 30 cm and say whether the dot is on the tip of the ray. The page's controller diagnostic adds how far the dot was drawn from its ray's tip, measured from the matrices the renderer drew both with, and reads a hand's ray when no controller has one. The log gives that distance beside the distance from the aim and marks a dot more than 5 mm from the tip as wrong.

## Capabilities

### Modified Capabilities
- `pc-checks`: Live Pointer checks the dot on the tip of each ray.

## Impact

The runtime's controller rays and diagnostic, the panel's acceptance of the diagnostic, the shareable report's reading, the live test's questions and log, and the PC checks guide. No new route, setting or console script.
