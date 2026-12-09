## Context

Hands reach the UI through proximity rules in the `Interactor`; the mouse is a single ray pointer with fixed id
`MOUSE_ID = -1` and one `mouseRay`/`mouseDown`/`mouseTarget`/`mouseHit` state, fed by DOM pointer events. A WebXR
session yields controllers as input sources with `targetRaySpace`, `gripSpace`, a `gamepad` in the `xr-standard`
mapping and `select*`/`squeeze*` events. The runtime ignores them today. A later task adds user-editable mapping
schemas, a settings screen with a drawn controller, and controller models; this change must leave room for both.

## Goals / Non-Goals

**Goals:** controllers press, drag and grab UI controls in a headset session; N ray pointers in the `Interactor`;
button meanings in data, not code; a minimal visible ray; mouse and hand behaviour and traces unchanged.

**Non-Goals:** controller models; a settings screen or stored mappings; a far ray for tracked hands; changing which
session features are requested or the control panel's input policy; scrolling, focus navigation or DOM events.

## Decisions

### D1. Ray pointers in the Interactor

A ray pointer is `{ id, source, ray, down, target, hit }`, kept in a map by id. The mouse is the pointer with id
`MOUSE_ID` and source `mouse`; its existing methods (`pointerMove`, `pointerDown`, `pointerUp`, `pointerLeave`,
`pointer`, `bindMouse`) delegate to the generic ones and keep their exact behaviour and event order. New methods:
`rayMove(id, ray, source)`, `rayDown(id, ray, { kinds })`, `rayUp(id)`, `rayLeave(id)`, `rays()`. Controller ids are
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

- `CONTROLLER_INPUTS`: `trigger`, `squeeze`, `thumbstick-up`, `thumbstick-down`, `thumbstick-left`,
  `thumbstick-right`, `thumbstick-click`, `button-a`, `button-b`, `button-x`, `button-y`, `menu`; each with the hands
  that have it (A/B right, X/Y left).
- `CONTROLLER_ACTIONS`: `press`, `grab`, `step-up`, `step-down`, `recenter`, `none`; with a held action (`press`,
  `grab`: down on the input's press edge, up on its release) or an edge action (the others: once per press, with
  thumbstick auto-repeat while held past a threshold).
- `ControllerMapping`: `{ version: 1, name: string, bindings: { left: Partial<Record<Input, Action>>, right: ... } }`,
  JSON-serialisable. `DEFAULT_CONTROLLER_MAPPING` binds, on both hands, trigger to `press`, squeeze to `grab`,
  thumbstick up/right to `step-up`, down/left to `step-down`; the rest to `none`. `parseControllerMapping(json)`
  validates and returns a mapping or throws with the offending path.
- The runtime exposes `controllerMapping` and `setControllerMapping(mapping)`; a change applies from the next frame,
  and a held action whose binding disappears is released.

Stepping: a target may carry an optional `step(delta: 1 | -1)` handler. Slider (one step, or 1/20 of the range
without steps), Dial (1/20 of a turn) and Segmented (next or previous segment) set it on their targets. `step-up`
and `step-down` call it on the target the controller's ray hovers, or the target it holds. `recenter` calls the
runtime's existing recenter.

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

`xr-controllers.ts` holds per-controller state and, each XR frame after the hands, converts each ray to the scene
(`view.panel.pointToWorld`), feeds `rayMove`, applies the mapping to the input edges and calls `rayDown`/`rayUp`/
`step`/recenter. Controllers that vanish call `rayLeave`. It draws one thin line and a small hit disc per controller
(three.js `Line` and `Mesh`, no textures, no network), from the ray origin to the hit point or a fixed length; hidden
when the controller is not tracked. Outside a session nothing is created.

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
