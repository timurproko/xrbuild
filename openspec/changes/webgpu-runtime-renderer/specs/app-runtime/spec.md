# app-runtime spec delta

## ADDED Requirements

### Requirement: Apps opt in to WebGPURenderer

`mountApp` and `createApp` SHALL accept `renderer: 'webgpu'` and then draw with three.js `WebGPURenderer`; without it, and for every other app, the renderer SHALL stay `WebGLRenderer`. The runtime SHALL await `renderer.init()` before the first frame, `Runtime` and `AppRuntime` SHALL accept either renderer, and the launch parameter `app-renderer=webgpu` SHALL force WebGPU for an app that is only partly ported.

#### Scenario: Opt-in app
- **WHEN** an app starts with `renderer: 'webgpu'`
- **THEN** no frame is drawn until `init()` has finished and `app.ready` then resolves

#### Scenario: Other apps
- **WHEN** an app does not set `renderer`
- **THEN** it keeps `WebGLRenderer` and `three/webgpu` is not loaded

### Requirement: Backend choice and render line

A WebGPU app SHALL run on WebGPU where the browser has it and on three.js's WebGL 2 backend otherwise. The launch parameter `app-backend=auto|webgl` SHALL select Auto or the WebGL 2 backend at launch, and an app that can enter a headset session SHALL always ask for the WebGL 2 backend. Each WebGPU run SHALL print one console line `[render] renderer webgpu, backend webgpu|webgl2, adapter <name>`.

#### Scenario: WebGL 2 backend chosen
- **WHEN** the page opens with `app-backend=webgl`
- **THEN** the line reports `backend webgl2` and the app draws the same picture

### Requirement: Draw layers and stereo eyes on both renderers

Each eye SHALL be drawn through `setViewport` and `setScissor`; on WebGPU only the first eye clears the canvas. On WebGPU, hands and the cursor SHALL draw as layers after the scene with depth cleared before each, and apps MAY register their own with `addDrawLayer(root, order)` on either renderer. Hand mesh plugins SHALL keep reading the final filtered skeleton.

#### Scenario: Both eyes survive
- **WHEN** a WebGPU app draws side by side
- **THEN** the right eye does not clear the left eye's colour

#### Scenario: Layer over scenery
- **WHEN** an app registers an object that intersects scenery as a draw layer
- **THEN** it is drawn whole over the scenery

### Requirement: Debug renderer topic names the backend

The `core.renderer` topic SHALL carry the backend and SHALL report no shader program count when the renderer has none.

#### Scenario: WebGPU run
- **WHEN** the topic is watched during a WebGPU run
- **THEN** it shows Backend WebGPU and no program count
