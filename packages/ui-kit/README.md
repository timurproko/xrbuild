# @app/runtime/ui

Basic hand-operated controls for three.js apps on 3D displays: button (pill and
round), switch, segmented control, slider and stepped slider, dial, trackball and text label.
Every control is a `THREE.Group` with a title and a status line, sized in metres (one scene unit =
one metre with the UI Kit's world mapping; any other mapping works, the SDK core converts).

```ts
import { createRuntime } from '@app/runtime';
import { Button, Slider } from '@app/runtime/ui';

const runtime = createRuntime(renderer, { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false });
const button = new Button({ title: 'Button', shape: 'pill', text: 'Press' });
const slider = new Slider({ title: 'Slider', value: 0.5, length: 0.13 });
scene.add(button, slider);
for (const c of [button, slider]) c.attach(runtime.interaction);   // hands through the SDK's interaction core
runtime.bindMouse();                                               // the same controls with the mouse
scene.add(runtime.cursorObject);                                   // where the mouse points, visible on a 3D display

button.on('click', (e) => console.log(e.source));   // 'hand' | 'mouse' | 'controller' | 'hand-ray'
slider.on('change', (e) => console.log(e.value));

function animate(now) {
  for (const c of controls) c.update(dt);
  runtime.render(scene, camera);
}
```

## React components (optional)

Import `@app/runtime/ui/react` inside an SDK-hosted `mountApp` tree. The root entry still exports the imperative classes and does not import React.

```tsx
import { Button, Slider, Board } from '@app/runtime/ui/react';

export function Controls() {
  return <Board width={0.597} height={0.336}>
    <Button title="Button" shape="pill" text="Press" onClick={event => console.log(event.source)} />
    <Slider title="Slider" value={0.5} position={[0, -0.1, 0]} onChange={event => console.log(event.value)} />
  </Board>;
}
```

The optional entry exports Board, Button, Switch, Segmented, Slider, Dial, Trackball, Dialog, Label, Icon, GlassEdge, GuideBar and GlassCard (and the gesture icons). Existing control options become props; Switch uses `initialOn`, Segmented uses `initialIndex`, Label uses `text`, and Trackball requires `radius`. Construction options (including initial slider value) remain stable for a mounted instance: use a React key to deliberately construct a replacement. Theme selection is mutable and never requires a key. Transforms, visibility, enabled state, callbacks, text/icon content, Trackball `axis`, Dialog `open` and GuideBar `label`/`text`/`icon`/`detail`/`progress`/`shown` update in place. `ref` exposes the existing object; `configure` is a construction-only callback. `compact` hides a control's title/status. `titleOffset` (metres below the centre; imperatively `setTitleOffset`) moves the title and status so controls of different sizes in a row share one title line. Dialog `interactive={false}` draws a visual-only sheet with no blocker/Close registrations; `closeButtonVisible={false}` hides and disables Close.

Adapters attach existing SDK targets, never duplicate their mesh events. They update once per SDK frame with delta capped at 0.1 seconds, including stereo; Dialog alone updates its internal Close button. Callback changes retain object identity/capture. Unmount removes subscriptions/capture and disposes construction-owned geometry, materials and textures, not consumer-added children or the SDK renderer. Theme visuals remain separate from input behavior; no settings registry or persistence is included.

These are subpath entries of the standalone `@app/runtime` dependency, with no core source aliases. Deduplicate `three`, `react`, `react-dom` and `@react-three/fiber`; use the React bridge's pinned versions and JSX tooling. The previous `@xr-build/ui-kit` package is a deprecated core alias. Run `pnpm --filter @xr-build/ui-kit test:react` for its compatibility component fixtures.

Imperative callers retain chainable `on`; `off(type, handler)` selectively removes one listener, and `subscribe(type, handler)` returns an idempotent unsubscribe function. `detach()` is reversible; `dispose()` is final and idempotent. Only construction-owned resources are disposed.

## Visual theme contract

`defaultTheme` is the current authored look, unchanged. Omitting a theme preserves existing constructors, helper exports, control bounds and React-free imperative imports. `resolveUiKitTheme` accepts a built-in ID or a complete immutable `UiKitTheme` definition; unknown IDs and missing visual roles fail before retiring live graphics.

A theme supplies every `visualRoles` entry through geometry/material recipes, plus state colours, typography and icon stroke defaults. Roles include all controls, Board, text/icons, glass edges, feedback cues and dynamic Slider fill. Factories receive readonly visual dimensions and geometry-local orientation, never targets or interaction tuning. The same material class is required for each role so existing animation handles remain compatible. Independently styled roles have separate stable material handles, even when their reference appearance used a shared material. Reusable material handles stay live; temporary material copies and replaced geometry are disposed. Factories must not allocate textures or untracked resources, register input or start work; return only the owned geometry/material being requested.

Visuals must fit the original footprint, text allocation and contact plane. Target bounds, poke depth/travel, pinch positions, volume radius, state, animation timing, sounds and layout are not theme options. Explicit consumer options remain authoritative. Board is also available imperatively, with the same options and owned/borrowed-map rules as its React adapter.

### Built-in styles

Settings lists the styles as **Default** (id `accent`), **Classic** (id `default`), **Glass** and **Hardware**. Ids are stable, so a saved choice keeps its look; the UI Kit and Launcher apps default to `accent`. In code, omitting a theme still gives the `default` (Classic) look.

`default` retains the original rounded controls. `accent` builds every control around one accent colour: solid accent
bodies with soft filleted edges and a satin finish, white text and icons on them (the theme's optional `onCap` ink),
and a slider that fills inside its dark channel with a half-accent, half-white fill:

| Elements | Accent mesh treatment |
| --- | --- |
| Board, pill Button, Segmented | Filleted slabs; pill Buttons as solid accent capsules without wells; Segmented as capsule keys in a capsule tray, neutral until selected, then solid accent (the theme's optional `selected` colour) |
| Round Button, Dial | Solid accent pucks with a quarter-round fillet into the face, without wells; the dial knob matches the round Button's size and its value dots sit further out |
| Switch | A capsule track like the pill Button with an accent puck thumb that fills it |
| Continuous/stepped Slider | Dark filleted channel filled inside with a half-accent fill, upright accent capsule thumb with one white line the size of the dial's pointer |
| Trackball | The faceted open sample head from the three.js examples (MIT, notice in `src/sample-head.ts`) as its model; its own dot shell shows while it turns |
| Dialog and GlassEdge | A solid dark satin panel with a faint accent tint instead of frosted glass; no glass highlight edge |
| Label, Icon, touch cues | Fixed text metrics; text and icons on control bodies take the `onCap` ink |

A saved `chamfer` choice, the style Accent replaced, resolves to `accent`. `accentThemeFor('#ff6a3d')` builds the same Accent style around another accent colour (one cached definition per colour; its id stays `accent`): bodies and the selected key take the colour, hover and press a lighter tint of it, and the slider fill a half-white blend.

`glass` is visionOS-like frosted glass: control bodies transmit and blur what is behind them, reduce its colour, and
carry a bright silhouette edge and a soft contact shadow; it reads best over a scene or window with something behind it.

| Elements | Glass treatment |
| --- | --- |
| Buttons, Dial | Clear glass a little lighter than the space behind, bright edge, soft shadow under it |
| Switch, Sliders, Segmented | One recessed dark channel style (a thin plate): white knobs concentric with the channel ends, a light slider fill that hides behind the knob at zero; tabs show only the selected key as a soft highlight |
| Board, Dialog | Frosted window and sheet with a lit edge |
| Disabled | Dims, loses its edge light and most of its colour |

Frost: the glass panels (Board, Dialog, GlassCard) blur what is behind them strongly enough that text on them reads on
a busy, bright scene. `frost: 'light' | 'regular' | 'strong'` on each of them, or `setDefaultFrost(level)` for every
panel that does not choose (call it before building the UI), sets how much: light lets shapes read, regular (default)
leaves soft colour and shapes, strong mostly colour, with a touch more tint behind text (`PANEL_FROST` holds the values).
The glass uses ior 1.5, because three.js blurs transmitted light by roughness x clamp(2 ior - 2, 0, 1), so this is the
first ior at which the full roughness blurs. Themes without glass panels ignore it.

The Glass slider channel is as tall as the switch (27 mm); its rounded ends run up to 7.5 mm past the slider's original
track at each end, the one place a built-in style leaves the reference footprint.

`hardware` is real panel hardware: dark machined housings with cyan lights built in (`led()` in `src/theme-shaders.ts`).
Lights follow the colours the controls already animate, so state shows as light:

| Elements | Hardware treatment |
| --- | --- |
| Pill and round Button | Dark square keys with small rounded corners in a bezel with a lit outline |
| Switch | A housing with a block thumb and a light strip along its lower edge, lit when on |
| Segmented | Keys with a light strip along their lower edge, lit when selected |
| Dial | A knob with a light pointer and radial ticks lit up to the value |
| Sliders | A bare rail on standoffs, a lit fill and a block thumb with a light slot the dial pointer's size |

Every style covers every variant and state, including Dialog's Close button. They have identical targets, contact depths, animation timing, sounds and event semantics. Typography keeps the same allocation so apps never reflow; explicit text/icon/material options override theme defaults. In every style a disabled control's lights go out with its disabled look, and round Button icons are stroked as wide as that style's dial pointer.

Themes may attach a shader hook to a recipe material (`rim`, `led`, `softShadow`, `highlight` in `src/theme-shaders.ts`); the hook travels with the recipe when the theme switches. Control materials are physical materials, so a recipe can turn on transmission or clearcoat without changing the material class.

### Selecting and switching a theme

```tsx
import { UiKitThemeProvider, Button } from '@app/runtime/ui/react';

<UiKitThemeProvider theme="accent">
  <Button title="Action" shape="pill" text="Press" />
  <Button theme="default" title="Reference" shape="round" text="+" />
</UiKitThemeProvider>
```

Resolution is a control's explicit `theme`, nearest explicit provider, inherited provider value, app `defaultTheme` fallback, then library Default. `useUiKitTheme()` exposes the resolved definition. Removing an override restores inheritance; separate providers do not share mutable style. A provider's `defaultTheme` never masks an inherited choice.

Imperative callers use `new Button({ title: 'Action', shape: 'pill', text: 'Press', theme: 'accent' })` and `button.setTheme('default')`. Positional constructors accept trailing theme options: `new Switch('Switch', false, { theme: 'accent' })`, `new Dial('Dial', { theme: 'accent' })`, `new Trackball('Trackball', 0.056, { theme: 'accent' })`; Segmented accepts `theme` in its existing behavior options. Board, Dialog, Label, Icon and GlassEdge also accept `theme` and `setTheme`.

Provider/prop updates retain the control, targets, held press/pinch/grab, current values, animation phase, dialog state and trackball rotation. Dialog synchronizes `open` when that prop changes, not on unrelated theme/callback renders. Switching stages replacement geometry/material recipes before retiring old geometry, reuses compatible animated material handles, refreshes current colours without advancing a frame and disposes temporary materials. Failed staging keeps the previous style live. Static `transparent`/`opacity` values belong to the theme unless explicitly overridden by constructor material options or later consumer edits. Use `setVisualComposition(root, { transparent: true })` for explicit composition intent even when the current value is already true; Launcher content and Dialog Close use this path. Only declared animated channels (touch/shell/ring opacity and glass-edge uniforms) retain their live phase instead of recipe defaults. Disabled controls reapply their existing fade without advancing time. Final teardown releases only owned resources; borrowed maps and caller-added children survive. Do not retain or mutate a theme-owned mesh expecting its geometry to survive a style change; customize stable control hosts or supply explicit supported options. `configure` remains construction-only and is not rerun by theming.

## Controls and events

| control | hands | events (`detail`) |
|---|---|---|
| `Button` | poke (fingertip pushes the cap, click at 60 % of the travel, release below 30 %); round buttons take a Lucide icon (`icon: ArrowRight` from `lucide`, `iconStroke` for weight) | `click` `{ source }`, `release` `{ source }` |
| `Switch` | poke anywhere on it | `change` `{ on, source }` |
| `Segmented` | poke a segment | `change` `{ index, value, source }` |
| `Slider` | touch-drag the handle, pinch near it, or poke the track to jump | `grab` `{ mode: 'touch' \| 'pinch' \| 'mouse' \| 'controller' \| 'hand-ray' }`, `change` `{ value, step, source }`, `release` `{ mode }` |
| `Dial` | pinch at the knob and circle | `grab` `{ mode }`, `change` `{ value, source }`, `release` |
| `Trackball` | reach into the sphere and move; mouse arcball | `grab` / `release` `{ mode: 'hand' }`, `rotate` `{ axis, total }` |
| `Dialog` | frosted-glass sheet lifted toward the viewer (`lift`, default 7 cm) with a heading, text and a Close button; `open()` / `close()` | `open` / `close` `{ source }` |
| `GuideBar` | the instruction bar: a pill of the Board's frosted glass, 4 cm tall and wide enough for a centred instruction (default minimum 24 cm), docked by the app at the bottom centre of its stage, lifted 2 cm; poke the kit's round Next (28 mm) or chevron (22 mm) button, or the bar itself to open the detail; optional eyebrow (`label`); `show()` / `hide()`, `setContent({ label, text, icon, detail })`, `setProgress(0..1 \| null)`, `toggle()`; `progressStyle` `'edge'` \| `'ring'` \| `'wash'`, `frost`, `completeHold` (seconds) | `next` `{ source }`, `change` `{ expanded, source }`, `open` / `close`, `complete` |
| `GlassCard` | a frosted content block (title, body wrapped to the card, up to three pill actions, the last one primary at the right); `setText(text)` | `action` `{ index, text, source }` |
| `Label` | - | - |

`new Segmented('', ['Full', 'X', 'Y', 'Z'], 0, { latchSelected: false })` gives the showcase momentary caps:
they press under hand/mouse input and spring back after release while the selected mode stays highlighted.
Selecting the same axis again keeps that axis; only Full restores full rotation. Default controls retain latched caps.

Separately, `new Segmented('', ['Full', 'X', 'Y', 'Z'], 0, { reselectIndex: 0 })` opts into user re-selection:
activating the selected X/Y/Z goes back to Full. Full/Full is a no-op. Default controls retain radio behavior;
programmatic `select(index)` remains idempotent, and each effective user change emits once with its hand/mouse source.

### Guide bar and glass card

`GuideBar` is the one place an app tells the user what to do next: a slim pill of the same frosted, tinted glass as the
Board and the Dialog (the theme's `board` role and frost, `frost.ts`), 4 cm tall with a default minimum width of 24 cm.
From left to right: a gesture icon in the theme's ink, an optional small tracked uppercase eyebrow
(`label`, in a contrasting shade of the accent) over the instruction line (`text`, semibold, about 1.6 times the eyebrow's size:
`GUIDE_TYPE`), then the optional chevron (opens `detail` in a matching glass sheet above the bar, wrapped to its width)
and the optional Next (`next: true`); both are the kit's round Buttons, with their press feedback. Without a `label` the
sentence stands alone on the bar's axis: `{ text: 'Sweep your hand to clear the molecules' }`. `width` is a minimum
in metres. A longer instruction widens both ends equally to keep a 6 mm gap from the gesture and controls. The bar
retains that width on shorter steps and scales the type only at the 60 cm growth limit. A new instruction crossfades;
`show()` / `hide()` rise and fade the bar in and out (no scaling), and a hidden bar takes no input. Every part is a
three.js object, so both eyes of a 3D display draw it.

`progress` (0..1) eases toward its value; `null` removes it. The default `progressStyle: 'edge'` centres the type and
3.6 mm capsule as one block at the midpoint of the **whole bar**, regardless of the gesture or buttons. The track is centred under
the instruction at half its displayed width (at least 18 mm when space permits). The rounded accent fill has a subtle tonal finish and no glow. `'ring'` fills clockwise around
the icon; `'wash'` fills from the left behind the text.

**Completion now dismisses the bar.** Once the fill reaches 100%, the hand or line icon crossfades to a check in
200 ms. A model hand becomes a rounded 3D check in the same glass well, with the same accent and rim shading.
The kit generates the check without any asset. A line gesture becomes a line check. The check then stays fully
visible for `completeHold` seconds (construction option, default `1.2`; `0` skips
only the hold). The bar starts its eased exit and emits `complete` / `onComplete` once, **after** the hold. A `hide()`
or `shown={false}` request at full progress stops input immediately but waits for that feedback. Keep the bar mounted
and updating at full progress through the fade; don't unmount it or clear progress at 100%. A drop or `null` before
completion cancels the pending event. Reset progress before calling `show()` or reusing the React bar; repeated full
values cannot reopen it. Completion is silent unless `completeSound: true`. Apps can play their own sound at 100%.

`overlay: true` (default) draws the guide above scene objects. In Glass it captures the finished view for each eye,
including transparent objects, so the Board frost blurs them rather than letting them cut through the instruction.
Use `overlay: false` (React: `overlay={false}`) at construction for normal scene depth and transmission instead.
`tone: 'light'` (default) uses the welcome panel's pale tint and GlassEdge. The overlay uses light ink over dark
scenes rather than whitening the glass. `'dark'` keeps clear glass and light ink. Solid themes keep the Board's surface.

The icon slot takes any Lucide icon or one of the kit's gesture icons, which are Lucide line icons: `Press` (pointer),
`Wipe` (open hand), `Grab` (gripping hand), `Rotate` (3D rotation) and `Pinch` (two arrows closing), also by name in
`GESTURE_ICONS`.

```tsx
import { GuideBar, Wipe } from '@app/runtime/ui/react';
<GuideBar label="Clear" text="Wipe the molecules away" icon={Wipe} gesture="wipe" progress={cleared}
  completeHold={1.2} onComplete={advance} position={[0, -0.12, 0.04]} />
```

### Gesture hand

`GestureHand` is a small animated 3D hand that shows a gesture (`press`, `wipe`, `grab`, `rotate`, `pinch`) in a soft
glass inset (`lens: 'inset'`, default: a faint well with a light lower rim; `'dark'` the earlier dark lens; `'none'`): a
see-through body with an accent Fresnel rim that fades toward the forearm, with no lights or textures, so both eyes of a 3D display see a real hand with parallax for one draw call each. The hand model is the
app's: a skinned glTF (meshopt welcome) with a clip per gesture in its `assets/` folder. The kit ships none.

```ts
import { assetUrl } from '@app/runtime';
import { setGestureHandModel } from '@app/runtime/ui';
setGestureHandModel(assetUrl('models/hand.glb'), { views: { wipe: [0, 0.7, 0] } });
// then: <GuideBar label="Clear" text="Wipe the molecules away" gesture="wipe" ... />
```

A GuideBar with `gesture` shows the hand in its icon slot once the model has loaded; until then, without a model, or
if loading fails (one warning, or an info line with `optional: true`), it shows `icon` or the gesture's line icon.
Clips are found by name: `press` tries press, click, tap; `wipe` wipe, sweep, touch, slider; `grab` grab, fist;
`rotate` rotate, turn, twist; `pinch` pinch (`GESTURE_CLIPS`, or the app's own names in `clips`). Press and grab
repeat; the others play back and forth (`loops`). Every pass eases out of and into a short hold, and a repeating clip
returns to its start in a quicker eased move. The kit frames the wrist and finger chains rather than the whole forearm.
It damps wrist travel while preserving finger motion, with a circular crop projected separately for each eye.
`orientation: 'user'` (default) shows the back of the hand with the knuckles upright; `'model'` keeps the authored
orientation. Explicit `views` override automatic upright alignment. A missing clip also falls back to the line icon.
On the bar's light glass the hand has a shaded accent silhouette with normal blending (`setLightSurface(true)`).
It animates once per frame, only while it shows, and holds a middle pose under reduced motion.
`new GestureHand({ gesture, model, size })` works on its own too; `setGesture()` crossfades in 0.25 s.

`GlassCard` is the matching block for an app's own content, drawn on the Board's own surface (the theme's `board`
role, the Board's radius and depth) with the kit's type: a bold title, a regular body with a 1.42 leading and up to
three of the kit's pill buttons along its bottom. `new GlassCard({ title, text, actions: ['Back', 'Continue'] })` grows
to its text unless given a `height`. Its surface takes input, so nothing behind it reacts through it. Labels take
`tracking` (extra letter space in ems), `uppercase` and `lineHeight` (in ems) for the same styles elsewhere.

Text always uses the theme's family (Segoe UI by default). A canvas draws with the face the page has loaded at that
moment, and Chromium, so also the desktop host, loads a Windows system font only when something first uses it. So the
first draw could fall back to another face, often a narrow one, and keep it. The kit therefore asks the page for its
family at the weights it uses (an invisible element). Once the real face arrives, it draws every live Label again and
wraps GlassCard and GuideBar text again (`kit-font.ts`).

`robotHead(size)` builds the Trackball's robot model alone, facing +Z, without interaction or sound (e.g. for an app's 3D icon).

`control.setEnabled(false)` greys it out (colours toward a grey, nothing turns see-through), drops any press or grab in progress (the core releases its
targets) and ignores input until enabled again. `control.mouseOver` tells whether the mouse points at it; `control.pointedAt`
also counts a controller's or a hand's ray.

## Design rules

Every visible change to a kit component or an app screen is judged by how it looks; passing tests is not enough.

- **Process.** Before changing anything visible, screenshot the current state and the reference. After the change,
  screenshot it in its real context (the app's own background, side-by-side stereo at 1920 x 1080 per eye) and
  compare. Ship only what is clearly better; never ship a visual change unseen, and never replace something liked
  with something that looks worse.
- **Consistency.** Reuse the kit's tokens (colours, radii, materials, type scale, spacing, shadows). A new component
  looks like a sibling of Board, Button and Dialog; apps use kit components as they are, without local restyling.
- **Typography.** One family, the kit's. Hierarchy by size and weight, never condensed faces. At most two levels in a
  bar (eyebrow and line) and three in a card (title, body, action). Eyebrow: small, uppercase, letter-spaced, accent.
  Main line: clearly larger, high contrast. Body: regular, line height 1.35 to 1.5, at least WCAG AA contrast.
- **Layout.** Bars are slim pills, height about a fifth to a sixth of the width; cards follow the Board's proportions.
  Content fills the container with balanced padding on an 8 mm grid; status text sits inside the layout. Everything
  stays fully in view with a margin from the edge, and does not cover another control.
- **Material.** Frosted, tinted glass or the Board's surface with a thin crisp edge and a soft shadow; no opaque
  grey slabs, no thick bevels. Progress is a clearly visible accent fill, not a hairline.
- **Icons.** Precise line icons (Lucide) with one stroke width, sized to the text they accompany; no blobs or glow.
- **Motion.** 150 to 300 ms eases; no bouncing, no layout-changing scale; text changes crossfade.

## How input works

A control owns interaction targets of the SDK core (`PokeTarget`, `PinchTarget`, `VolumeTarget`) in
its own frame and reads `target.state` each frame for hover, depth and held; it has no hand code.
The core gives each hand one target (the nearest that qualifies), keeps a press or grab through
sideways drift, tracking noise and short dropouts, and releases only on a deliberate retract, pinch
end or when the hand is gone past the grace period. The mouse goes through the same targets.

## Controllers in a headset session

In a WebXR session, each tracked controller is a ray pointer like the mouse: its ray hovers, presses and drags the
same targets, and events carry `source: 'controller'`. What each button does comes from the runtime's controller
mapping (see the runtime README); by default trigger presses and drags, grip grabs (Trackball, movable objects; it
never clicks), and the thumbstick steps the control under the ray: a Slider by one step (1/20 of the range without
steps), a Dial by one detent, a Segmented to the next or previous option. A control opts into stepping by setting
`target.step = (delta) => ...` on its targets.

## Hand ray in a headset session

With the headset app's Hand ray setting on (off by default), a tracked hand also points at controls out of reach: its
target ray hovers them and a pinch presses, drags and releases Buttons, Switches, Segmented options and Slider or
Dial handles, with `source: 'hand-ray'`. Grab and volume targets (Trackball, movable objects) stay touch-only. Touch
always wins: the ray switches off while the index fingertip or pinch point is within 10 cm of an enabled control, or
the hand hovers or holds one by touch, and comes back once the hand has stayed beyond 13 cm for 0.15 s. Only a pinch
that starts with the ray on presses through it; a ray drag lasts until the pinch opens, and the hand takes nothing by
touch meanwhile. The ray and hit cursor look like a controller's.

## Tuning

All thresholds come from the SDK's `DEFAULT_TUNING` (hover distance 5 cm, poke margin 1 cm, pinch
radius 5 cm, ...): override for the app with `createRuntime(renderer, { interaction: { tuning: { ... } } })`.
Reachable sizes with the defaults: every poke area is at least 3 cm across (outline + 1 cm margin
each side), pinch handles engage within 5 cm. `TUNING.ease` in `theme.ts` is animation only.

## Tests

`node --test "test/**/*.test.ts"` drives the controls through the core with synthetic scene hands
and mouse rays (a small DOM shim stands in for canvas and audio).
