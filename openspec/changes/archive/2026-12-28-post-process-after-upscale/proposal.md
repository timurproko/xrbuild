# Proposal

## Why

With Upscale on, an app's own grade pass adds film grain into the runtime's linear scene target at the reduced size. Dark areas get it 6 to 13 times stronger after the sRGB conversion, and the linear enlarge turns each grain dot into a 2x2 blob. The same strengthening happens at full size when anti-aliasing or ambient occlusion passes draw into a runtime target. Post-processing must run after Upscale at output resolution by the runtime's pass order, not by a fix for one effect.

## What Changes

- Add `runtime.postProcess`: apps register post-processing effects (grade, film grain, vignette, flares, glow), and `setGrain(strength)` is the first user.
- The runtime runs the registered chain once per eye, at full output resolution, after colour conversion, folded into its last draw into the eye viewport: the Upscale enlarge draw, or the anti-aliasing and ambient occlusion output when Upscale is Off.
- A direct draw adds nothing, and `postProcess.appliedIn(eye)` tells the app which eyes the runtime covers.

## Capabilities

### Modified Capabilities

- `app-runtime`: post-processing placed after Upscale by the render pipeline.

## Impact

`packages/runtime` render passes, the runtime's public API and its tests. Costs one extra full-screen texture read in a draw the runtime already makes, about zero GPU time.
