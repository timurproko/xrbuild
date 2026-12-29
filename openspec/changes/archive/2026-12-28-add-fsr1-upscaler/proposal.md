# Proposal

## Why

With Upscale on, Linear enlarging blurs edges and magnifies the scene's noise. AMD FidelityFX Super Resolution 1 (FSR1) enlarges along edges and then sharpens, in WebGL 2 with no WebGPU, so every app that gets Upscale from the runtime can use it.

## What Changes

- Add the Upscaler type `fsr1`, shown as FSR1 beside Linear: EASU edge-adaptive upscaling then RCAS sharpening at FSR1's default sharpness, in the runtime's Upscale enlarge draw, per eye, at every Upscale level and for Eye width Full and Panel, carrying the reduced depth as Linear does.
- The output grain registered with `runtime.postProcess` is added after RCAS, so it is not sharpened.
- The type travels like Linear: `UPSCALER_TYPES`, the Panel's Type select, `app-upscaler`, `app.json` `rendering.upscaler`, `renderingDefaults`, Run presets and the baseline report of types an app runs. A run whose Upscale the runtime applies reports both types; an app that applies Upscale itself reports the types it runs.
- FSR1 is the default Type when Upscale is on. A saved Linear choice stays Linear.

## Capabilities

### Modified Capabilities

- `app-runtime`: the FSR1 Upscaler type, its place in the enlarge draw and the default Type.
- `control-panel`: FSR1 in the Type select, saved choices and the default.

## Impact

`packages/runtime` render passes and rendering settings, the Panel's Render model and tests. FSR1 adds two draws per eye at output size (EASU into a half-float target, RCAS in the last draw). The EASU and RCAS shaders carry AMD's MIT notice.
