# App runtime

`@app/runtime/core` is a **core-only** compatibility/host entry, not an application API. Apps use the documented
entries below; templates and embedded apps must not import `/core`. Shared test fixtures are available to core tests
through `@app/runtime/testing` in the core checkout; app copies omit that test-only export and its files. New host internals are exported deliberately from `src/core.ts`, not imported by path.

A standalone source package for three.js apps. Vite compiles its TypeScript and optional JSX entries; no host, repository checkout or environment variable is needed for browser emulation.

```js
import { createApp } from '@app/runtime';
import { mountApp, useRuntime, useFrame } from '@app/runtime/react';
import { Button } from '@app/runtime/ui';
```

React controls live at `@app/runtime/ui/react`. The runtime owns the renderer, cameras, frame clock, input and immersive session; React mounts components into that existing scene. `useRuntime()` returns the managed app, whose `runtime` property exposes the lower-level engine. Install `three`; React consumers also install React 19, React DOM and Fiber 9.

`getAppVersion()` gives the app's version to show: inside the native host the host info's `appVersion`; on a published page in a plain browser the release version publication stamped into the page (`<meta name="app-version">`); otherwise undefined. `getHostInfo()` stays null outside the host.

**Debug → Close button** adds a mouse-only grey × at the top right of fullscreen native-host runs. It appears on mouse movement, highlights on hover, and normally fades after two idle seconds. Clicking it asks **Do you really want to close {App name}?** The name comes from `RuntimeOptions.appName` or the page title, falling back to **this app**. **Cancel** has initial focus; Cancel, Escape, or a mouse click on the backdrop dismisses the prompt. The 3D buttons accept mouse, hand poke and hand-ray presses; only **Confirm** closes the host. Hands still pass through the small × when no confirmation is open.

The × uses a 48×48 device-pixel hit area and 20 device-pixel painted insets at 1080p. Its glyph, stroke, hit area and insets scale with the fullscreen output height, from 1× to 3× (2× at 2160p, regardless of DPR). Stereo uses the same height because side-by-side output splits only the width. Render quality does not resize it.

The centred confirmation uses a real Kit `Dialog` and grey/blue 3D `Button`s. The sheet floats in front of the screen with stereo disparity and frosts each eye's own view; the small × stays at screen depth. Mono also uses the scene dialog when a renderer is available. App UI is suspended without clearing the world. The Kit's opening and dismissal motion respects reduced motion; the × stays visible, and the app stays blocked through dismissal and release of any owned gesture. Windowed runs, browser previews and icon renders do not add the ×. Apps opened from a launcher keep their existing 3D return control instead.

When the confirmation takes over, the runtime releases held keys to targets visible from document capture. For a canvas inside a **closed shadow root**, the visible target is its host, so the canvas does not receive that synthetic release. Use the public cancellation hook to clear your own held keys, drag state, or other transient input without triggering an action:

```js
import { registerInputCancellation } from '@app/runtime';

const unregister = registerInputCancellation(() => heldKeys.clear());
// Call unregister() when the input controller is disposed.
```

The callback runs synchronously once per confirmation opening, after the runtime's synthetic key releases and before focus moves to Cancel. It is scoped to the current document (or the document passed as the second argument). It does not replace the runtime's input guard or run on dismissal.

Kit panels and their attached or composed content are detected automatically. Register non-Kit HUD roots, custom charts, portal layers or DOM overlays that don't use a Kit surface with `runtime.registerUiLayer(root)`. The returned function unregisters the layer. Suspension hides the root without removing it or replacing its state.

A headset build declares what its immersive session takes as input in the page (`__APP_XR_INPUTS__`, stamped with the hand policy): `{ hands, controllers, handRay, controllerModels, mode }`: hands and controllers on unless the app's `headset` setting turns one off, `handRay` off unless the setting is `true`, and `controllerModels` (`realistic`, `simple` or `off`; `simple` when the page has no declaration), with `controllerRay: false` only when a realistic model draws no ray. `mode` (`vr` or `mr`) is the saved appearance. Eligible managed Headset Runs use an alpha-blend `immersive-ar` session for both appearances, draw an opaque app background for VR, and can switch appearance without re-entering; Stop discards the live choice. If AR is unsupported they use native VR, while rejected or non-alpha AR offers explicit VR entry. Apps opting out of passthrough background switching retain their own background behavior. Build, Publish and packaged pages retain their baked session selection: `vr` asks for `immersive-vr`, while `mr` asks for `immersive-ar` and falls back to VR only when AR is unsupported. A page without a `mode` keeps the app's own `xr.mode`. `runtime.xrInputs` gives the result. The session asks for the optional `hand-tracking` feature only when `xrInputs.hands` is on, except on a Run page (`xrInputs.live`, stamped only by the panel's Headset Run), which asks for `hand-tracking` and `tracked-sources` whatever Input it started with, attaches controller events, and follows the panel's live Input through `applyHeadsetPointer`: a press made while Controllers is off is ignored, anything queued or held across the switch never fires or presses after it, and Hands off releases what a hand holds at once. With both inputs on a page also asks for the optional `tracked-sources` feature, and the runtime reads `session.trackedSources` apart from `inputSources`: a tracked source that is also an input source, or the same device as an active one, counts once and the active one wins, and a controller that is only tracked is drawn at its position but has no ray and never presses. A controller that is an input source is held: from that frame its side's hand is not read, drawn, pointing or touching (the headset keeps tracking the hand around it), and the hand returns once that controller has not been an input source for 0.25 s, so a pick-up or put-down does not flicker. A controller lying down holds nothing, and with only one input on nothing is hidden. One rule (`classifySource`) decides what a source is for frames and for button events: a source with joints is a hand first, and a source whose profiles are all hand-only (`generic-hand`, `generic-hand-select`) without joints is an unsupported hand, never a controller; a `generic-` controller profile is still a controller. With Hands off no hand is read. A page without the declaration (any other target) keeps its hand policy, with controllers on. When `xrInputs.controllers` is off, the runtime neither reads nor draws tracked controllers (see below). `xrInputs.handRay` is on only with hands on and a declared `true` (see Hand ray below). These settings allow each input when the browser supplies it; they do not guarantee simultaneous hand and controller input.

When XR panel cropping is enabled, the crop follows the panel's position and orientation, retaining pixels inside its finite window and clipping the scene beyond its edges.

For an offline source distribution, copy this complete directory into the app as `runtime/` and declare `"@app/runtime": "file:./runtime"`. Install dependencies and run the app's ordinary Vite dev/build scripts. No imports leave this package. The panel supplies the same package in its managed dependency snapshot.

## Rendering

Each app chooses its own rendering quality in the panel (Runtime > Render, stored as `rendering` in `app.json`); the
runtime applies it to browser, desktop and 3D display runs, to each eye separately. Unset fields keep the defaults, so an
app that never chose keeps rendering exactly as before.

- **Anti-aliasing** (`antialias`): `auto` (default: the browser's multisampling in a 2D view, none side by side),
  `off`, `msaa-2` / `msaa-4` / `msaa-8` (each eye drawn into a WebGL2 multisampled render target; the GPU's
  `MAX_SAMPLES` caps the count), `fxaa` or `smaa` (post-processing filters, cheaper and a little softer). For every
  choice but `auto`, `rendererOptions()` turns the browser's multisampling off and the runtime draws each eye through
  three.js's post-processing (render, tone mapping and output colour space, then the filter), loaded only then.
- **Quality** (`quality`): `low`, `medium` or `high`. The preset exposes a recommended square shadow map size
  (1024, 2048 or 4096), PCF radius (1, 2 or 3 shadow texels) and bloom allowance (off for Low) in
  `runtime.rendering.qualityProfile`. Apply the recommendations to your lighting or post-processing code if wanted.
  The runtime does not mutate app lights or add bloom. Unset means no preset.
- **Post-processing** (`runtime.postProcess`): register effects (grade, vignette, flares, glow) with `add({ id, glsl, uniforms, order })`,
  or film grain with `setGrain(strength)` (peak-to-peak per channel in output colour). The runtime runs them after Upscale and
  colour conversion, at output resolution, in its last draw of each eye. A direct draw, with no passes, runs none:
  keep the app's own for an eye where `postProcess.appliedIn('left' | 'right')` is false. An effect defines
  `vec3 postEffect(vec3 colour, vec2 uv, vec2 fragCoord)` and may sample `postInput`; helper function and uniform names must be unique.
- **Ambient Occlusion** (`ambientOcclusion`): `off`, `half` or `full`. Low defaults to Off, Medium to Half and High
  to Full. Existing apps without a choice or preset stay Off. An explicit Off overrides the preset. The WebGL pass
  replays eligible opaque depth for the current eye, then shades supported opaque materials in the normal scene draw.
  Half traces at half width and half height and upsamples to that eye; Full traces at the eye's render size. Glass,
  transparency, depth-only markers, built-in UI, hands and the cursor do not participate. For app-authored overlays,
  call `excludeFromAmbientOcclusion(object)` before mounting them. Custom shader/geometry callbacks and other
  draws that cannot be replayed safely stay outside the effect. The desktop pass is not used in immersive WebXR,
  for app-owned passes (`passes: false`), or with unsupported depth modes or GPU capabilities.
- **Render scale** (`renderScale`, 0.5 to 2 in steps of 0.25): pixels drawn per view pixel of each eye. Above 1
  supersamples; below 1 saves GPU. Explicit scale (including 100%) overrides the chosen preset. Otherwise the preset
  defaults to 75%, 100% or 125%, or the app's `resolutionScale` applies if no preset is selected.
- **Eye width** (`eyeWidth`: `full` or `panel`; default Full): on a display whose window shows each eye narrower than
  its page width (a 3D display shows 1920 of a 3840-pixel eye) the host squeezes every row two to one. Panel draws
  each eye at the shown width: the canvas buffer is that wide, the canvas keeps its CSS box with `image-rendering:
  pixelated`, and the host's squeeze returns the drawn pixels exactly at Render scale 100%. The host says the shown width
  (`HostInfo.eye.shownWidth`, and `shownWidth` of every view message); where it does not, or the window shows the whole
  eye, Panel draws as Full. `viewSize()`, pointer mapping and HTML overlays keep CSS sizes; the eye passes, Upscale and
  ambient occlusion work from the drawing size (`runtime.sceneSize`, the `core.renderer` Debug topic's eye width). Edges lose the
  smoothing the squeeze gave a full-width draw; MSAA 2x restores it. A run logs `[render] eye width panel: drawn 1920x2160
  per eye (window shows 1920 of 3840)` when Panel starts and `[render] eye width full` when it stops, and reports page and
  shown width to the panel. It is not part of the Low, Medium or High presets.
- **Upscale** (`upscale`: `off`, `75`, `67`, `50`, `40`, `33` or `25`, percent of each eye's output; default Off) and **Upscaler**
  (`upscaler`: `linear` or `fsr1`; default FSR1): the 3D scene is drawn at the Upscale share of each eye's output and then
  enlarged. `runtime.sceneSize` gives one eye's scene size (the eye's drawing size, output times Render scale, times
  Upscale) and `upscaledSceneSize(eye, upscale)` computes it for any size; both equal the eye size while Upscale is Off
  or nothing applies it. A standard app needs nothing: the runtime hides the overlays (Kit UI, hands, scene cursor, controller
  rays, return control, debug close), draws the scene through the chosen anti-aliasing and ambient occlusion into a
  reduced colour and depth target per eye, enlarges it into the eye with the Upscaler type (writing the reduced depth): Linear texture filtering, or FSR1, whose EASU
  and RCAS shaders work per eye in WebGL 2 and carry AMD's MIT notice, with the post-processing grain added after RCAS,
  then draws only the overlays at full output with the scene's lights and environment. WebXR, the icon view and
  Upscale Off draw each eye directly. An app that applies Upscale itself declares `rendering: { upscale: 'app' }` (or calls
  `runtime.reportUpscale('app', ['linear'])` for the types it runs); the runtime reports to the panel whether Upscale is
  applied by the runtime, the app or nothing (`unused`: an app with `passes: false`, an icon view, or a GPU without standard depth). Each
  change of effective scene size logs `[render] upscale 50% linear: scene 1920x1080 of 3840x2160 per eye (app)` once,
  and the `core.renderer` Debug topic gains the scene width and height. Neither field is part of the Low, Medium or
  High presets.
- **Live changes:** a run started from the panel follows Render changes made while it runs (it reads
  `/api/app-rendering` in its launch scope about once a second): the canvas is resized at the new scale and each eye's
  passes are rebuilt, so the header's fps shows the cost at once. `runtime.setRendering(choice)` changes the app's own
  rendering choices; a managed run reports those changes to the panel and keeps its explicit panel overrides until cleared.
  `runtime.onRenderingChange(listener)` reports each effective change. The browser's own multisampling is fixed when the
  WebGL context is created, so Auto chosen during a run whose context has none multisamples each eye 4x until the next run,
  and Off chosen during a run whose context has it draws each eye through an unsampled target. A setting left unset in
  the panel keeps the app's own default (its `rendering` option, then `resolutionScale`). Packages keep the settings they
  were built with.

Explicit fields resolve in order: panel launch parameters (`app-aa`, `app-render-scale`, `app-quality`, `app-ao`, `app-upscale`, `app-upscaler`, `app-eye-width`),
then baked page settings (`__APP_RENDERING__`), then `RuntimeOptions.rendering`. Preset defaults fill remaining fields.
Live overrides end with the run; rebuild or re-publish to update existing delivered content. `runtime.rendering`
reports the choices and resolved profile, read-only:

```ts
const { antialias, samples, filter, renderScale, qualityProfile, ambientOcclusion } = app.runtime.rendering;
// An app with its own post-processing: multisample its targets with `samples`, apply `filter` itself, and opt out of
// the runtime's passes with createApp(renderer, { runtime: { rendering: { passes: false } } }).
```

The optional pass is pinned to `n8ao@2.1.1` and `postprocessing@6.39.6`. N8AO's npm metadata says ISC while its
published `LICENSE` and README say CC0; the build includes the exact upstream file, not a substituted licence. The
runtime's Vite `appAssets()` plugin emits both dependencies' notices when it bundles AO. For other build tools,
retain the licence files from those packages next to the distributed output.

Create the renderer with `new THREE.WebGLRenderer(rendererOptions())` (`mountApp` does) so `auto` and `off` take effect.
Three.js transmission and the app's own render targets do not inherit the choice: give them `samples` yourself. A
headset session draws through WebXR into its own layer: Render scale and Anti-aliasing (as multisampling) make that
layer, again whenever they change while the session runs, Foveation sets its fixed foveation, and the runtime's own
passes do not run there. A workspace app's `runtime/` copy must include this runtime version for the settings to
apply.

## Window shape

A mono view covers its window without stretching, so a window wider or narrower than the display crops the panel's
top and bottom or its sides. `runtime.visibleDisplay()` gives the part of the panel the window shows now, in metres
(`widthM`, `heightM`); 3D and headset views show all of it. A screen-sized layout that scales itself to fit inside it
is never cut off by the window's shape. The desktop window re-renders the page at its new size after it is resized,
as a browser does, unless the display, `--eye-res` or a side by side 3D view fixes the page size.

## AI

```ts
import { ai } from '@app/runtime';
if ((await ai.available()).available) {
  const answer = await ai.chat({ prompt: 'Name this level', maxTokens: 40, onText: piece => console.log(piece) });
  const picture = await ai.image({ prompt: 'a small lighthouse icon' }); // { mime, dataBase64 }
}
```

- `ai.available()` resolves `{ available, reason?, provider?, model?, images }`. It is `false` with a reason when AI is off for the app, no provider has a working key, or the page is neither a run started from the development panel nor a build that carries a relay (see below).
- `ai.chat({ prompt | messages, system?, jsonSchema?, maxTokens?, onText?, signal? })` answers `{ text, json?, usage, model }`. Messages may carry `{ type: 'image', mime, dataBase64 }` parts. With `onText` the answer streams. `maxTokens` never exceeds the app's own tokens per call.
- `ai.image({ prompt, size?, signal? })` answers `{ mime, dataBase64, usage, model }` where the chosen provider makes images.
- A refused call rejects with `AiError` (`status`, and a message safe to show): AI off, no key, a chosen key that was deleted, too many calls per minute, or the provider's own refusal.
- The panel holds the provider keys and applies the app's AI settings (AI on/off, key storage, provider, named key, model and limits). A saved key that is deleted or switched off is not silently replaced with another key. When the app has not picked a usable model, the panel uses the selected key's effective basic chat model. Calls stop when the run stops. Only token counts are kept, never prompts or answers.

### Packages and published pages

Eligible packages and published pages use a relay in the owner's Cloudflare account (**Plugins → AI → Settings → Packaged apps**). The build stamps only the relay address and app id; there is no key in the package. On first open the app makes a device pass, a P-256 key the browser cannot export, and registers its public half. Each call is signed over its body, time and a nonce. A device waits when the owner requires approval, and a published page always waits: `ai.available()` then answers `false` with a code to match in the **Devices** tab. Existing relays on the same version may still say **Settings > Agents**; use **Plugins → AI → Devices**. The relay uses the app's chosen cloud key; changes reach the delivered app on the next Build or Publish. **This PC** keys and cloud keys without relay setup are local-only; eligible apps show **Local only** in the panel. Enable AI, configure the cloud route and relay, then build or publish again.

## App assets

An app keeps its own files (models, textures, HDRIs, sounds, fonts) in its root `assets/` folder, in any subfolders.
`appAssets()` from `@app/runtime/vite` (in the template's and the UI Kit showcase's `vite.config.js`) serves the folder
in the dev server and ships it as `dist/assets/` beside the hashed chunks; `assetUrl('models/robot.glb')` from
`@app/runtime` gives the URL against the page, so the same call works in the dev server, the browser build, app-host
and the desktop and headset packages. Markdown notes and hidden files stay out of the build; `..` is refused. A file
whose path matches a generated chunk stops the build.

An app whose Vite config predates `appAssets()` still ships the folder: after its build the panel copies each missing
file into `dist/assets/` and logs a line asking for the plugin, which the dev server needs. Files in `public/` keep
working as before (Vite copies them to the build's root); move models and textures to `assets/`. Duplicate and Copy
keep the folder. Packages accept the usual model, image, HDR, audio, video and font types and name any other file.

## Hands over the scene

Tracked hands draw after scene geometry and UI overlays in each eye. The hand group and
its nested skin share a transparent layer just below the scene mouse cursor. In a headset with a separate controller or ray pass, the hands
wait until that pass finishes too. A fresh depth buffer keeps panels from cutting a finger while the hand mesh
still hides its own far side, including with the Render settings' passes. The clear turns depth writes on first:
WebGL skips a depth clear while they are masked off, which an app's last transparent object (`depthWrite: false`) leaves.

An app that wants the scene to occlude its hands (a hand reaching behind an object is hidden by it) passes
`handsOverScene: false` to the runtime, or sets `runtime.handsObject.overScene = false` at any time.

Hand frames from the host, or a recorded-hands replay, arrive before a hand is in view. When they start, the runtime
compiles the hand visual's shaders and reflection map for the draw that will show the hands, so the first frame with a
hand does not pause the app. `runtime.handsCompiled` settles once that compile is done and is `null` before it starts.

## Scene mouse cursor

The drawn arrow, system pointer and rings render last in each eye, above UI and tracked hands. The hotspot follows
control and component surfaces, including raised Boards and cards, and rests on the screen plane over empty space.
For a custom panel without an input target, set `mesh.userData.cursorSurface = true` on its face. This affects
cursor depth only, not clicks or drags.

## Mouse buttons

Mouse input is the same in every run: a plain browser, the desktop window and a 3D display. The runtime keeps the
browser's context menu off the app page, so a right click is app input, never a menu (disposal restores it).
Interaction targets (UI controls, grabs) are pressed, dragged and released by the **left** button only; the right and
middle buttons never press or release them.

`runtime.onMouseButton(listener)` reports each press and release of a real mouse's buttons over the app, by name, and
returns an unsubscribe function:

```ts
const off = app.runtime.onMouseButton(({ type, button, buttons, u, v, ray }) => {
  if (button === 'right' && type === 'down') openRadialMenu(ray);  // type: 'down' | 'up'
});
```

`button` is `left`, `middle`, `right`, `back` or `forward`; `buttons` lists every button still held after the change;
`u`, `v` are the canvas position (0..1 from the top left) and `ray` the world pick ray the targets use; `event` is the
pointer event. Buttons are read from each event's `buttons` mask, so a second button pressed or released while
another is held (a chord, which browsers send as a pointer move) is reported too. `runtime.mouseButtonsHeld` gives the
buttons held now. A button released off the app surface is still reported (the runtime listens on the document while
a button is held), so no button stays stuck. A left press that arrives as a chord (another button held) presses UI
targets like a plain left press. Events need Mouse input enabled for the app and the mouse bound (`createApp` binds
it); only a real mouse reports buttons: hand-derived pointers, touch and pen keep their interaction route but report none. Recorded mouse replay delivers its buttons through the same events.

## Controllers in a headset session

In a WebXR session the runtime reads each tracked controller (a `tracked-pointer` input source without a hand): its
target ray and grip pose in the virtual panel's frame and its `xr-standard` gamepad. Each controller is a ray
pointer of `runtime.interaction` (ids -2, -3, ...; the mouse is -1), so it hovers, presses, drags and grabs the UI
controls like the mouse, with `source: 'controller'`, and shows a thin ray and a hit cursor (`runtime.controllersObject`).
Putting the controllers down ends their holds; the hands take over; picking them up again works in the same session.

How controllers are drawn follows `xrInputs.controllerModels`, fixed by the build (no switch in the session) except on a Headset Run, where the panel's Pointer tab changes it while the run plays:

- `realistic`: a model of the controller at its grip pose (`runtime.controllerModelsObject`), with its trigger, squeeze,
  buttons and thumbstick moving from the gamepad, plus the ray and cursor. The runtime reads the app's own
  `xr-controllers/manifest.json` (staged by a headset build) the first time a controller appears, matches the
  controller's WebXR profile list to a staged profile (device id first, then its fallbacks; a model that fails to load
  tries its own fallbacks) and loads the glTF with three.js's `GLTFLoader`, imported only then. Nothing is fetched from
  anywhere else. Models take no UI input and hide only while a hand of their own side is tracked. A controller with no staged profile, a
  failed model or a missing manifest (one warning) keeps the simple ray.
- `simple`: the ray and cursor only; no model file is requested.
- `off`: no model and no ray line; the hit cursor still shows where the controller points, and input works as usual.

Buttons have no fixed meaning: a mapping binds each input of each hand to an action.

```js
import { CONTROLLER_INPUTS, CORE_CONTROLLER_ACTIONS, DEFAULT_CONTROLLER_MAPPING } from '@app/runtime';

runtime.setControllerMapping({
  version: 1, name: 'Mine',
  bindings: { left: { ...DEFAULT_CONTROLLER_MAPPING.bindings.left, 'thumbstick-y': 'move-panel' },
              right: { ...DEFAULT_CONTROLLER_MAPPING.bindings.right, 'button-a': 'fire', 'thumbstick-x': 'turn' } },
});
runtime.onControllerAction((e) => console.log(e.action, e.kind === 'button' ? e.phase : e.value, e.hand));
```

- Inputs (`CONTROLLER_INPUTS`): buttons `trigger`, `squeeze`, `thumbstick-up|down|left|right`, `thumbstick-click`,
  `button-a`, `button-b` (right), `button-x`, `button-y` (left), `menu`; axes `thumbstick-x`, `thumbstick-y`.
- Core actions (`CORE_CONTROLLER_ACTIONS`): `press`, `grab`, `step-up`, `step-down`, `recenter-panel` (buttons),
  `move-panel` (an axis: nearer or farther, 0.2 to 1.5 m), `none`.
- Any other action id is the app's own: the runtime delivers it to `onControllerAction` as `pressed` / `released`
  (button input) or a value each frame while not zero and once at zero (axis input).
- The default (`DEFAULT_CONTROLLER_MAPPING`, the built-in Default schema): both triggers `press`, both squeezes
  `grab`; the left stick's `thumbstick-y` is `move-panel` and its press `recenter-panel`; the right stick's up/right is
  `step-up` and down/left `step-down`. Nothing else is bound.
- A headset build bakes the app's chosen schema into its page, and the runtime applies it at start
  (`runtime.controllerSchema` names it). See [controller mappings](../../docs/controller-mappings.md) for the built-in
  schemas, the workspace store and how an app declares its own actions.
- `parseControllerMapping(json)` validates a mapping and names the offending path; `setControllerMapping` throws
  for an invalid one and keeps the current mapping. A new mapping applies from the next frame.

## Hand ray in a headset session

With `xrInputs.handRay` on, or the hand's dot on (`handDotOn`: `pointer.rayDot` and `pointer.handDot`, which follows the
hand ray when unset), `runtime.handRays` turns each tracked hand's target ray (the headset's system ray for that hand,
read from its `targetRaySpace`) into a ray pointer of `runtime.interaction` with `source: 'hand-ray'`, its id from the
controllers' range. Without the hand ray it draws no beam, only the dot, and the hand points and pinches the same way. The hand's own pinch presses (the source's `select` events are ignored), using the
previous frame's ray, and only poke and pinch targets (`HAND_RAY_KINDS`); releasing the pinch releases, and a lost
hand ends its hold as `lost`. Direct touch takes precedence, with thresholds in `HAND_RAY`:

- The ray turns off when the index fingertip or pinch point is within `nearM` (0.10 m) of an enabled target the hand
  could take by touch (`interaction.directDistance(hand)`, an open modal respected), or the hand hovers or holds one.
- It comes back after the hand stays beyond `farM` (0.13 m), touching nothing, for `resumeS` (0.15 s).
- Only a pinch that starts with the ray on presses. While the ray holds a target it stays on until the pinch opens,
  and the Interactor skips that hand's touch candidates (`interaction.pauseDirect`).

Each pointing hand draws the same ray and hit cursor as a controller in `runtime.controllersObject`, hidden while
its ray is off.

## Standalone constrained hand mathematics

`@app/runtime/hand-refiner` is an opt-in dependency-free entry, separate from rendering and live input.
It exports readonly pose/anatomy/frame/state/result types, `defaultHandAnatomy`, `neutralRefinerPose`,
`forwardHandKinematics`, `constrainRefinerPose`, `HAND_PARENTS`, `HAND_ANGLE_LIMITS` and `handBoneLengths`.

```ts
import { defaultHandAnatomy, neutralRefinerPose, forwardHandKinematics } from '@app/runtime/hand-refiner';
const joints = forwardHandKinematics(neutralRefinerPose(), defaultHandAnatomy(), 'right');
```

Coordinates and lengths are panel metres; angles are radians. Palm quaternions are `[x,y,z,w]`.
The canonical right hand has fingers along +Y and thumb toward -X; left hands reflect local X before palm rotation.
Positive flexion bends toward local **-Z (palmward)** on both sides, not +Z (dorsal). This intentionally corrects
older opt-in FK output; discard in-memory refiner state when switching implementations. The native ABI labels
0 left / 1 right in panel +X right, +Y up, +Z toward the viewer. The synthetic provider authors left thumb/index
at +X and reflects only X for right; the WebXR adapter preserves labels through proper rotation/translation,
not reflection. These agree with the existing mirror, not a label swap. The synthetic provider's poses are
planar, so they establish chirality/mirroring, not measured curl direction. Independent bilateral tests copy
its authored points and add anatomical palmward curls without using refiner FK; both recordings contain only
right-labelled hands and are not evidence of measured left-hand tracking accuracy.
The wrist plus palm rotation plus four angles per finger give 26 degrees of freedom. Thumb CMC opposition has
its own broad range; non-thumb angles are spread/MCP/PIP/DIP. Fixed base offsets and three finger segments
make all 20 output bones exact to floating-point precision. Limits are operational, not clinical anatomy.
Inputs and previous state are readonly and never mutated. Capture timestamps must be on one mapped monotonic
clock, not render time. Unavailable results intentionally contain no pose; callers must not reuse an expired hand.
Exact lengths apply only to this module's FK/refinement output: later independent coordinate filtering can undo them.
This entry does not enable correction in SDK input, gestures, recording or mesh; integration is separate.

### Refinement transition and evidence

`refineHandStep(frame, previousState, {graceMs, limits?})` accepts exactly 21 `joints` and aligned `scores`,
`captureTimeMs`, `handId`, `handedness`, `sourceId`, `epoch` and `geometryRevision`.
Pass `null` initially and after source retirement. Require `graceMs` from the caller's actual existing policy
(0..400 ms, including any stricter source-age cutoff). A fresh frame cannot refresh unsupported-joint ages;
repeated/backwards captures return `available:false, reason:'stale-capture'` without advancing state.
Unknown side or a cold unsupported/degenerate palm returns no pose. Context changes and long capture gaps reset
anatomy/history. No support through grace returns `available:false` with null state; never reuse an earlier pose then.
The owner must also discard state on explicit empty frames/stop and apply its wall-clock source timeout when no
new capture arrives: this pure function has no ambient clock and does not poll or retain absent hands.

Provider scores remain untouched. Separate internal trust considers score, adjacent length consistency,
isolated jumps relative to neighbours/palm, predicted-pose distance and age since accepted support.
Zero-score/nonfinite coordinates cannot affect fitting or calibration. `provenance` is `observed` for accepted
measurements displaced at most 2 mm, `corrected` for larger accepted displacements and `held` for imputed/rejected
measurements. It is not sensor ground truth. `residualM` is raw-to-refined Euclidean distance (null for nonfinite raw
positions), not a replacement confidence score. State retains per-joint accepted support capture times; `observationAgeMs` reports elapsed capture time or null.
Unsupported angular parameters hold their separately stored last-supported local angles while the palm moves.
They do not integrate velocity; stored unsupported velocity decays with an 80 ms time constant, independent of
capture cadence. Positive-score rejected measurements cannot refresh support. Each parameter forgets expired
articulation at its original grace deadline; later palm loss cannot renew it.

Anatomy starts from a bounded robust scale fallback, then learns measured palm offsets and individual segment
proportions independently from raw observations, not the fitted small template. Each dimension needs finite
endpoints scoring at least 0.35 and a finite length in the broad garbage-safety range 3..400 mm; palm offsets
also need a non-collinear wrist plus at least three finger bases. There is no template-proportion/anthropometric
ratio gate. Zero-score/held coordinates never contribute. Independent raw-to-raw robust rigid palm alignment
rejects isolated jumps and translated digits before calibration admission; a model-length disagreement alone
cannot veto learning the larger dimension needed to escape an undersized model. `admittedDimensions` is separate
from fitted observation support. Rejected coordinates are never stored as calibration measurements.
Evidence is bounded to 64 samples over 600 ms, at most one every 8 ms; missing fingers do not clear other progress.
An early seed needs four samples spanning 50 ms, MAD at most max(2 mm, 8%); final acceptance needs eight spanning
150 ms, MAD at most max(1 mm, 3%). At least 75% of samples and the current sample must be within three MAD-gate
widths of the median. Palm-vector dispersion is checked too. A single outlier neither freezes size nor clears
unrelated evidence. Unseen dimensions continue learning; finalized dimensions can be re-estimated only through
sustained acceptance. A scalar **median** or sustained palm-base **direction** discrepancy of at least max(2 mm, 8%) needs eight consistent admitted samples
spanning 250 ms, gaps at most 150 ms, a current inlier within 75 ms and a 1-s per-dimension cooldown. The median
trigger prevents noise's upper tail alone from causing growth. Palm direction compares vectors at the active
radius, independent of length; at least 75% of inliers must project beyond the discrepancy threshold toward the
median direction. Thus equal-length wrong-direction bases can recover without turning radial noise into a
vector trigger. Samples favor the best endpoint-support band
(top-quartile quality minus 0.1); the target is its consistent length upper quartile, not a single maximum.
Re-estimation changes length/base displacement at most 25% of the active length per event. Initial seed/final
refinement allows at most 50% per event and a separate 100-ms cooldown, so varied hands can seed early without
an arbitrary one-window jump. Residual differences below the 2-mm/8% initial trigger can remain, except that
an already-authorized multi-step shrink may finish its target inside this trigger deadband.

A robust good-support final window (quality at least 0.65) protects its measured high-water length. Shrink cannot
cross that high-water value, and re-estimated shrink additionally needs twelve consistent samples spanning
500 ms, quality at least 0.65 and an initial 0.1 quality improvement over the pre-correction acceptance.
An accepted shrink target retains that baseline across bounded steps; every continuation still needs fresh
sustained evidence consistent with the same target, quality within 0.05 of its accepted evidence, cooldown and
high-water protection. Updating the current quality cannot demand an impossible further confidence increase
at each step. The pending authorization retires on completion or a superseding accepted radial correction. This can correct an
unprotected lower-quality overestimate but cannot shrink a longer good-support measurement merely because a
later view looks shorter. Best support and robust upper length are only **foreshortening proxies**: panel joints
supply no optical-view/occlusion truth, and a confidently biased measurement can still protect a wrong length.

A radial-shrink veto (protected length or insufficient shrink evidence/quality) does not veto an independently
admitted palm direction. All five bases, including thumb, can rotate through bounded direction-only steps at
their unchanged active radius. Such an event preserves radial quality, high-water and pending shrink
authorization; it cannot promote directional confidence into a new radial baseline. Direction consistency,
sustained evidence, cooldown and velocity/prior resets still apply. Later genuinely stronger radial evidence
can therefore authorize shrink where no protected longer measurement forbids it.
`state.calibrated` means all 20 dimensions finalized, not that a partial hand has learned nothing.
`calibrationDiagnostics` exposes revision, accepted update capture time (null otherwise), seeded/finalized/changed
dimension indices, stages, admission and sample counts. Each accepted event's `updates` includes kind, dimension,
old/new length and base vector, measured versus accepted target length, direction-only decision, shrink authorization baseline, evidence count, inlier span and quality. Dimensions use bone order (joint index
minus one). Every active anatomy change increments revision; active lengths stay fixed between accepted events.
Stage-only acceptance can retain the same revision and old/new value; it still has explicit evidence diagnostics.
Updates refit the current geometry, omit old-anatomy priors, clear affected velocities and restart noise innovations
without changing provider scores or refreshing unsupported observations. Calibration transitions can cause jumps;
whole-track CV includes them. High scores cannot reveal inaccessible camera truth or hidden provider prediction.

`limits:false` disables angle clipping in the transition, `constrainRefinerPose(pose, false)`, and
`forwardHandKinematics(pose, anatomy, side, {limits:false})`. Mode changes reset state. Default wide bounds are
hard feasibility checks only; neither mode adds a typical-pose/mean-angle penalty. Thumb opposition uses its own
frame rather than generic swing caps. Error/lag comparisons with limits on and off belong in synthetic results.

### Recovery from incorrect accepted state

Tracking keeps the previous predicted initialization. Reliable palm-local disagreement persisting for 20 ms
also tries a measured-direction finger initialization with 5% of the tracking priors. Both candidates are
compared on the same current geometric evidence and measurement-only Huber score, not their prior costs.
A recovery must improve that score by 2% plus a numerical floor; a single inconsistent joint cannot trigger it.
`recovery` identifies recovered fingers, shared scores and coherent rigid re-anchoring. Only recovered finger
velocities are cleared; accepted anatomy and unaffected history remain. A large coherent measured palm move
can re-anchor immediately and clears stale rigid velocity rather than rejecting all joints by old world XYZ.
All recovery remains capture-time, pure and opt-in; it supplies neither display prediction nor gesture policy.

### Robust fitting and causal priors

The palm uses weighted closed-form proper-rotation registration with three Huber reweighting passes.
Joint residuals are whitened by scalar `noiseScaleM` before dimensionless Huber (knee 2).
`noiseModel:'fixed-8mm'` uses 4 mm everywhere, reproducing the original 8 mm knee; default `adaptive` uses
only previous accepted-support history. Thirty-one bounded samples of palm-local, unequal-dt second-difference
innovations estimate scalar noise (median radial innovation / 1.538), with eight samples required, startup
4 mm and conservative bounds 4..12 mm. Model-local acceleration above 3 mm or innovation above 25 mm is not
learned; unsupported/rejected/gapped samples break history. Current data cannot inflate its own weighting.
The 4 mm floor avoids false precision during a clean-to-noisy transition; smaller trial floors regressed the
existing synthetic fast-motion/drop tests. This is a robust empirical scale, not calibrated sensor covariance.
Measurement costs use a common reference factor (4 mm)² so prior strengths retain their existing units.
`diagnostics` keeps provider score, noise scale, normalized residual, geometric flags, robust influence (0..1),
accepted support and age separate. Huber influence is not a confidence score or a guarantee of rejection.
Each finger uses a four-angle damped least-squares fit with a numerical Jacobian, up to six iterations and three
bounded damping retries per iteration. It starts from previous predicted angles or measured-direction initialization,
keeps the best finite cost-reducing candidate, and regenerates all joints from FK. A local numerical failure cannot
rewrite evidence. `maxIterations` supplies a shared deterministic work allowance (default 60, range 0..120)
across tracking and recovery, with the existing six-iteration/three-retry limits per finger unchanged.
`solver.fits` records strictly decreasing accepted costs, rejected-step count, iterations and damping; no
rejected tentative update replaces accepted angles. `status` distinguishes `converged`, `stalled`,
`budget-exhausted` and `insufficient-measurements`. Work exhaustion returns best accepted FK, even with zero
iterative allowance, never raw-coordinate substitution. Warm insufficient palm support holds only within
original grace; cold/expired support remains unavailable. This work allowance is not a wall-clock plugin
timeout or a fallback-policy instruction. This is not neural inference, a delay buffer, a statistical shape model or a contact solver.

Motion prediction uses bounded previous parameter velocities for at most 50 ms. The temporal penalty is toward
that predicted FK pose. A separate articulation-continuity penalty compares previous local finger configuration after current-palm
alignment, not bone dimensions. Rigid motion alone costs zero continuity error. Set `articulationContinuity:false`
to disable it or `temporalPrior:false` to disable prediction regularization independently; both default true.
`shapeConsistency` remains a deprecated alias; the named articulation option wins when both are supplied. Prior weights decay exponentially over unsupported age and reach zero at
grace expiry. No typical/mean-pose penalty is added in either mode. Expired unsupported finger parameters forget
old articulation whether the palm is supported or held; a later palm dropout never restarts their older deadlines.
Whole-palm fallback does not extrapolate motion or refresh support, and expires on the original palm deadline.
An accepted anatomy change skips old-anatomy shape and prediction penalties for that capture. Palm cupping, axial skin twist and contact
are not observable/recoverable from this compact skeleton; residuals expose model mismatch instead of inventing support.

```ts
import { refineHandStep } from '@app/runtime/hand-refiner';
// raw contains 21 panel-metre joints, untouched scores, capture time and reset context.
const result = refineHandStep(raw, previousState, {
  graceMs: 250, limits: true, articulationContinuity: true, temporalPrior: true,
});
previousState = result.state;
if (result.available) consumeCorrectedJoints(result.joints, result.provenance, result.residualM);
// On unavailability do not reuse an older result as a fresh pose.
```

Palm conditioning uses weighted spatial spread relative to squared total spread (rank-two ratio > 1e-4)
on both correspondence sets after each robust pass. A normal planar palm is valid; near-collinear support
holds within grace or becomes unavailable rather than choosing an arbitrary orientation. Scale remains fixed.
`refinerTemporalResidual` and result `temporalResidual` describe translation / 20 mm and shortest relative
quaternion rotation / .25 rad, separately dimensionless. Equivalent quaternion signs and angle wraps are
continuous. These errors drive rigid re-anchoring diagnostics; the closed-form palm fit deliberately has no
extra rotation-prior penalty, so no mixed Euler/metre subtraction or coupled optimizer was introduced.

Capture-geometry pinch start/reversal/stop/loss regression (10 ms captures, 1.25 ms lag-search resolution):
continuity off/on best lag 0/0 ms, RMS 0.0188/0.0360 mm, post-stop overshoot 0.1118/0.1086 mm. These are
model-generated capture estimates, not display latency or gesture-event results; the continuity term has
measurable error/lag trade-offs and does not stabilize already fixed dimensions.

### Focused regressions and cost

From the repository root:

```bash
pnpm --dir packages/runtime exec tsx --test test/hand-refiner.test.ts test/entries.test.ts
pnpm --dir packages/runtime exec tsx test/hand-refiner-bench.ts
```

Seeded tests generate open, fist, actual thumb/index pinch, pointing and fast-turn/articulation motion for both sides
at 30/60 Hz, with noise and each teleport/drop/zero-score-garbage/jump fault independently and combined. Each mode
covers 120 motion/fault/side/rate sequences; every sequence must improve whole-hand and fingertip truth RMS, and
every frame must preserve each active bone length within 1e-9 m. Clean leading windows calibrate held anatomy;
separate tests cover unstable and noisy cold startup, larger/wider anatomy, 120-Hz calibration, resets, provenance,
nonfinite input, exact-model recovery and full opposed thumbs. No real camera accuracy is inferred from FK truth.

Historical pre-hardening synthetic baseline (millimetres; raw noise-only RMS 2.485, raw tip RMS 2.493):

| Hard limits | Shape term | Noise RMS | Noise tip RMS | Combined-fault RMS | Worst clean fast RMS | Best lag, world/local |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| on | on | 1.769 | 1.985 | 1.791 | 0.123 | 0 / 0 frames |
| on | off | 1.778 | 1.999 | 1.802 | 0.060 | 0 / 0 frames |
| off | on | 1.769 | 1.985 | 1.792 | 0.123 | 0 / 0 frames |
| off | off | 1.778 | 2.000 | 1.802 | 0.060 | 0 / 0 frames |

Lag search spans ±2 captures at 1/8-frame resolution and checks both world joints and palm-local articulation.
The shape term slightly improves noisy error here but increases clean dynamic error; neither is a general tracking
accuracy claim. Wide limits have little effect on these feasible poses; this is not proof that tighter bounds help.
With default options, separate raw → refined whole-hand RMS is teleport 12.728 → 1.803, drop 25.452 → 1.782,
zero-score garbage 903.810 → 1.801 and jump 4.299 → 1.784 mm. Extreme invalid coordinates inflate raw error;
the independent noise-only and unaffected-tip assertions prevent that from being the sole improvement evidence.

Historical pre-hardening cost sample: Node 24.21.0, win32 x64 development machine, 24 logical CPUs. Inputs are pregenerated and JIT warmed;
cold means cold hand state, not process startup. Each mode uses 501 cold-state, 360 calibration and 2,400 steady
frames. This is engine-only cost, excluding transport, devices, mesh, drawing and input generation.

| Hard limits | Shape term | Steady elapsed mean | P50 | P95 | P99 | Process CPU mean |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| on | on | 0.291 ms | 0.266 | 0.478 | 0.680 | 0.365 ms |
| on | off | 0.292 ms | 0.267 | 0.416 | 0.829 | 0.358 ms |
| off | on | 0.292 ms | 0.268 | 0.423 | 0.863 | 0.300 ms |
| off | off | 0.340 ms | 0.299 | 0.618 | 0.970 | 0.352 ms |

Default cold-state elapsed mean/P95: 0.181/0.369 ms; calibration: 0.340/0.508 ms. The runner separately reports
aggregate process CPU mean (including runtime/GC activity) and elapsed per-call percentiles; these are different
measurements, not a portable real-time deadline. Run-order/runtime scheduling affects small timing differences.

Current hardening's recording/fault comparison and startup/calibration/steady-state timings are in
[the measured results](../../docs/hand-refiner-results.md). The optional benchmark columns do not activate
correction, and refiner provider-reference error/still jitter remain worse than today's SDK on both recordings.
The focused pure hardening regressions run with `node --test packages/runtime/test/hand-refiner-hardening.test.ts`.

## Standalone bone stabilization

`@app/runtime/hand-bone-stabilizer` exports the opt-in pure `stabilizeHandStep(raw, previous, options)` capture kernel. Supply panel-metre joints, unchanged scores, capture time/sequence and source/epoch/hand/geometry identity; retain its explicit returned state only for that context. Nothing imports it into live input. It has no joint limits, model fit, general smoother or display predictor.

The fifteen finger segments use fixed learned lengths and gated measured directions. Healthy wrist and finger roots remain exact provider points, so the five wrist spokes are intentionally not fixed. Length learning shares robust scalar windows and shrink authorization with the refiner but uses median targets and smaller 2-mm provisional / 1-mm mature step caps. Every update is diagnosed; scores and caller-owned data are never rewritten. Treat returned state as immutable.

Root anchoring, measured directions and new lengths cannot also preserve the fingertip. Tip displacement is the sum of directed length changes, bounded by the sum of their magnitudes; pinch midpoint/aperture need separate measurement. The conservative operational supported-chain bound is 351 mm, not a claim of typical error. No finite displacement-to-raw bound is possible for arbitrary unsupported garbage. This is experimental capture mathematics, not a complete correction plugin or a replacement for SDK defaults.

Unsupported, nonfinite and neighbour-inconsistent observations are gated before calibration and direction reconstruction. Their last accepted guides move in the supported palm frame until their own original grace deadline (250 ms default, 400 ms ceiling). A persistent geometrically consistent positive-score candidate can recover from a wrong hold; zero score cannot. Missing/rejected wrists and expired required history make output unavailable. Per-joint observed/corrected/held kinds, accepted raw evidence, output direction dependencies and historical references remain separate.

[Measured results](../../docs/hand-bone-stabilizer-results.md) report both recordings and all declared targets: standalone lengths and garbage containment pass, but complete quality and cost acceptance fails. Do not replace SDK defaults with this experiment.

`environment` in `__APP_XR_INPUTS__` is `{ color?, mr? }`. `color` is the Headset VR backdrop, drawn in both eyes and in the headset photo only when VR is selected, the app sets no `scene.background` and `xr.passthroughBackground` is not `false`. `mr` is `{ brightness, tint, strength }` (0–100, a colour, 0–100): while MR is selected, under the same two conditions, the frame is cleared to one premultiplied colour before the app draws (coverage `1 − brightness × (1 − strength)`, colour `strength × tint`), so the room is dimmed and tinted but never brightened; nothing is drawn at the default look. A live request (`environment` of the headset pointer route) draws on the next owning frame and is reported once as `environment:<id>:ok`.

`stabilizerCaptureFrame` and `stabilizerCaptureOutput` provide checked capture conversion, not the plugin's process/sample temporal owner. Focused checks: `node --test packages/runtime/test/hand-bone-stabilizer.test.ts packages/runtime/test/hand-bone-gating.test.ts packages/runtime/test/hand-correction-contract.test.ts`.

## Gate-only capture correction

`@app/runtime/hand-joint-gate` exports `gateHandStep(raw, previous, options)`, reusing the same raw-evidence gate but omitting all learned lengths and reconstruction. Every admitted provider point is passed through exactly; rejected joints hold only their own last admitted palm-local point for the bounded grace period. Supported descendants beside a held joint remain exact. Provenance is observed/held and never overwrites provider scores. No smoothing, model fit or prediction is supplied.

See [API and detection policy](../../docs/hand-joint-gate.md), [benchmark commands](../../docs/hand-stability-bench.md#gate-only-correction) and [measured targets](../../docs/hand-joint-gate-results.md). Clean gate + SDK output is identical to SDK on both recordings, including sequence 4802, but complete fault and cost targets fail. The module declares pre-filter intent; offline composition is not live ingress registration. `jointGateCaptureFrame`/`jointGateCaptureOutput` preserve checked identities and genuine held references without activating input. Focused checks: `node --test packages/runtime/test/hand-joint-gate.test.ts packages/sdk/test/hand-joint-gate-variants.test.ts`.

## Launch parameters

Launch helpers read and write only the `app-` query names, and preview projection uses only the `app-preview-projection` channel, so a built app carries no other launch names. The panel adds the earlier names itself when it launches an app still built with the previous SDK. A launch from one app to another passes return context only when both are built with this runtime. Headset launches use `app-xr=enter`; a start URL installed from an earlier headset package does not enter XR by itself on a page built with this runtime, which shows its Enter XR button instead.
