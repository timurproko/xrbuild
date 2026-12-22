# app-runtime spec delta

## MODIFIED Requirements

### Requirement: Apps render with their chosen quality

The runtime SHALL apply anti-aliasing, render scale, quality and ambient occlusion choices to supported browser, desktop and 3D display runs and report them through `runtime.rendering`. An unset preset SHALL preserve authored lighting. An explicit ambient occlusion or render scale choice SHALL take precedence over a preset default. An app on WebGPU draws without the WebGL post-processing passes, so it SHALL not apply anti-aliasing filters, ambient occlusion or Upscale yet and the runtime SHALL report them as not used; it multisamples only when its renderer was created with Anti-aliasing Auto in 2D.

#### Scenario: MSAA is applied per eye

- **GIVEN** an app whose Anti-aliasing is MSAA 4x
- **WHEN** it runs side by side on a 3D display
- **THEN** each eye is drawn through a four-sample render target into its own half of the canvas

#### Scenario: An app without settings renders as before

- **WHEN** an app with no rendering settings runs
- **THEN** the renderer uses the browser's multisampling in 2D, none side by side, at render scale 1, with ambient occlusion Off and no shadow or bloom override

#### Scenario: Apps read the settings

- **WHEN** an app reads `runtime.rendering`
- **THEN** it gets the anti-aliasing mode, its samples and filter, and the render scale of this run
- **AND** it gets the selected quality preset and its shadow map size and filter softness recommendations, bloom allowance, and resolved ambient occlusion mode

#### Scenario: Explicit settings take precedence over preset defaults

- **GIVEN** the app has an explicit render scale of 100% and ambient occlusion Off
- **WHEN** it runs with a quality preset whose defaults differ from those choices
- **THEN** it still uses 100% and Off and exposes the other selected profile recommendations without rewriting app-authored lights or effects

#### Scenario: A WebGPU app uses none of the passes

- **WHEN** an app on WebGPURenderer runs with MSAA, ambient occlusion or Upscale chosen
- **THEN** the eye is drawn directly and the baseline report says they are not used

### Requirement: Apps choose how large their 3D scene is drawn

The runtime SHALL expose Upscale (Off, 75%, 67% or 50% of each eye's output, default Off) and Upscaler (Linear) as `runtime.rendering.upscale` and `.upscaler`, and the per-eye scene size, which is the per-eye output times Render scale times Upscale. It SHALL report to a managed panel whether the runtime, the app or nothing applies Upscale, and log each change of scene size. An app on WebGPU that does not apply Upscale itself SHALL report Upscale as unused and its scene size SHALL equal the eye size.

#### Scenario: Apps read the scene size

- **GIVEN** an app on a 3840x2160 eye with Render scale 100% and Upscale 50%
- **WHEN** it reads `runtime.sceneSize`
- **THEN** it gets 1920x1080

#### Scenario: Upscale resolves like the other rendering fields

- **WHEN** Upscale is set by the launch parameters `app-upscale` and `app-upscaler`, the baked page settings or `RuntimeOptions.rendering`
- **THEN** the first valid source in that order wins, and `runtime.sceneSize` and the `upscaledSceneSize` helper give the scene size

#### Scenario: An app applies Upscale itself

- **GIVEN** an app that declares `rendering: { upscale: 'app' }`
- **WHEN** it runs under a managed panel
- **THEN** its baseline report says the app applies Upscale and which Upscaler types it runs

#### Scenario: Nobody applies Upscale

- **GIVEN** a run with Upscale 50% whose app declares `rendering: { passes: false }` and not `upscale: 'app'`
- **WHEN** the run reports its baseline
- **THEN** the report says Upscale is unused and the scene size equals the eye size

#### Scenario: The runtime applies Upscale for standard apps

- **GIVEN** an app that declares neither `rendering: { upscale: 'app' }` nor `passes: false`, in a desktop or 3D display run
- **WHEN** Upscale is 75%, 67% or 50%
- **THEN** each eye draws its scene through the selected anti-aliasing and ambient occlusion into a colour and depth target of the Upscale size, enlarges it into the eye viewport with linear filtering and writes the reduced depth, then draws only the overlays at full output with the scene's lights and environment
- **AND** the overlays are the registered Kit UI roots and UI layers, hands, scene cursor, controller rays, return control and debug close, so their edges and Kit glass frost use the finished eye
- **AND** ambient occlusion runs at the reduced size
- **AND** the run reports `runtime` and Linear

#### Scenario: Upscale Off and other views draw directly

- **WHEN** Upscale is Off, the view is the icon view or a WebXR session, or the GPU uses reversed or logarithmic depth
- **THEN** each eye is drawn exactly as without Upscale

#### Scenario: The Debug renderer topic shows the scene size

- **WHEN** a client watches the Debug Renderer topic
- **THEN** it receives the scene width and height beside the eye size

#### Scenario: A change of scene size is logged

- **WHEN** Upscale changes to 50% Linear in an app that applies it
- **THEN** the console shows `[render] upscale 50% linear: scene 1920x1080 of 3840x2160 per eye (app)` once

### Requirement: Hands are drawn over the scene

The runtime SHALL draw tracked hands over the app's scene in every eye and render pass, so no app geometry cuts them,
unless the app opts into scene occlusion. On WebGPU, where depth cannot be cleared in the middle of a draw, the hands and the cursor SHALL draw as layers after the scene, and an app's own draw layers SHALL draw under them unless their order is higher.

#### Scenario: A transparent app object drawn last

- **GIVEN** an app whose last drawn object is transparent with depth writes off
- **WHEN** a hand moves behind app geometry
- **THEN** the whole hand is drawn over that geometry

#### Scenario: Tracked hands cross an overlay

- **WHEN** a tracked hand crosses an app or runtime overlay in stereo
- **THEN** each eye finishes its scene and overlays before the hand's depth clear, mesh, joints, bones and indicators, preserving the hand's appearance without baking it into the glass

#### Scenario: The app opts into occlusion

- **WHEN** the app sets `handsOverScene: false`
- **THEN** app geometry in front of a hand hides that part of it

#### Scenario: Hands over a draw layer

- **GIVEN** an app that registers a draw layer of lower order than the hands
- **WHEN** it runs on WebGLRenderer or WebGPURenderer
- **THEN** the hands and the cursor are drawn over the layer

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

A WebGPU app SHALL run on WebGPU where the browser has it and on three.js's WebGL 2 backend otherwise. The launch parameter `app-backend=auto|webgl` SHALL select Auto or the WebGL 2 backend at launch, and a headset browser (no PC host, an immersive session on offer) SHALL always ask for the WebGL 2 backend. Each WebGPU run SHALL print one console line `[render] renderer webgpu, backend webgpu|webgl2, adapter <name>`.

#### Scenario: WebGL 2 backend chosen
- **WHEN** the page opens with `app-backend=webgl`
- **THEN** the line reports `backend webgl2` and the app draws the same picture

### Requirement: Draw layers and stereo eyes on both renderers

Each eye SHALL be drawn through `setViewport` and `setScissor`; on the WebGPU backend only the first eye clears the canvas. On WebGPU, hands and the cursor SHALL draw as layers after the scene with depth cleared before each, and apps MAY register their own with `addDrawLayer(root, order)` on either renderer. Hand mesh plugins SHALL keep reading the final filtered skeleton.

#### Scenario: Both eyes survive
- **WHEN** a WebGPU app draws side by side
- **THEN** the right eye does not clear the left eye's colour

#### Scenario: Layer over scenery
- **WHEN** an app registers an object that intersects scenery as a draw layer
- **THEN** it is drawn whole over the scenery

### Requirement: Debug renderer topic names the backend

The `core.renderer` topic SHALL carry the backend, report a WebGPURenderer's draw calls and triangles as the totals of the frame and SHALL report no shader program count when the renderer has none.

#### Scenario: WebGPU run
- **WHEN** the topic is watched during a WebGPU run
- **THEN** it shows Backend WebGPU and no program count
