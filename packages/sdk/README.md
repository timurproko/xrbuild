# @app/runtime

three.js on 3D displays with hand input.

Inside `app-host` on a stereo display your page is shown in 3D: the SDK renders an off-axis
view per eye from the viewer's tracked eye positions, and hands arrive from the host's input
provider. On a 2D display, and in an ordinary browser, the same code renders one view from a
nominal viewer position, so you can develop without the rig. Displays and inputs are host
plugins (see the [main README](../../README.md#plugins)); the SDK only sees what the host channel
reports.

`Hand.observations` optionally exposes copied 21-joint `confidence`, `supported` and `ageMs` arrays for geometry-only consumers. Null entries mean unknown; age is measured at the requested sample time from the last supported mapped capture, not dispatch or prediction time. Existing Hand constructors remain compatible. See [mesh protocol](../../docs/hand-mesh-protocol.md) for negotiated wire capabilities.

## Getting the SDK into an app

Apps use the standalone [runtime package](../runtime/README.md): `@app/runtime`, with optional `/react`, `/ui` and `/ui/react` entries. New projects contain a local `runtime/` dependency and need no core path or environment variable. Vite compiles the package's TypeScript source, including JSX for React consumers. Keep one instance of three.js and React using ordinary Vite deduplication.

Legacy `@xr-build/sdk`, `@xr-build/react` and `@xr-build/ui-kit` are deprecated core-only aliases. The panel still reads older projects without rewriting them. **Migrate app runtime** is deliberately conservative: it changes proven named runtime imports/exports, preserves local binding names with aliases, and handles only documented Vite source aliases. It never renames author properties, variables, persisted JSON schemas, selectors, filenames or arbitrary strings.

High-level app/mount/frame APIs from the legacy facades (including `mountXrbApp`, `createXrbApp` and `useXrbFrame`), namespace/default/side-effect imports, dynamic/CommonJS references and legacy globals require explicit author migration: import spelling alone cannot prove that their options, returned members and callbacks no longer rely on old adapters. Preflight scans all bounded author files, including unsupported source formats and lockfiles, for remaining removed-dependency/core references. Refusal lists file/line locations and leaves the app untouched. Remove or update stale references/lockfiles explicitly, then retry; run `pnpm install` afterwards to refresh the owning dependency lock.

The job records every actual source edit before writing. It creates `app.json` by copying the legacy manifest and **retains `xrb-project.json` unchanged**: even computed or nested filename readers keep working. These files are not synchronized. Update author references explicitly before retiring the legacy file, and account for both manifests when editing metadata until those readers are ported.

## Global Hands adjustments

Managed apps receive the workspace Hands profile automatically after a normal SDK-consuming rebuild; app code and acquisition plugins need no adjustment wiring. After the provider's existing calibration/rig correction and panel conversion, SDK ingress applies `p' = w + sizeFactor * (p - w) + offsetMm / 1000` about each hand's own original wrist, then runs existing filters/gestures, scene mapping, interaction and pointer. Optional native pinch/grab/palm positions transform too; vectors, scores and native gesture decisions do not. Identity returns the original frame untouched. Native pinch/grab policy and metre thresholds are unchanged; there is no second rig correction in core.

[Hands settings and bounds](../../docs/hands.md) describe storage and controls. Explicit Apply updates a running managed app through a run-bound ordered profile: geometry releases held interactions and resets filters; appearance-only changes retain them. SDK acknowledgement determines Applied, not a successful socket send. Deployment snapshots are frozen and never discover a panel or workspace; old packages/bundles require rebuilding. Appearance affects only standard SDK drawing, never where the hand touches. Custom canvas/mesh diagnostics remain app-owned; absent global overrides retain explicit constructor styles. `handVisual: false` still disables attachment only, not adjusted input or interaction.

## Optional React components (new)

[`@app/runtime/react`](../react/README.md) adds React 19 / Fiber 9 components through this runtime,
not through a competing Canvas. Its new mount API retains SDK rendering, projection, stereo, WebXR
and input ownership. Existing vanilla apps and imperative UI Kit imports still need no React dependency. UI Kit, Launcher and newly generated template apps now use the component layer with separate run/public entries; see [the template guide](../../templates/app/README.md) for build-time component reuse.

The new `app.onComponentFrame(callback)` subscription is for component integrations: after processed
hands are sampled, before interaction and drawing, with the SDK frame clock and current XRFrame.
It returns an unsubscribe function. The optional new low-level `runtime.componentPointer.add(object, handlers, options?)`
registers SDK-picked mesh handlers and returns an unregister function; the React guide documents its event types,
capture policy and optional historical camera-ray compatibility. Ordinary `app.setFrame` callbacks keep their existing pre-render
ordering. `app.isRunning` and `app.isDisposed` expose lifecycle state for safe attachment.

## Minimal app

```ts
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createApp, rendererOptions } from '@app/runtime';

const renderer = new THREE.WebGLRenderer(rendererOptions()); // no MSAA in 3D mode
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const app = createApp(renderer, {
  scene,
  camera: { position: [0, 0, 6], near: 0.05, far: 100 },
  autoStart: false,
});
// Managed apps attach hands and the cursor automatically; no provider-specific wiring.
new OrbitControls(app.camera, renderer.domElement);           // works with pinch-drag too
app.setFrame(() => { /* update app objects here */ });
app.start();                                                   // runtime owns resize and rendering
```

The core's `templates/app` is a complete React app using the same managed SDK runtime ("New project" copies it into the workspace). It exports `AppScene` separately from `main.tsx`; the imperative example above remains supported. Build or develop one without the panel from its folder:

```sh
pnpm install
pnpm dev
# or: pnpm build
```

## Live 2D camera mode

The panel's project-level **2D** control changes a managed app between Orthographic and Perspective without rebuilding.
Desktop hosts receive the mode over the host channel; panel `/preview/` pages receive a route-keyed loopback signal.
A launcher preview carries that preview-run route through opened apps and returns, so the same 2D control stays live as
one preview window navigates between apps. `createApp()` keeps one managed camera object while updating its
projection, so app-held camera references, pose,
clipping and framing remain valid. Orthographic is drawn directly in mono views; stereo displays and immersive WebXR
sessions always use perspective eye cameras for correct depth. Direct published WebXR routes default to Perspective.
A launcher uses the SDK's bounded `appLaunchUrl()` context so its destination retains mono projection and receives the
SDK-owned spatial return control without distribution-specific scripts. Closing the destination resumes the launcher
with the destination's current Perspective/Orthographic mode, including live changes made after launch. The standard
SDK cursor is shared by the launcher and managed apps. The runtime binds mouse hover/press/release automatically;
existing explicit `runtime.bindMouse()` calls are idempotent and listeners are removed on disposal.
`createApp()` also mounts the standard round `runtime.cursorObject`; no template-specific cursor setup is needed.
Set `runtime: { mouse: false }` to disable mouse binding and the cursor. Panel launches carry the selected Mouse input
through `runtime-mouse=0|1`, including launcher destinations and returns. Input selection applies on the next run;
it does not hot-swap native input providers. `pointer: false` separately disables hand-to-pointer emulation, not the mouse.
Component handlers still receive SDK-marked hand-pointer events when Mouse is disabled, without enabling Mouse
capture, cursor or unmarked native input. Stereo hand-pointer coordinates span the whole panel and use the
centre-viewer ray; native Mouse picking still selects an eye and its half of the canvas, except on a display whose
window shows the whole panel (`host.display.pointerSpansPanel`), where the mouse also spans the panel from the centre eye.

Settings → Apps → Cursor selects `auto` (default), `system`, `ring`, `ring-dot` or `arrow` for the next launch. The managed
`runtime-cursor` preference overrides `runtime: { cursor: ... }` and survives launcher navigation. Auto is the Arrow in 3D
on a display whose window shows the whole panel and System everywhere else, re-resolved on every view switch
(`effectiveCursorStyle`). System hides the scene cursor; Ring has no dot; Ring with hover dot adds its center only over
an enabled interaction target; Arrow is a procedurally drawn arrow parallel to the panel, its tip on the glass or 2 mm in
front of the target under it, pulsing on click and hidden after 2 s idle. Mouse disabled always wins. Scene cursors hide
the native/browser pointer in mono and stereo; disposal restores cursor styles.

Escape has one SDK owner and only returns an app with a validated launcher destination. Direct apps and Launcher
remain open in both fullscreen and windowed sessions; Escape never requests session closure. Use panel Stop or the
window's close action to quit. Repeated keydown does not trigger another action, and disposal removes the handler.
Ordinary browser tabs retain browser-controlled fullscreen behavior; scripts cannot guarantee fullscreen during navigation.

SDK navigation and UI Kit controls share one audio engine. `playUiSound`, `setUiSoundMuted`, `setUiSoundVolume`,
`UiSoundGlide`, and `uiSoundPitch` are the SDK API; the UI library retains its `play`, `setMuted`, `setVolume`, `Glide`
and `pitchOf` aliases. The return X uses the dialog-close sound alongside standard press/release feedback.

Without an explicit `camera.orthographicHeight`, the runtime matches the physical panel height in scene units, so
content on the glass plane keeps its screen size when switching projections. This works for camera-relative and
world mappings without copying another app's camera values. An explicit height remains an authored framing override.
Objects in front of or behind the glass still have the expected perspective-versus-orthographic depth differences.

Apps that call `createRuntime()` directly remain compatible, but keep owning their camera and therefore do not follow live
managed projection changes until they adopt `createApp()` or wire `runtime.onProjection()` to their own camera.

## What changes for an existing app

1. **Managed app (recommended)**: use `createApp()` for imperative apps, or `mountApp()` from the React bridge, so the SDK owns projection, resize and frame rendering.
2. **Legacy render call**: replace `renderer.render(scene, camera)` with `runtime.render(scene, camera)`.
3. **Canvas size and aspect**: let `runtime.setSize()` size the canvas. Use `runtime.viewSize()`
   (one eye) for the camera aspect and for layout math. Browser canvases preserve the configured display aspect and
   cover the viewport, cropping centred excess instead of stretching; in 3D mode the canvas is two eyes wide.
4. **Picking**: compute normalized device coordinates from the canvas rectangle, as most
   three.js code already does: `(clientX - rect.left) / rect.width`. Mouse and hand events
   both follow that rule, in 2D and in 3D mode.
5. **HTML overlays**: in 3D mode DOM elements are seen by one eye only. Hide them in
   `runtime.stereo` mode or draw them in WebGL.

## How the panel maps into your scene

The physical panel is a window into the scene. By default (`mapping: { mode: 'camera' }`)
it hangs in front of your camera:

- the nominal viewer (0.6 m in front of the panel) sits exactly at the camera;
- content at `focusDistance` scene units from the camera appears on the glass,
  nearer content pops out, farther content goes into the display. The default
  focus distance is the camera's distance from the scene origin, which suits orbit-style apps.

For a fixed placement use `{ mode: 'world', center, scale, quaternion }`
(`scale` = scene units per metre).

## Hands

### One provider-independent app API

Enable **Hand** in the app's Input settings; choose its source once in **Hands**. Apps use the same
`runtime.currentHands`, `runtime.sceneHands`, gesture events, `runtime.interaction` targets and standard drawing for native,
WebXR and synthetic sources. App code never names, detects or branches on a concrete hand provider, and needs
no changes when the source is switched. Providers may supply native pinch/grab/palm; the SDK derives missing
gestures and scene-space palm data from the skeleton through this same API.

`createApp()` attaches the hand visual automatically, including fresh projects; `handVisual: false` opts out
of drawing only, not input or interaction. Existing explicit attachment is harmless but unnecessary. The lower-level
`createRuntime()` has no scene and therefore still leaves scene attachment to its caller. Hand visibility follows data;
enabling Hand does not invent application-specific interaction targets for arbitrary meshes.

Managed applications select logical Hand; the panel's core **Hands** page owns one workspace-wide source choice.
Old concrete provider input names simply mean Hand. No provider acquisition/filtering/calibration code changes:
“raw” is the provider's result as published, including any native pinch/grab/palm capabilities. Missing/failed
sources are visible and never silently replaced. Input/source changes apply on the next launch.

Native/dev launch context and checked package/publication snapshots supply bounded `off/native/webxr` source policy.
WebXR frames cannot bypass managed Hand-off policy or add a second source to native input. Browser preview with
a native-only selected source reports incompatibility; this release builds no native-to-browser bridge. Standalone
SDK use without managed context keeps its normal host/WebXR defaults. Launcher context carries source policy
without changing return-URL trust. Local native Launcher destinations (including nested returns and dev runs)
retain the active host's captured source, while destinations without Hand still suppress frames. The native
execution marker is limited to the owning panel's local previews; published output keeps its checked browser
policy. Normal SDK-consuming rebuilds are needed to acquire this SDK logic.

Both ingress paths pass canonical frames through `hand-source.ts`'s shared adjustment transform before
`HandInput` filtering/gestures; its default is exact identity. Source/session disposal releases retired hands and
pointer presses without waiting through dropout grace. Binary HANDS v1/v2 and recording layouts remain unchanged.

Panel-managed desktop runs may select one optional [mesh sidecar](../../docs/hand-mesh-plugins.md). The SDK
sends copies of the final sampled pose asynchronously and standard hand drawing displays fresh validated geometry
using the same panel mapping and global bone colour, with opaque single-sided lit skin independent of skeleton opacity. No app changes or provider-specific branches are
needed. Mesh readiness/failure/latency never changes joints, gestures, pointer or interaction. A late result uses
only a still-fresh prior mesh, otherwise the skeleton; no-hand frames invalidate mesh immediately, independently
of skeleton grace. `handVisual:false` suppresses both standard drawings without disabling input. Mesh buffers
are disposed on replacement/stop. Preview, publication and unmanaged runs remain skeleton-only. Hosted offline
Hand packages use their frozen mesh runtime and create a package-local endpoint; no mesh credential is portable.
Rebuild the host and app SDK bundles to use this optional desktop path.

Between processor replies, the shared mesh visual re-anchors immutable source geometry to the current sampled wrist position and orientation every render. The standard app, Hands and hosted-package client holds each last validated surface throughout the sampled skeleton's visible lifetime, including coasting, missing/late results and transient failed exchanges. Weak palm support holds its last valid rotation while current finite wrist translation continues. `MESH_RETENTION_POLICY` retains the 500-ms result-admission/fresh-evidence bound and 20-mm diagnostic residual threshold; historical recovery/grace constants no longer hide skin. Standard clients send their age allowance explicitly to both gateways, and legacy age limits still constrain result admission. Original source age is never refreshed by dispatch, receipt or rendering. Real sampled loss or identity/session/settings replacement retires affected geometry and late replies without resetting a healthy companion. Retained visual availability is separate from fresh-fit generation evidence. See [policy, measurements and limitations](../../docs/hand-mesh-motion.md); rigid compensation does not update finger articulation or establish real anatomical quality.

Mesh on/off is the post-processing selection, independent of skeleton Joints/Bones switches. Neither automatically hides the other. The v2 SDK fences geometry/topology on settings-generation changes and exposes `runtime.handMeshState` separately from `runtime.handMeshStatus`: saved/requested, processor-applied and drawing generations are distinct. Preparing/repreparing uses the skeleton with the person's existing appearance choices and never resets a held interaction. Legacy peers negotiate only their supported contract.

- `runtime.currentHands`: tracked hands for this frame, smoothed (One Euro filter) and predicted to
  display time. Keypoints are in panel metres, in the common 21-point hand landmark order (`KP.INDEX_TIP` = 8, ...).
  Each hand also has `tip`, `pinchPoint`, `pinching`, `pinchStrength` (0 open .. 1 pinched, for
  feedback before the pinch registers) and `grabbing`.
- `runtime.sceneHands`: the same hands in scene space: `points` (21 keypoints), `tip`, `pinchPoint`
  and `palm` (`position`, `quaternion` with Y = palm normal). Use these instead of converting
  keypoints yourself; `runtime.toScene(point)` converts any other panel point.
- Short tracking dropouts (< 400 ms) are bridged; a hand reported `lost` is really gone.
- `runtime.on((e) => ...)` receives `appear`, `lost`, `pinchstart`, `pinchend`, `grabstart`, `grabend`.
- Pinch = thumb-index distance below 27.5 mm for 2 tracking frames, released above 32.5 mm for
  2 frames. A provider's own pinch flag (often slower, e.g. a 3/5-frame debounce) is only used with
  `nativePinch: true` and only when the provider declares pinch.
- Grab = the provider's grab when it declares one; otherwise a fist from the keypoints: the four
  fingertips' mean distance to the palm centre below 0.45 hand lengths (wrist to middle knuckle) for
  2 frames, released above 0.55 (`fingerCurl(keypoints)` gives the value).
- Any input works the same: the host says per frame what the provider tracks natively
  (`runtime.handCapabilities`: `pinch`, `grab`, `palm`) and the SDK fills in the rest. A hand counts
  when at least half of its keypoint scores are above zero (`isValidHand`).

### Hand signal tuning

The defaults (`DEFAULT_HAND_INPUT`) are set by replaying rig recordings, not by feel:
`node test/tune.ts [file.hands ...]` in `packages/sdk` prints fingertip error at display time,
still-hand jitter, stop overshoot and pinch timing for a grid of settings, and
`test/hand-signal.test.ts` fails when the defaults miss the limits (7 mm RMS error, < 1 mm still
jitter, 5 mm overshoot, pinch within 2 frames). Record new sessions with the host's
`--record-hands=<file.hands>` (from the control panel: `"host": { "recordHands": "out/session.hands" }`
in the project's `app.json`) and add them to `test/data/`.

| `hands` option | default | |
|---|---|---|
| `smoothing` | `{ minCutoff: 1.5, beta: 40, dCutoff: 3 }` | One Euro in metres; `false` = off |
| `prediction`, `maxPredictionMs`, `maxPredictionCeilingMs` | `true`, `50`, `150` | show the hand between tracker poses. The look-ahead keeps its speed until the next pose is half a tracker interval overdue (measured capture-to-arrival delay plus 1.5 intervals, at least `maxPredictionMs`), then fades out over one interval; the limit is at most `maxPredictionCeilingMs`. All three move later by the display lead beyond 8 ms |
| `gaps` | `'predict'` | `'predict'`: extrapolate the newest pose, and move the drawn hand to each new pose's look-ahead over one tracker interval (three at tracking 50 fps and above) instead of at once; `'interpolate'`: draw the hand one tracker interval late, blended between the last two poses |
| `predictionVelocity` | `'window'` | newest raw motion, cut on stops; `'filter'` = One Euro derivative |
| `rigid` | `true` | filter and predict the palm as one rigid frame and the joints relative to it, so the skeleton keeps its shape on fast moves (needs `'window'` velocity); `false` = each coordinate on its own |
| `velocityCutoffHz`, `predictionMinSpeed` | `8`, `0.05` | prediction velocity filter; no prediction below 5 cm/s, full above 10 |
| `pinchEnterM`, `pinchExitM` | `0.0275`, `0.0325` | pinch hysteresis |
| `pinchEnterMs`, `pinchExitMs` | `8`, `8` | time (ms) the distance stays past a threshold, counted from the first tracking pose past it, so it is the same at any tracking fps |
| `nativePinch` | `false` | also count the provider's pinch flag (when declared) |
| `grabEnterCurl`, `grabExitCurl` | `0.45`, `0.55` | keypoint grab hysteresis, in hand lengths (provisional: the rig recordings have no fists yet) |
| `grabEnterMs`, `grabExitMs` | `8`, `8` | time (ms) the curl stays past a threshold, as for the pinch |
| `nativeGrab` | `true` | use the provider's grab when it declares one |
| `graceMs` | `400` | dropout bridging (a tracker may need ~200 ms to re-acquire after one empty frame) |

To get the behaviour before this tuning back:
`hands: { smoothing: { minCutoff: 1.5, beta: 4, dCutoff: 1 }, predictionVelocity: 'filter', pinchEnterMs: 28, pinchExitMs: 60, nativePinch: true }`.

### Hand interaction core

`runtime.interaction` is the shared arbiter every app uses instead of its own hand code. Register targets in the
frame of a scene object, with sizes in **metres of the panel** (they feel the same in any mapping or scale):

```ts
import { PokeTarget, PinchTarget, GrabTarget, VolumeTarget } from '@app/runtime';
const button = runtime.interaction.add(new PokeTarget(mesh, { inside: (x, y) => Math.hypot(x, y) < 0.02, top: 0.012, travel: 0.009 }));
button.on((e) => { if (e.type === 'start') click(); });     // start | move | end, e.local in metres, e.depth for pokes
const handle = runtime.interaction.add(new PinchTarget(sliderHandle, { radius: 0.05 }));
handle.on((e) => { if (e.type === 'move') setValue(e.local.x); });
runtime.bindMouse();   // the same targets with the mouse (hover, press, drag, release)
scene.add(runtime.cursorObject);   // on a 3D display the OS pointer is not in the 3D picture: a ring shows where the mouse lands
```

- Kinds: **poke** (a fingertip pushes a surface along +z: `top` is the rest surface's local z, `travel` how far it
  goes in; press at 60 % of the travel, release below 30 %), **pinch** (a pinch starting within `radius` takes it and
  moves it until the pinch ends), **grab** (pinch or fist, follows the hand), **volume** (keypoints inside a sphere;
  engages at 6, releases at 4).
- One target per hand: the nearest qualifying target gets hover and the engage. A taken target keeps its hand until a
  deliberate release (retract, pinch end, fist open) or the hand is lost past the grace period; drifting out of the
  outline, tracking noise and short dropouts (coasting) do not release. A poke must arrive from the front.
- `target.state`: `hovering`, `proximity` (0 at the hover distance .. 1 at the surface), `cursor` (local metres of the
  hovering fingertip / pinch point), `held`, `depth`, `holder`, `mouseOver`. `target.enabled = false` drops its capture.
- Tuning: `DEFAULT_TUNING` (hover 5 cm, poke margin 1 cm, pinch / grab radius 5 cm, ...) overridden for the app with
  `createRuntime(renderer, { interaction: { tuning: { pinchRadius: 0.06 } } })` or per target with `target.tuning`.
- **Pointer emulation** (on by default): the index fingertip points at the spot on the glass
  behind it from the viewer's position; pinch = button down, release = up + click, pinch and
  move = drag. Events are `pointer*` and `mouse*` with `pointerId 1`, so OrbitControls and
  mouse handlers work unchanged. Disable with `createRuntime(renderer, { pointer: false })`.
- `runtime.handStatus`: the input provider's status from the host (`starting`, `running`, `needs-setup`,
  `device-missing`, `failed`; hosts before the plugin architecture said `not-calibrated` and `camera-missing`).
- `runtime.handCapabilities`: what the provider tracks natively, from its newest frame.

## Close button

An app can show a close X in the top-right corner of its view: the launcher return X's look and feedback (hover, press,
the dialog-close sound), drawn in the scene so it shows in both eyes in 3D and answers the mouse, hand pokes and rays.
Pressing it fades the view to the cover, then asks the host to close: the host process ends cleanly, so a station agent
starts the app again. It is off by default and turns on in three ways, the first that is set winning:

1. the app's **Debug > Close button** switch in the panel, passed to a run as `app-close-button=1|0`;
2. the same setting saved in the app (`"closeButton": true` or `false` in its project file), which a package stamps into
   its page (`__APP_SHELL__`), or, when the package opens the published app (Embed off), adds to that address as
   `app-close-button`, so a station build ships with the X on;
3. the app's own `runtime: { closeButton: true }`.

It shows only where closing works: a fullscreen app in the native host (a desktop run or a station build). A browser page
cannot close its own tab and a windowed desktop run keeps its window's close button, so neither shows the X. A launcher
destination keeps its return X in that corner instead.

## Station parameters

Under a station platform (a platform plugin), the app gets the parameters the station
configured it with:

```ts
runtime.platform.name;                       // the platform plugin's name, or '' standalone and in a browser
runtime.platform.params.language;            // as the station sends them
runtime.onPlatform((p) => applySettings(p.params));   // the station can configure again while the app runs
```

## Options

| option | default | |
|---|---|---|
| `mapping` | `{ mode: 'camera' }` | panel to scene mapping |
| `resolutionScale` | `1` | per-eye render resolution multiplier |
| `pointer` | `true` | hands as pointer events |
| `hands` | | smoothing, prediction, grace, pinch and grab thresholds |
| `displayLatencyMs` | `8` | delay from a frame's hand sample to the panel lighting up, used for hand and eye prediction where the host measures none (a browser or an older host); a host that measures its display delay replaces it ([display lead](../../docs/debug.md#display-lead)) |
| `xr` | | WebXR headset: `mode`, `button`, `passthroughBackground`, `panel` (see below) |
| `closeButton` | `false` | the optional close X (see Close button) |

## WebXR headsets

The same build runs on a standalone headset with hand tracking, in its browser engine, without the host. When
the page runs without a host and the browser offers an immersive WebXR session, the SDK shows an Enter
button (`xr: { button: false }` hides it; call `runtime.enterXR()` from your own gesture instead).

- **Frames.** A page's own `requestAnimationFrame` stops in a session: drive frames with
  `runtime.setAnimationLoop(fn)`, which uses the browser's frames, or the headset's while a session runs. The SDK
  warns in the console when a session shows nothing.
- **Virtual panel.** When the session starts, a virtual panel is placed 0.45 m in front of the user and
  0.15 m below their eyes, upright and facing them (default size: the nominal display's, about
  0.60 x 0.34 m). Your `mapping` puts it into the scene exactly as it does a physical panel, so scene units
  per metre and the controls' physical sizes are unchanged. Scene geometry is clipped at the same four panel edges,
  so the headset crops like the browser frame instead of revealing or stretching extra content. `xr.panel` sets
  `widthM`, `heightM`, `distanceM` and `dropM`; `runtime.recenter()` (and the headset's own recentre) places it in front of the user again.
- **Hands.** The headset's 25 hand joints become the SDK's 21 keypoints (finger metacarpals are dropped) in the
  panel frame: `runtime.on`, `sceneHands`, the interaction core, the UI kit and pointer emulation work as on a
  3D display. Pinch and grab come from the keypoints; prediction is off (the headset predicts already).
- **Passthrough.** `immersive-ar` is used when offered, else `immersive-vr` (`xr.mode` picks one). In
  passthrough the scene background is hidden while drawing so the room shows through
  (`passthroughBackground: false` keeps it).
- **Installed apps.** An app installed as an immersive headset app has no page to tap: with `?runtime-xr=enter` in
  its address (a headset packager puts it in the app's start address) or `xr: { autoEnter: true }`, the SDK
  enters the session as soon as it is available. It also enters when the browser grants a session after a
  navigation from one (`sessiongranted`).

```ts
const runtime = createRuntime(renderer, { xr: { panel: { distanceM: 0.5 } } });
runtime.onView((v) => console.log(v.stereo ? 'in the headset' : 'on the page'));
// runtime.presenting: a session runs; runtime.exitXR() ends it
```

In the control panel set the project's Target to "WebXR headset": Build package then uses a packager for
headsets (a workspace plugin), and "Open in browser" previews the build.

## Performance

The SDK draws nothing over your app. Once per second it reports the page's fps, median frame
time, camera-to-page hand latency and eye resolution to the host (`runtime.performance()` returns
the same values). The developer control panel shows them while the app runs, and the host logs
the fps every 10 s.

## App debug topics

Apps publish data, not UI: the [Debug module](../../docs/debug.md) draws the cards. Declare an app-unique
`app.*` topic once, then publish values while it is watched:

```ts
runtime.debug.declare('app.example.counters', {
  title: 'Counters', group: 'Game', kind: 'metrics',
  fields: [{ key: 'score', label: 'Score' }],
});
runtime.debug.publish('app.example.counters', { score: 42 });
```

`declare(topic, declaration)` and `publish(topic, values)` throw `TypeError` for invalid input, a namespace
outside `app.*`, an undeclared topic, or a payload over 16 KiB. Kinds are `metrics`, `record`, `images`;
values are finite numbers, strings up to 200 characters or `null`. Declarations require a title (1–80
characters), group (1–40), and up to 32 fields (`key`, optional `label`, `unit`, `good`, `warn`, `max`).
Topic names are lower-case, at most 64 characters, with dot-separated alphanumeric/dash/underscore segments.
Use an app-unique prefix such as `app.example.*` so different apps' preset cards cannot collide.

Declarations survive channel reconnects. `publish` returns `false` without a host, while disconnected, or
when nobody watches the topic; it sends no values in those cases. To avoid expensive sampling, check
`runtime.channel?.debugWatched.has('app.example.counters')` before computing them. The Debug library groups
app topics a preset holds under App; the list does not change while an app runs. Presets can keep topics from another app; those cards remain
unavailable until that app publishes them again. Browser-only apps have the same API but no host transport.

## App icon

Contract: every app answers the icon view. With `?runtime-icon=<size>` in the URL the app shows
only its icon subject, square, on a transparent background. That one PNG becomes the package
thumbnail and the window/taskbar icon (`icon.png`, saved by the control panel's icon studio,
`app-host --render-icon=<out.png>` or `app-icon render`).

Apps built on `createRuntime()` follow it with no code: in icon mode `runtime.render(scene, camera)`
draws a square frame without the scene background, fog and hands, `runtime.viewSize()` is the
square (so your camera aspect is 1), the icon studio gets answered (live view, Take, pause),
and the host is told the frame is ready after `icon.readyMs` (default 1 s).

Custom framing is optional: check `runtime.icon` (or `iconRender()`) and move the camera or hide
objects. If the icon needs loading first, pass `icon: { autoReady: false }` and call
`iconReady()` yourself. An app may also answer the studio itself with `serveIconCapture()`
(the last one on the page wins).

```js
const runtime = createRuntime(renderer, { icon: { autoReady: false } });
if (runtime.icon) { /* hide the UI, frame the subject */ }
// ...after the icon frame is rendered and textures are loaded:
if (runtime.icon) iconReady();
```

Pages without the SDK (plain test pages) have no live icon view; the studio offers to use a
PNG file instead.

### 3D icon

An app can define its icon as a 3D object: `src/icon.js` default-exports `createIcon()`, which returns a
three.js object (it may animate itself with `object.userData.update(seconds)`). Pass it to `createRuntime()` and the
icon view draws only that object, fitted, through an orthographic camera looking straight at it, so the PNG icon
is a flat render of it. The app's build also emits it as `icon.js` next to `index.html` (a second Vite entry, see
`templates/app/vite.config.js`), so a launcher can show the same object in 3D:

```js
import createIcon from './icon.js';
const runtime = createRuntime(renderer, { icon: { create: createIcon } });

// in a launcher: the fitted object, or null (show the PNG instead)
const icon = await loadAppIcon('/apps/globe/', 0.05);
if (icon) card.add(icon);
```

## Tests

```
pnpm --filter @app/runtime test
```

Includes a jitter test on a hand recording from the dev rig (`test/data/*.hands`).
