# app-runtime Specification

## Purpose

Defines the standalone neutral app runtime, its package entries and dependency boundary, and explicit migration of legacy app sources and manifests without automatic rewrites.

## Requirements

### Requirement: Neutral standalone runtime package

Apps SHALL get the SDK, React bindings and UI kit from one standalone package with neutral package names, export names, globals, storage keys and log prefixes. The package SHALL not import from core sources outside itself.

#### Scenario: App imports
- **WHEN** an app created from the template is inspected
- **THEN** it imports only the neutral runtime package and ordinary third-party packages

### Requirement: App projects do not reference the core

An app's project file, Vite config and source SHALL not reference the core checkout path, the core path variable or the build tool's name. The panel SHALL supply what it needs at run time without writing it into app files.

#### Scenario: App folder without core
- **WHEN** an app folder is copied to a machine without the core and its dependencies are installed
- **THEN** its development server starts and the app runs with browser emulation

### Requirement: Explicit migration of older apps

The panel SHALL read apps that use the previous project file and packages, and SHALL migrate an app only on an explicit request, listing every change in the job log.

#### Scenario: Older workspace app
- **WHEN** an older workspace app is opened
- **THEN** it runs unchanged and offers migration without rewriting files on its own

### Requirement: Host info carries the app version

The runtime's host info SHALL carry `appVersion` when one is known: a built package's version, or for a panel Run the manifest version of the app's current Build platform. The value SHALL be 1 to 32 letters, digits, `.`, `-` or `+`, starting with a letter or digit; anything else SHALL be dropped, and no version SHALL be shown when none is known.

#### Scenario: Built package
- **WHEN** a package built as version 0.1.7 starts
- **THEN** `getHostInfo()?.appVersion` is `0.1.7`

#### Scenario: Panel run
- **WHEN** the panel runs an app whose Build platform's manifest version is 0.1.6
- **THEN** `getHostInfo()?.appVersion` is `0.1.6`

#### Scenario: Unknown version
- **WHEN** no version is known, the page runs in a plain browser or the host is older
- **THEN** `appVersion` is absent

### Requirement: A published page reports its release version

Publication with a version SHALL stamp that version into the published page, and `getAppVersion()` SHALL return it on that page in a plain browser. Inside the native host `getAppVersion()` SHALL return the host info's `appVersion`. `getHostInfo()` SHALL stay null outside the host. An invalid or missing version SHALL give no version.

#### Scenario: Published release
- **WHEN** a release published as 0.1.1 is opened from its public address in a plain browser
- **THEN** `getAppVersion()` is `0.1.1` and `getHostInfo()` is null

#### Scenario: Older release activated
- **WHEN** 0.1.0 and then 0.1.1 are published and 0.1.0 is activated again
- **THEN** the live page's `getAppVersion()` is `0.1.0`

#### Scenario: Inside the native host
- **WHEN** a page carrying a stamped version runs in the native host whose host info gives `appVersion` 0.1.7
- **THEN** `getAppVersion()` is `0.1.7` and the page runs hosted exactly as before

#### Scenario: No version
- **WHEN** a page has no stamped version or an invalid one and no host
- **THEN** `getAppVersion()` is undefined

### Requirement: Native recorded-input consumer bridge
The runtime SHALL bind normalized recorded-input transactions to its actual serialized consumer through the current native document bridge. Cancellation and controls SHALL run independently of rendering, with generation checks before effects. The bridge SHALL register only actual implemented kind/schema/mode sinks and SHALL NOT infer replay support from codecs or ordinary host metadata.

#### Scenario: A paused renderer receives control
- **WHEN** frame rendering is paused and an authorized reset or release arrives
- **THEN** the consumer applies and acknowledges it without a render tick
- **AND** a staged event is not falsely consumed

#### Scenario: A context is replaced
- **WHEN** the old context or one of its delayed callbacks replies after replacement
- **THEN** no old event or acknowledgement reaches the replacement consumer or reopens retired data authority

### Requirement: Automatic managed mouse adapter binding

The runtime SHALL bind a managed mouse adapter only after its current app policy, surface mapping and cancellation hooks are ready and the compiled native backend supports the same route. Discovery SHALL not infer support from a codec or copied metadata. Runtime teardown SHALL retire mouse work and preserve the exact cleanup-only path. Older and unmanaged peers SHALL retain ordinary live input without receiving replay authority.

#### Scenario: Compatible current Desktop app
- **WHEN** an authorized managed Desktop document has a ready runtime surface and matching real mouse backend
- **THEN** its current consumer advertises the implemented mouse route with core-owned enabled policy and proven state-record support
- **AND** keyboard, text and managed hand adapters are not advertised by that mouse registration

#### Scenario: Mouse is disabled or sink unavailable
- **WHEN** a supported mouse route is disabled by launch policy or loses its required sink or mapping
- **THEN** adoption refuses the supported track rather than silently omitting it or inventing another target

#### Scenario: Missing native implementation or older runtime
- **WHEN** only the generic codec, native lane or older runtime is present
- **THEN** no real mouse replay capability is inferred and ordinary live input remains compatible

### Requirement: Source-scoped runtime mouse cancellation

Runtime interaction and component-pointer handling SHALL distinguish leased mouse cancellation from ordinary pointer release. It SHALL clear owned press, drag and capture without activation, preserve unrelated input ownership and suppress stale follow-on clicks. A cancellation notification SHALL not be described as rollback of arbitrary application side effects.

#### Scenario: Cancel at a pressed target
- **WHEN** a replay discontinuity cancels a pressed interaction or component target
- **THEN** the runtime emits cancellation rather than normal release activation and a delayed old up or click cannot activate it

#### Scenario: Fresh eligible gesture after cancellation
- **WHEN** cancellation is followed by observed neutral state and a later new eligible down and up
- **THEN** ordinary mouse interaction and supported browser defaults work again without permanent suppression

#### Scenario: Rendering stays paused
- **WHEN** the current app has paused animation callbacks and receives mouse reset or release
- **THEN** cancellation and applied acknowledgement complete without advancing rendering, app simulation or unrelated input state

### Requirement: Automatic managed hands adapter binding

The runtime SHALL bind managed hands only to an authorized current document with matching native support and enabled hand policy. It SHALL reuse its existing hand ingress, processing, interaction and mesh seams, fence live observations during ownership, and support control/cancellation without rendering. Teardown or failed cleanup SHALL end replay muting within the shared wall deadline. Older/unmanaged peers and standalone Hands SHALL retain ordinary behavior.

#### Scenario: Current app with hands enabled
- **WHEN** a managed app has an initialized native hand pipeline and a matching implemented backend
- **THEN** its consumer advertises the hands raw route with core-owned enabled policy and applied ordered acknowledgements
- **AND** replay observations enter the same processing path and visible-capture contact barrier as the existing hand pipeline

#### Scenario: App rendering is paused or lane is lost
- **WHEN** an authorized release or kind-loss cleanup reaches a paused app, or its receipt/caller is lost
- **THEN** cleanup does not wait for a render tick, stale callbacks cannot reassert ownership, and replay muting ends by the shared deadline without activating held gestures

#### Scenario: Ordinary mouse or standalone Hands runs alongside the change
- **WHEN** an app uses mouse replay or the standalone Hands module uses its existing replay protocol
- **THEN** their existing packets, processing, clocks, cancellation and support behavior remain unchanged by managed hands registration

### Requirement: Mouse buttons are app input

The runtime SHALL keep the browser context menu off the app page in every run, press and release interaction targets
with the left mouse button only, and report each mouse button press and release over the app to listeners by button
name, including buttons pressed or released while another is held.

#### Scenario: A right click reaches the app without a context menu

- **WHEN** the user right-clicks over a running app
- **THEN** no context menu opens and `onMouseButton` listeners hear a right `down` and then a right `up`

#### Scenario: Right and middle buttons do not press UI

- **WHEN** the user presses the right or middle button over an interaction target
- **THEN** the target is neither pressed nor released

#### Scenario: A button released off the app is reported

- **GIVEN** the user pressed the right button over the app
- **WHEN** the user releases it outside the app surface
- **THEN** listeners hear a right `up` and no button stays held

#### Scenario: Only a real mouse reports buttons

- **WHEN** a touch or pen pointer presses and releases over the app
- **THEN** no mouse button events are reported

#### Scenario: Chorded buttons are reported

- **GIVEN** the left button is held
- **WHEN** the user presses and releases the right button
- **THEN** listeners hear right `down` and `up` with left still listed as held

#### Scenario: A chorded left press presses UI

- **GIVEN** the right button is held over an interaction target
- **WHEN** the user presses and releases the left button
- **THEN** the target is pressed and then released

### Requirement: Apps render with their chosen quality

The runtime SHALL apply anti-aliasing, render scale, quality and ambient occlusion choices to supported browser, desktop and 3D display runs and report them through `runtime.rendering`. An unset preset SHALL preserve authored lighting. An explicit ambient occlusion or render scale choice SHALL take precedence over a preset default.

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
- **AND** it multisamples only when its renderer was created with Anti-aliasing Auto in 2D

### Requirement: Apps choose how large their 3D scene is drawn

The runtime SHALL expose Upscale (Off, 75%, 67% or 50% of each eye's output, default Off) and Upscaler (Linear) as `runtime.rendering.upscale` and `.upscaler`, and the per-eye scene size, which is the per-eye output times Render scale times Upscale. It SHALL report to a managed panel whether the runtime, the app or nothing applies Upscale, and log each change of scene size.

#### Scenario: A WebGPU app does not apply Upscale itself

- **GIVEN** an app on WebGPURenderer that does not declare `upscale: 'app'`
- **WHEN** it runs with Upscale 50%
- **THEN** the report says Upscale is unused and the scene size equals the eye size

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

### Requirement: The scene mouse cursor draws last

The runtime SHALL draw a visible scene mouse cursor after UI overlays and tracked hands in each eye, at the depth of the hovered surface.

#### Scenario: A raised panel overlaps a hand

- **WHEN** the mouse hovers a panel in front of the screen plane with a tracked hand crossing the pointer
- **THEN** both eyes see the whole cursor over the hand and panel with its hotspot on the panel face

#### Scenario: The pointer leaves the panel

- **WHEN** the mouse moves off the panel into empty space without holding a target
- **THEN** the cursor returns to the screen plane

### Requirement: Apps load their own files from assets/

An app SHALL keep its models, textures, HDRIs, sounds and fonts in its root `assets/` folder and load them with
`assetUrl(path)`, which resolves the same relative URL in the dev server, the browser build and the desktop and headset
packages. The runtime's Vite plugin serves the folder in development and ships it in the build.

#### Scenario: A model in dev and in a package

- **WHEN** an app loads `assetUrl('models/robot.glb')` from its dev server and later from its built package
- **THEN** both load `assets/models/robot.glb` next to the page

#### Scenario: An older Vite config

- **WHEN** an app without `appAssets()` in its Vite config is built in the panel
- **THEN** the panel copies the missing `assets/` files into the build and logs a line asking for the plugin

#### Scenario: Outside the folder

- **WHEN** an app asks for `assetUrl('../secret.txt')` or the dev server is asked for a path outside `assets/`
- **THEN** the call is refused and the server does not answer it from the folder

### Requirement: Ambient occlusion shades each opaque eye independently

In the runtime-managed WebGL scene path, ambient occlusion SHALL operate only on opaque scene lighting, using the current eye's depth and projection. Glass, UI, tracked hands and the scene cursor SHALL neither generate nor receive screen-space ambient occlusion. Off SHALL omit the AO pass. Half and Full SHALL use half and full per-eye render dimensions respectively.

#### Scenario: Tracked side-by-side view

- **GIVEN** ambient occlusion is Half or Full and the left and right eyes have different off-axis projections
- **WHEN** the runtime draws both eyes
- **THEN** each eye gets contact shading from its own depth and projection, with no samples crossing the seam or reused from the other eye

#### Scenario: Protected content crosses a shaded surface

- **WHEN** glass, UI, a tracked hand or the scene cursor overlaps shaded opaque geometry in a supported view
- **THEN** opaque contact shading remains in the scene but does not darken the protected draw or change its visibility, depth ordering or blend behavior

#### Scenario: Projection or mode changes during a run

- **WHEN** the user switches between perspective and orthographic or between mono and side by side, changes render scale or turns ambient occlusion Off
- **THEN** the following supported view uses only its current projection and target size or draws without ambient occlusion when Off

#### Scenario: Immersive WebXR keeps its compositor

- **WHEN** a configured app enters an immersive session
- **THEN** it keeps the existing headset-owned render path without the desktop ambient occlusion pass, and the saved choice is still available when it returns to a supported view

#### Scenario: An app owns its post-processing

- **WHEN** the runtime is not responsible for the app's post-processing
- **THEN** it exposes the selected profile without inserting a second ambient occlusion pass into that app's pipeline

### Requirement: Apps can cancel owned input at fullscreen close takeover

The public runtime SHALL let an app register a synchronous input cancellation callback and unregister it. Each active callback SHALL run once per fullscreen close confirmation takeover in its document, without replacing automatic key release or input guarding. A failing callback SHALL NOT interrupt takeover or other callbacks.

#### Scenario: A held key belongs to a canvas inside a closed shadow root
- **GIVEN** a focused canvas inside a closed shadow root tracks a held key and its app has registered input cancellation
- **WHEN** the person opens fullscreen close confirmation
- **THEN** the app callback can clear the held key even though capture can see only the shadow host
- **AND** modal-owned repeats and the physical release do not reach the canvas

#### Scenario: Registration is removed
- **WHEN** an app unregisters its callback and the person later opens fullscreen close confirmation
- **THEN** the removed callback is not invoked

### Requirement: Managed three.js pin

The core SHALL pin `three` at 0.188.0 in the runtime, its consumers and the template app, and SHALL keep `@types/three` at 0.187.0 until 0.188.0 types are published. Rebuild SHALL advance an app's legacy exact `three` pins (0.170.0 and 0.187.0) to the runtime's `three` pin, and SHALL NOT advance `@types/three` to a version that is not published.

#### Scenario: Rebuild after the r188 runtime
- **WHEN** an app whose `three` pin is 0.187.0 is rebuilt with a managed runtime that pins `three` at 0.188.0
- **THEN** its `three` pin becomes 0.188.0 and its `@types/three` pin stays 0.187.0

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
