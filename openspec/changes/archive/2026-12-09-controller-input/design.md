## Context

Hands reach the UI through proximity rules in the `Interactor`; the mouse is a single ray pointer with fixed id
`MOUSE_ID = -1` and one `mouseRay`/`mouseDown`/`mouseTarget`/`mouseHit` state, fed by DOM pointer events. A WebXR
session yields controllers as input sources with `targetRaySpace`, `gripSpace`, a `gamepad` in the `xr-standard`
mapping and `select*`/`squeeze*` events. The runtime ignores them today. A later task adds user-editable mapping
schemas, a settings screen with a drawn controller, and controller models; this change must leave room for both.

## Goals / Non-Goals

**Goals:** controllers press, drag and grab UI controls in a headset session; N ray pointers in the `Interactor`;
button meanings in data, not code; a minimal visible ray; mouse and hand behaviour and traces unchanged.

**Non-Goals:** controller models; mapping schemas stored or declared in pp.json and an editor for them; a far ray for tracked hands; changing which
session features are requested or the control panel's input policy; scrolling, focus navigation or DOM events.

## Decisions

### D1. Ray pointers in the Interactor

A ray pointer is `{ id, source, ray, down, target, hit }`, kept in a map by id. The mouse is the pointer with id
`MOUSE_ID` and source `mouse`; its existing methods (`pointerMove`, `pointerDown`, `pointerUp`, `pointerLeave`,
`pointer`, `bindMouse`) delegate to the generic ones and keep their exact behaviour and event order. New methods:
`rayMove(id, ray, source)`, `rayDown(id, ray, { kinds })`, `rayUp(id)`, `rayLeave(id)`, `rayStep(id, delta)`, `rayPointer(id)`, `rayPointers()`. Controller ids are
negative and below the mouse (`-2`, `-3`, ...), so they never collide with hand ids (non-negative) or the mouse.
`kinds` filters what a press may take: the default mapping's press takes every kind like the mouse, grab takes only
`grab` and `volume` targets. Capture, hover and modal rules are the mouse's, per pointer: a held target is exclusive
across hands and pointers; `setModal` ends a pointer's capture outside the modal; a removed or disabled target ends
it. `rayLeave` of a pointer that holds a target ends the capture with reason `lost` (a controller that disappeared),
unlike the mouse leaving the canvas, which keeps it as today.

`TargetEvent.source` gains `controller`; `ray` is set for every ray pointer. `TargetState.mouseOver` keeps meaning
the mouse only; a new `rayOver` is true while any controller ray points at the target, and controls light their
hover for either. `holder` keeps hand ids and `-1`; controller holders are their negative ids. Controls that tell
"held by a hand" by `holder !== -1` switch to `holder >= 0`, which is the same for the mouse and hands.

### D2. Controls treat a controller like the mouse

Every place that branches on `source === 'mouse'` to use the ray (Slider's ray drag, Dial's ray drag, Trackball)
branches on "is a ray source" instead. `sourceOf` returns `controller` for it; the `click`, `change`, `select` and
`grab` payloads of Button, Switch, Segmented, Slider, Dial and Dialog accept it. `SliderMode` gains `controller`, so a
mouse trace stays `mouse`.

### D3. Action layer

`controller-mapping.ts` exports, as plain constants:

- `CONTROLLER_INPUTS`, each with its kind and the hands that have it:
  - button inputs: `trigger`, `squeeze`, `thumbstick-up`, `thumbstick-down`, `thumbstick-left`, `thumbstick-right`
    (the stick pushed past a threshold), `thumbstick-click`, `button-a`, `button-b` (right), `button-x`, `button-y`
    (left), `menu`;
  - axis inputs: `thumbstick-x`, `thumbstick-y` (-1..1, right and up positive, with a dead zone).
- `CORE_CONTROLLER_ACTIONS`, each with its kind:
  - held button actions: `press` (press and drag the ray target, every target kind, like the mouse) and `grab`
    (only `grab` and `volume` targets; never clicks a Button);
  - edge button actions, once per press with auto-repeat while held: `step-up`, `step-down` (step the target the
    ray holds or hovers), `recenter-panel` (place the virtual panel in front of the user again);
  - axis action: `move-panel` (move the virtual panel nearer for negative values and farther for positive ones, at
    a bounded speed and distance);
  - `none`.
- The action set is open. A binding's action is any id: a core action id, or an app action id (letters, digits, `.`,
  `-`, `_` and `:`, starting with a letter, at most 64 characters, not a core id). The runtime does not drop an app
  action. It delivers it as an app action event: a button input gives `pressed` and `released`, an axis input
  gives its `value` each frame while it is not zero and once more with `0`. Declaring app actions in `app.json` and
  editing them belong to a later task; this change adds the runtime side and the types.
- A core button action bound to an axis input, or `move-panel` bound to a button input, is invalid.
- `ControllerMapping`: `{ version: 1, name: string, bindings: { left: Partial<Record<Input, ActionId>>, right: ... } }`,
  JSON-serialisable. An input missing from a hand's bindings means `none`. `DEFAULT_CONTROLLER_MAPPING` binds the
  same on both hands: `trigger` to `press`, `squeeze` to `grab`, `thumbstick-up` and `thumbstick-right` to
  `step-up`, `thumbstick-down` and `thumbstick-left` to `step-down`. Nothing else is bound: `menu`, the face
  buttons, `thumbstick-click` and the axis inputs (`move-panel` and `recenter-panel` are available, unbound).
- `parseControllerMapping(json)` validates and returns a mapping or throws with the offending path.
- The runtime exposes `controllerMapping`, `setControllerMapping(mapping)` (validated; an invalid one throws and
  the current mapping stays) and `onControllerAction(listener)` for app action events, which returns an unsubscribe
  function. A change applies from the next frame. A held action whose binding disappears is released.
- There are no menu or back app events beyond what a mapping binds.

Stepping: a target may carry an optional `step(delta: 1 | -1)` handler. Slider (one step, or 1/20 of the range
without steps), Dial (1/20 of its range) and Segmented (next or previous segment) set it on their targets. `step-up`
and `step-down` call it on the target the controller's ray holds or hovers.
### D4. Reading controllers

`webxr.ts` types `targetRayMode`, `targetRaySpace`, `gripSpace`, `gamepad` (`mapping`, `buttons[].pressed/value`,
`axes`) and `profiles` on `XrInputSource`, and `getPose` on the frame. `XrControllers.read(frame, space, panel)`
returns, for each source without a hand and with `targetRayMode === 'tracked-pointer'`, a state with a stable id per
source object, handedness, the target ray and grip pose in the panel frame, and the inputs above read through the
`xr-standard` indices (0 trigger, 1 squeeze, 3 thumbstick click, 4/5 the face buttons, axes 2/3 the thumbstick). A
gamepad without the `xr-standard` mapping gives trigger and squeeze only, from the session events. `select*` and
`squeeze*` listeners record edges between frames, so a press and release within one frame still produce a press.
Sources with a hand stay with `XrHands`; a source switching between hand and controller is a different source object
in WebXR, so its controller pointer leaves (ending any hold) and the hand appears, and the other way round.

### D5. Runtime wiring and visuals

`controller-actions.ts` (`ControllerActions`) holds per-controller state and, each XR frame after the hands, converts each ray to the scene
(`view.panel.pointToWorld`), feeds `rayMove`, applies the mapping to the input edges and calls `rayDown`/`rayUp`/
`rayStep`, the panel actions or the app action listeners. Controllers that vanish call `rayLeave`. `move-panel`
moves the virtual panel along its facing direction at up to 0.5 m/s, keeping it 0.2 m to 1.5 m in front of the head\nposition it was anchored at; `recenter-panel` is the runtime's existing `recenter()`, which keeps that distance.\n`xr-controller-rays.ts` (`ControllerRays`, `runtime.controllersObject`) draws one thin beam and a small hit disc per
controller (three.js meshes, no textures, no network), from the ray origin to the hit point or a fixed length; hidden
when the controller has no pose. The beam starts at the hand, outside the panel, so it is drawn in a second pass over
the same depth without the panel's crop, only while a ray is shown. Outside a session nothing is drawn.

## Risks / Trade-offs

- [Mouse and hand traces must not change] -> the mouse methods keep their bodies' order and only move state into
  the pointer map; existing interaction-core, ui-kit and runtime tests run unchanged, and a trace test records a
  mouse press-drag-release before and after.
- [Controls that test `holder !== -1` misread controller holds] -> all such sites are changed to `holder >= 0` in
  this change, covered by Slider and Switch tests with a controller.
- [Different controllers report different gamepads] -> only the `xr-standard` mapping is read; anything else falls
  back to select/squeeze, so press and grab always work.
- [No device in CI] -> fake-session tests cover the session API; an on-device check stays a manual follow-up.

## Migration Plan

Additive. Apps need no change. `TargetState.rayOver` and the `controller` source are new values that existing code
ignores; code that exhaustively switches on `EventSource` in TypeScript sees one more member.
