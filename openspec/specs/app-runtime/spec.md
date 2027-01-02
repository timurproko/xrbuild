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

### Requirement: Apps choose how large their 3D scene is drawn

The runtime SHALL expose Upscale (Off, 75%, 67%, 50%, 40%, 33% or 25% of each eye's output, default Off) and Upscaler (Linear or FSR1, default FSR1) as `runtime.rendering.upscale` and `.upscaler`, and the per-eye scene size, which is the per-eye output times Render scale times Upscale. It SHALL report to a managed panel whether the runtime, the app or nothing applies Upscale, and log each change of scene size.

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
- **WHEN** Upscale is 75%, 67%, 50%, 40%, 33% or 25%
- **THEN** each eye draws its scene through the selected anti-aliasing and ambient occlusion into a colour and depth target of the Upscale size, enlarges it into the eye viewport with the Upscaler type, Linear filtering or FSR1, and writes the reduced depth, then draws only the overlays at full output with the scene's lights and environment
- **AND** the overlays are the registered Kit UI roots and UI layers, hands, scene cursor, controller rays, return control and debug close, so their edges and Kit glass frost use the finished eye
- **AND** ambient occlusion runs at the reduced size
- **AND** the run reports `runtime` and the types Linear and FSR1

#### Scenario: Upscale Off and other views draw directly

- **WHEN** Upscale is Off, the view is the icon view or a WebXR session, or the GPU uses reversed or logarithmic depth
- **THEN** each eye is drawn exactly as without Upscale

#### Scenario: The Debug renderer topic shows the scene size

- **WHEN** a client watches the Debug Renderer topic
- **THEN** it receives the scene width and height beside the eye size

#### Scenario: A change of scene size is logged

- **WHEN** Upscale changes to 50% Linear in an app that applies it
- **THEN** the console shows `[render] upscale 50% linear: scene 1920x1080 of 3840x2160 per eye (app)` once

#### Scenario: Shares below half

- **GIVEN** a 3840x2160 eye with Render scale 100%
- **WHEN** Upscale is 40%, 33% or 25%
- **THEN** the scene size is 1536x864, 1267x713 or 960x540

#### Scenario: FSR1 enlarges each eye

- **GIVEN** the runtime applies Upscale 50% with the Upscaler FSR1, in stereo, with Eye width Full or Panel
- **WHEN** each eye is drawn
- **THEN** EASU enlarges the reduced colour to the eye's output size, RCAS sharpens it, and the edges are sharper than Linear's
- **AND** the reduced depth is written as with Linear, so the overlays drawn next are occluded by the scene
- **AND** it works at every Upscale level

#### Scenario: Grain is added after sharpening

- **GIVEN** a dark flat scene at Upscale 50% FSR1 with `setGrain(0.017)`
- **WHEN** the eye is drawn
- **THEN** the grain is added after RCAS and varies about 4 levels of 255 between neighbouring pixels, as with Linear

#### Scenario: FSR1 is the default Type

- **WHEN** no source chooses an Upscaler
- **THEN** `runtime.rendering.upscaler` is FSR1, and a source that chooses Linear keeps Linear

#### Scenario: Type switches the active filter during a run

- **GIVEN** the WebGL runtime applies Upscale
- **WHEN** the Upscaler Type alone switches from Linear to FSR1 or FSR1 to Linear
- **THEN** subsequent frames use the selected filter at the unchanged scene size, without restarting the run

### Requirement: Hands are drawn over the scene

The runtime SHALL draw tracked hands over the app's scene in every eye and render pass, so no app geometry cuts them,
unless the app opts into scene occlusion.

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

### Requirement: Apps choose how wide each eye is drawn

The runtime SHALL expose Eye width (Full or Panel, default Full) as `runtime.rendering.eyeWidth`, resolved like the other rendering fields from `app-eye-width`, the baked page settings and `RuntimeOptions.rendering`. Where the host says the window shows each eye narrower than its page width, Panel SHALL draw each eye at that shown width.

#### Scenario: Panel draws the shown width on a squeezing display

- **GIVEN** a host whose page eye is 320 pixels wide and whose window shows 160 pixels of it
- **WHEN** the app's Eye width is Panel
- **THEN** the canvas buffer is two eyes of 160 pixels, and the canvas keeps its CSS box of two 320-pixel eyes with nearest sampling
- **AND** `viewSize()` still returns 320 pixels

#### Scenario: Panel matches what the host's squeeze would have kept

- **GIVEN** the same scene drawn at Full and at Panel without anti-aliasing
- **WHEN** the Full draw is averaged two pixels to one along each row
- **THEN** every flat area matches the Panel draw exactly, and edge pixels differ only by their coverage
- **AND** the page as the browser shows it, averaged the same way, equals the Panel buffer

#### Scenario: Pointer mapping keeps CSS sizes

- **WHEN** a mouse button is pressed over a plate at Panel
- **THEN** the reported u and v are fractions of the unchanged canvas box, and the ray hits that plate as it does at Full

#### Scenario: Nothing to narrow

- **GIVEN** Panel on a browser, on a host that does not say the shown width or on a display that shows each eye at the page's width
- **WHEN** the runtime draws
- **THEN** it draws each eye at the whole page width

#### Scenario: Passes and reports follow the drawing size

- **GIVEN** Panel at Render scale 125% on a 3840-pixel eye shown at 1920
- **WHEN** the runtime reports the scene size and the Debug renderer topic
- **THEN** the drawn eye is 2400 pixels wide, the eye passes and Upscale work from it, and one console line names the drawn size when Panel starts or stops

#### Scenario: The run reports the shown width

- **GIVEN** a run under a managed panel
- **WHEN** the host says one eye is 3840 pixels wide and shown at 1920
- **THEN** its rendering report carries `eyeWidth` with page 3840 and shown 1920, and a later view message updates it

### Requirement: The host reports the shown eye width

The native host SHALL report one eye's width as the window shows it, in page pixels and never above the page's eye width, as `eye.shownWidth` in the host info and as a fourth 16-bit value in every view message.

#### Scenario: A 3D window narrower than the page

- **GIVEN** a 3D view with 3840-pixel eyes in a 3840-pixel window
- **WHEN** the host starts or switches the view
- **THEN** it reports 1920 as the shown width

#### Scenario: A window as wide as an eye

- **GIVEN** a 2D view in a window as wide as the page's eye
- **WHEN** the host reports its view
- **THEN** the shown width equals the page's eye width

### Requirement: A 3D display's eye poses are predicted to the display time

Outside WebXR the runtime SHALL filter a 3D display's eye poses once per message and predict each eye to the frame's display time, the display lead after the draw, from its velocity low-passed at 4 Hz. The look-ahead SHALL count from the pose's poll, at most 100 ms, and scale from none at 5 cm/s to full at 10 cm/s. A stale pose (lost tracking, or a 2D view's fixed pose) SHALL NOT be predicted.

#### Scenario: A head moving at 0.3 m/s

- **WHEN** a head moves at 0.3 m/s, its eye poses are polled at 60 Hz and each frame lights the panel 66 ms after its poll
- **THEN** the drawn eye is closer to where the eye is at that time than the filtered pose alone by at least 90% of the 19.8 mm the head moves meanwhile

#### Scenario: A still head

- **WHEN** a still head's eye poses carry 0.5 mm of tracker noise
- **THEN** the drawn eye stays within 0.1 mm of the filtered pose

#### Scenario: A stale pose and a far display time

- **WHEN** the newest eye pose is stale
- **THEN** it is drawn as filtered, without prediction
- **AND** a live, moving eye is predicted no further than 100 ms past its poll

#### Scenario: The same message on two frames

- **WHEN** the page reads the same eye message again on a later frame
- **THEN** the filter and the velocity do not change

### Requirement: Built apps carry only the app launch names

The runtime SHALL read and write only the `app-` launch parameters and SHALL listen for preview projection only on the
`app-preview-projection` channel, so that a built app carries no other launch name. The panel SHALL write the earlier
names next to the `app-` names when it launches an app, so that an app still built with the previous SDK keeps working
from the panel.

#### Scenario: Built app script
- **WHEN** an app built with this runtime is packaged
- **THEN** its script holds no earlier launch parameter or channel name

#### Scenario: Older app launched from the panel
- **WHEN** the panel launches an app still built with the previous SDK
- **THEN** the app reads its camera, return and input settings from the earlier names the panel added

#### Scenario: Earlier headset start URL
- **WHEN** a headset opens a rebuilt page with a start URL installed by an earlier package
- **THEN** the page shows its Enter XR button instead of entering XR on its own

### Requirement: Live hands without a correction layer are sampled at the draw time

Outside WebXR and replay, with no correction stage in the hands layer chain, the runtime SHALL sample live hands at the draw's own time with the default 8 ms display lead, as the panel's Hands view does, and SHALL NOT shift the sample by the measured display lead. With a correction stage it SHALL sample at the draw time plus the display lead and give the stage that lead. Eye poses SHALL keep their display-time prediction. The runtime SHALL add no smoothing.

#### Scenario: No correction layer

- **WHEN** the display lead is 69 ms and no correction layer is on
- **THEN** a draw at page time T samples the hands at T with the default lead, not at T plus 69 ms

#### Scenario: A correction layer

- **WHEN** the display lead is 69 ms and a correction layer is on
- **THEN** a draw at page time T samples at T plus 69 ms and the stage receives the 69 ms lead

### Requirement: Apps may use AI during a run from XR Build

`@app/runtime` SHALL offer `ai.available()`, `ai.chat()` and `ai.image()`, reaching the panel over an admitted run link. A page with neither a managed run link nor delivered relay metadata SHALL report AI unavailable with a reason.

#### Scenario: Outside a managed run
- **WHEN** a page without the run link or relay metadata asks `ai.available()`
- **THEN** it answers false with a reason and no request is made

### Requirement: Each app's AI use is off by default and limited

AI enablement, key storage, provider, key, model, tokens per call and calls per minute SHALL be kept on this PC outside presets, manifests and packages, with AI off by default. The panel SHALL refuse calls over the limits, cancel calls when the run stops and count usage without keeping prompts.

#### Scenario: Allow AI off
- **WHEN** an app calls `ai.chat()` while AI is off
- **THEN** the call is refused and no provider is contacted

#### Scenario: Run stops during a call
- **WHEN** the run stops while a call is running
- **THEN** the provider call is cancelled

### Requirement: Packaged apps and published pages use AI through the relay

An eligible delivery with AI on SHALL carry only the relay address and app id for AI routing. The runtime SHALL call the relay with a device key that cannot be exported. A delivery without a relay route, including an app configured with a This PC key, SHALL report AI unavailable rather than sending credentials or falling back to another key.

#### Scenario: Waiting device
- **WHEN** a published page's device has not been allowed
- **THEN** `ai.available()` answers false and shows the code to match

### Requirement: Immersive panel cropping retains the panel interior

An immersive run using panel cropping SHALL retain geometry inside the finite panel window and clip geometry outside its edges. The crop SHALL follow the panel's position and orientation. The crop SHALL apply to the app's content only: the runtime's hands, hand mesh, rays, pointer dot, controller models and scene cursor SHALL be drawn whole past the panel's edges, in the same pass and order, in the headset and in its eye photo.

#### Scenario: A scene crosses the panel edge
- **WHEN** a drawing crosses a moved or rotated panel edge with cropping enabled
- **THEN** pixels inside the panel remain visible and exterior pixels are discarded

#### Scenario: A hand and its ray cross the panel edge
- **WHEN** a tracked hand and its ray reach past any edge of the panel in VR or MR, with or without controllers shown and whether hands draw over the scene or not
- **THEN** both eyes and the eye photo show the whole hand and ray, while the app's content past that edge stays cropped

### Requirement: Post-processing always runs after Upscale

The runtime SHALL let apps register post-processing effects (grade, film grain, vignette, flares, glow) as `runtime.postProcess`, and SHALL run them after Upscale and colour conversion, at full output resolution, once per eye, in its last draw into the eye viewport. Every effect takes the same place; none is placed by effect-specific code.

#### Scenario: Grain stays at output scale through Upscale

- **GIVEN** a dark flat scene at Upscale 50% Linear with `setGrain(0.017)`
- **WHEN** the eye is drawn
- **THEN** the output varies by about 4 levels of 255 between neighbouring pixels, not in 2x2 blobs
- **AND** without a request the output stays flat

#### Scenario: Effects follow the passes' order

- **GIVEN** a grade registered with order -1, a vignette with the default order and film grain
- **WHEN** the runtime builds its last draw
- **THEN** it runs the grade, then the vignette, then the grain

#### Scenario: Anti-aliasing and ambient occlusion routes add it last

- **GIVEN** Upscale Off with MSAA 4x
- **WHEN** an effect is registered
- **THEN** the effect runs on the display colour the passes produced, in the pass that writes to the canvas, not in the linear scene target

#### Scenario: Direct draws add nothing

- **WHEN** the runtime draws an eye with no passes, or in a WebXR session
- **THEN** it adds no post-processing and `postProcess.appliedIn(eye)` is false for that eye, so the app keeps its own

#### Scenario: Effects sample the finished image

- **WHEN** an effect, such as a flare, samples `postInput` at another position
- **THEN** it reads the finished image at output resolution, not the previous effect's result

### Requirement: Film grain is a post-processing effect

`runtime.postProcess.setGrain(strength)` SHALL register static per-pixel film grain of that peak-to-peak spread per channel in output colour, ordered after the other effects; 0 removes it. Later Upscaler types SHALL run the chain after their own sharpening.

#### Scenario: Grain is removed

- **WHEN** an app calls `setGrain(0)`
- **THEN** the runtime adds no grain

### Requirement: A headset session takes a new Render scale and Anti-aliasing without ending

During an immersive WebXR session, a change of Render scale, or of Anti-aliasing that changes multisampling, SHALL give the same session a new layer made with the new scale and multisampling, on the projection layer and the base layer paths. The session, its reference space and Foveation SHALL stay, the old layer and its buffers SHALL be released, and the app SHALL NOT receive another session start.

#### Scenario: Render scale changes while the session runs
- **GIVEN** a headset session drawing at Render scale 100%
- **WHEN** Render scale becomes 150%
- **THEN** the next frames draw to a layer 1.5 times as wide and as high in the same session, and the session does not end

#### Scenario: Anti-aliasing changes while the session runs
- **WHEN** Anti-aliasing changes from Auto to Off and later to On
- **THEN** the layer made for Off draws without multisampling and the layer made for On draws with 4 samples per pixel

#### Scenario: What a new layer keeps
- **WHEN** the session's layer is made again
- **THEN** the reference space and the Foveation stay as they were, the app's session start listeners do not run again, and the old projection layer is destroyed

#### Scenario: Changes arrive while a layer is being made
- **WHEN** several Render changes arrive before a new layer is ready
- **THEN** the runtime makes one more layer with the latest values

#### Scenario: The readback after a change
- **WHEN** the session reports what it draws with after a change
- **THEN** it reports only once the new layer has drawn, with the layer's scale and whether the layer multisamples

#### Scenario: The session ends after a change
- **WHEN** a session whose layer was made again ends
- **THEN** the page draws to its canvas again at the current Render scale

### Requirement: The desktop page follows its window

On a display that leaves the page size to the window, the desktop host SHALL resize the page to the window's client area whenever the window is resized, so the page is never stretched. A display that sizes the page itself, an `--eye-res` override, a side by side 3D view, an icon render and a minimized window SHALL keep the page they have.

#### Scenario: A resized window
- **WHEN** a desktop window that opened at 1520 by 856 is resized to 2364 by 1720
- **THEN** the page becomes 2364 by 1720 and circles stay round

### Requirement: Apps read the part of the panel the window shows

`Runtime.visibleDisplay()` SHALL return the part of the panel the window shows, in metres: the whole display in 3D and in a headset, and the uncropped middle of a mono view that covers a window of another shape.

#### Scenario: A narrow window
- **WHEN** a mono view covers a window narrower than the display
- **THEN** `visibleDisplay()` reports the full panel height and only the width the window shows

### Requirement: The headset readback names how the layer is drawn

The XR readback of a headset session SHALL include the projection layer's `ignoreDepthValues`, whether WEBGL_multisampled_render_to_texture is available, and the draw path: `direct` (three.js draws into the layer), `direct-multisampled` (into the layer, multisampled by the browser) or `copy` (into three.js's own 4-sample buffer, then copied into the layer). `copy` applies when the target multisamples and the layer keeps depth or the extension is missing.

#### Scenario: A layer that keeps depth with multisampling
- **WHEN** the projection layer reports `ignoreDepthValues` false and Anti-aliasing multisamples
- **THEN** the readback's draw path is `copy`

#### Scenario: Anti-aliasing Off
- **WHEN** the target does not multisample
- **THEN** the readback's draw path is `direct`

### Requirement: A test-only marker makes the projection layer without depth

A page carrying the `app-xr-no-depth` marker SHALL get a projection layer made without a depth format, so three.js keeps its own depth and draws into the layer multisampled when the extension exists. The marker SHALL hold when the layer is made again for a new Render scale or Anti-aliasing. A page without it SHALL make its layer as before.

#### Scenario: The marker and a live Render scale change
- **WHEN** a page with the marker changes Render scale while the session runs
- **THEN** the new layer reports `ignoreDepthValues` true and the draw path `direct-multisampled`

### Requirement: Private HDR measurement rendering
A privately stamped headset VR test SHALL show its saved Color until its selected HDR panorama is ready, then draw that panorama behind the app. A Color package SHALL carry no panorama; a test HDR package SHALL carry only its selected panorama and required notices. Ordinary Environment controls SHALL remain Color-only.

#### Scenario: An HDR panorama loads
- **WHEN** a private headset VR test starts with an HDR preset and its panorama is not ready
- **THEN** the saved Color is shown until the panorama is ready
- **AND** an obsolete panorama load cannot replace a newer choice

#### Scenario: A Color package is built
- **WHEN** the comparison prepares the Color variant
- **THEN** no HDR panorama is included
