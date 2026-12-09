## Why

In a WebXR headset session the UI library (`@app/runtime/ui`) takes input only from tracked hands. Every input
source without a hand is skipped (`packages/runtime/src/webxr.ts`, `XrHands.read`), and the `Interactor` has exactly
one ray pointer, the mouse, fed by DOM pointer events that a headset's tracked controllers never produce. A user who
picks up the controllers cannot press a Button, drag a Slider or move anything.

## What Changes

- The runtime reads every tracked controller of a WebXR session each frame: its target ray in the panel frame, its
  grip pose and its `xr-standard` gamepad (trigger, squeeze, thumbstick axes and click, the four face buttons and
  the menu button). `select*` and `squeeze*` session events give reliable press edges, also for a tap shorter than
  one frame. Hands and controllers may replace each other at any time during a session.
- The `Interactor` holds any number of ray pointers, each with its own id and the mouse's hover, press, drag,
  release, capture and modal rules. The mouse stays one of them, with unchanged ids, events and traces. Events from
  a controller carry the new source `controller`.
- A small action layer sits between controller inputs and the UI: a typed, serialisable mapping, replaceable at run
  time, binds each input of each hand to a named action. The default binds trigger to press (press and drag the ray
  target), squeeze to grab (grab and volume targets) and the thumbstick to stepping the hovered Slider, Dial or
  Segmented. Core actions also move the virtual panel nearer or farther and recenter it (unbound by default). The
  action set is open: an input bound to an action id the runtime does not know reaches the app as an action event
  (pressed and released, or an axis value). The lists of inputs and core actions are exported for a later settings
  screen. No button meaning is hard-coded.
- Each controller shows a simple drawn ray and hit cursor while it is tracked and no hand replaces it. No controller
  models.

## Capabilities

### New Capabilities

- `controller-input`: how tracked controllers of a headset session drive the UI library through ray pointers and a
  replaceable action mapping.

### Modified Capabilities

None. Mouse, hand and hand-pointer-emulation behaviour and their event traces stay as they are.

## Impact

- `packages/runtime/src/interaction/core`: `interactor.ts` (N ray pointers), `targets.ts` (source `controller`, a
  target's optional step handler, a ray-hover flag); the mouse cursor keeps reading the mouse pointer only.
- `packages/runtime/src/webxr.ts` (controller input sources), a new `controller-mapping.ts` (inputs, actions,
  default mapping), `controller-actions.ts` (per-frame dispatch), `xr-controller-rays.ts` (drawn rays), `index.ts`
  (wiring, public API).
- `packages/runtime/src/ui`: Button, Switch, Segmented, Slider, Dial, Trackball, Dialog accept the new source and
  register step handlers; `packages/ui-kit` re-exports them unchanged.
- Tests in `packages/runtime/test`, `packages/sdk/test/interaction-core.test.ts` and `packages/ui-kit/test`.
- Docs: `packages/runtime/README.md` and the UI library guide `packages/ui-kit/README.md`.
- Not touched: `packages/control-panel`, the `hand-input` spec and which session features are requested.
