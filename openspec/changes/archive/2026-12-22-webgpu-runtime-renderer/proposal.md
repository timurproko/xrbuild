# Proposal

## Why

Apps can only draw with three.js `WebGLRenderer`. The WebGPU port starts with the runtime: an app opts in to
`WebGPURenderer` (`three/webgpu`) in code while every other app stays on `WebGLRenderer`, and the runtime's own overlays,
stereo eyes and Debug topic work on both. Later pieces port the Kit UI, the post-processing passes and the apps.

## What Changes

- `mountApp` and `createApp` accept `renderer: 'webgpu'`. The renderer is created on demand, `await renderer.init()` finishes
  before the first frame, and `Runtime`/`AppRuntime` accept either renderer. The React facade `componentRenderer` accepts both.
- WebGPU where the browser has it, else three's own WebGL 2 backend. Runtime -> Render gets a Backend field (Auto or WebGL 2),
  launch parameter `app-backend=auto|webgl`, applied at the next launch and carried by Run presets. A headset browser (no PC
  host, an immersive session on offer) always asks for the WebGL 2 backend. Development parameter `app-renderer=webgpu` forces WebGPU.
- One console line per WebGPU run, `[render] renderer webgpu, backend webgpu|webgl2, adapter <name>`, reaches host.log.
- Stereo eyes use viewport and scissor on both renderers; on WebGPU only the first eye clears the canvas.
- Draw layers replace the depth clear inside `onBeforeRender` for hands and the cursor on WebGPU, and apps can register their
  own with `addDrawLayer`. Hand mesh plugins keep reading the final filtered skeleton.
- The Debug renderer topic shows the backend and no shader program count on WebGPU; the icon stage accepts either renderer.
- Until the Kit UI and pass pieces land, a WebGPU app has no Kit frost (the close dialog skips its frost capture), and the panel reports Anti-aliasing, Ambient
  Occlusion and Upscale as not used.

## Capabilities

### Modified Capabilities

- `app-runtime`: opt-in WebGPURenderer, backend choice, render line, draw layers.
- `control-panel`: the Backend field and the not-used reports for a WebGPU run.
