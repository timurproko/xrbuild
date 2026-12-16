# Proposal

## Why

Move the WebGL renderer to three.js r187 without changing existing app appearance. Give apps and users explicit control over rendering cost and contact shading rather than making more expensive defaults universal.

## What Changes

- **BREAKING (dependency compatibility):** Match workspace, standalone runtime and generated app dependencies to three.js r187 and matching typings. Preserve one three.js instance across apps, runtime, Fiber and drei where used. Migrate any affected WebGL APIs and retune any migrated PCF soft shadows without changing the existing lighting look.
- Add Quality (Low, Medium, High) and Ambient Occlusion (Off, Half, Full) to Render settings. Apply choices through idle saves, temporary live changes, launch parameters and baked deployment metadata. Expose the resolved profile to apps and lighting themes without replacing their authored lighting.
- Add WebGL screen-space AO at the opaque scene boundary, independently projected and sized for each side-by-side eye. Keep glass, UI and hands outside AO and leave existing apps off by default. Keep the existing immersive WebXR render path.
- Compare the upgrade to the old renderer with AO Off in matched mono and side-by-side views. Measure both revisions at 1920×1080 per eye on a representative app and a core sample, and document physical-device acceptance separately.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-runtime`: Resolve and expose a quality profile and AO mode, preserving legacy defaults and protecting each eye's overlays and transmission path.
- `control-panel`: Add the new Render controls and use one settings contract across run, live overrides, packaging and publication.

## Impact

Public root and embedded dependency graphs, generated portable runtime/app copies, template and delivery builds, runtime rendering and React bindings, and control-panel Render UI. Private regression inputs and artifacts are local-only; the source app stays unmodified. No WebGPU, GI, or relighting is in scope.
