# controller-input Specification

## Purpose

How the tracked controllers of a WebXR headset session drive the runtime's UI library next to hands: each controller is a ray pointer of the Interactor beside the mouse, its inputs act only through a replaceable, serialisable mapping to core or app-defined actions, and it shows a simple ray and hit cursor.

## Requirements

### Requirement: The Interactor drives several ray pointers

The `Interactor` SHALL hold any number of ray pointers, each with its own id and source, and apply to each the hover,
press, drag, release, capture and modal rules the mouse has. The mouse SHALL be one of them, keeping id `-1`, source
`mouse` and its events and their order. Controller pointers SHALL use negative ids below `-1` and source `controller`.

#### Scenario: Two pointers hold two targets
- **WHEN** one controller pointer presses a Button and another presses a Slider handle
- **THEN** each target is held by its own pointer id and each receives its own start, move and end events

#### Scenario: A held target is exclusive
- **WHEN** a controller pointer holds a target and the mouse or another pointer presses on it
- **THEN** the second press does not take it

#### Scenario: Modal restricts every pointer
- **WHEN** a dialog becomes modal while a controller pointer holds a target outside it
- **THEN** that hold ends with reason `disabled` and the pointer cannot take targets outside the dialog

#### Scenario: A vanished controller releases its hold
- **WHEN** a controller pointer that holds a target leaves
- **THEN** the hold ends with reason `lost`

#### Scenario: Mouse traces are unchanged
- **WHEN** the mouse hovers, presses, drags and releases a Slider
- **THEN** the target events and the control's emitted events are the same as before controller pointers existed

### Requirement: Controllers act through a replaceable mapping

Controller inputs SHALL reach the UI only through named actions chosen by a mapping that is plain, serialisable data.
The runtime SHALL export the inputs, the core actions (press, grab, step-up, step-down, recenter-panel, move-panel,
none) and a default mapping, expose the current mapping and accept a replacement at run time from the next frame. The default mapping SHALL equal the Default controller mapping schema.

#### Scenario: Default mapping
- **WHEN** an app starts a headset session without setting a mapping
- **THEN** on both controllers trigger presses and drags the ray target and squeeze grabs grab and volume targets without clicking anything else; the right thumbstick steps the hovered Slider, Dial or Segmented; the left thumbstick moves the panel nearer or farther and its press recenters it; menu and the face buttons are unbound

#### Scenario: Replacing the mapping changes behaviour
- **WHEN** an app sets a mapping that binds squeeze to press and trigger to none
- **THEN** squeeze presses a Button under the ray and trigger no longer does

#### Scenario: Invalid mapping is refused
- **WHEN** a mapping names an unknown input or action
- **THEN** parsing or setting it throws with the offending path and the current mapping stays in force

#### Scenario: Panel actions
- **WHEN** a mapping binds `thumbstick-y` to `move-panel` and a button to `recenter-panel`
- **THEN** the stick moves the virtual panel nearer or farther within bounds and the button places it in front of the user again

#### Scenario: A removed binding releases its hold
- **WHEN** the mapping is replaced while a controller holds a target through an action the new mapping no longer binds
- **THEN** that hold ends with reason `release`

#### Scenario: A long frame steps once
- **WHEN** the thumbstick is held on a hovered Slider and one frame takes several seconds
- **THEN** that frame steps the Slider at most once and stepping goes on at the normal rate afterwards

#### Scenario: A diagonal thumbstick presses one direction
- **WHEN** the thumbstick is pushed diagonally with the default mapping
- **THEN** only the direction of the larger axis is pressed, so the hovered control steps at the single rate and up-left or down-right does not cancel

### Requirement: App actions reach the app

A mapping MAY bind an input to an action id that is not a core action. The runtime SHALL deliver such an app action
to the app's action listeners instead of dropping it: `pressed` and `released` for a button input, the value for an
axis input while it is not zero and once more at zero. It SHALL NOT emit other app events, such as menu or back.

#### Scenario: Button input bound to an app action
- **WHEN** a mapping binds `button-a` to `fire` and the user presses and releases A
- **THEN** the app's action listeners receive `fire` pressed and then `fire` released, with the hand

#### Scenario: Axis input bound to an app action
- **WHEN** a mapping binds `thumbstick-x` to `turn` and the user pushes the stick right and lets go
- **THEN** the listeners receive `turn` with positive values while it is pushed and one value of zero after it returns

#### Scenario: Wrong input kind is refused
- **WHEN** a mapping binds `thumbstick-y` to `press` or `trigger` to `move-panel`
- **THEN** parsing or setting it throws with the offending path

### Requirement: Headset sessions read tracked controllers

In a WebXR session the runtime SHALL read every controller each frame: its target ray and grip pose in the panel frame
and, for an `xr-standard` gamepad, its buttons and thumbstick. Press edges SHALL also come from `select` and `squeeze`
events. A page that declares `xrInputs.controllers` false SHALL have no controller read or drawn, and one that declares
`xrInputs.hands` false SHALL have no hand read.

#### Scenario: A controller clicks a Button
- **WHEN** a controller's ray points at a Button and its trigger is pressed and released
- **THEN** the Button emits `click` with source `controller`

#### Scenario: A controller drags a Slider
- **WHEN** a controller presses its trigger on a Slider and moves its ray along the track while holding it
- **THEN** the Slider's value follows the ray and stops changing when the trigger is released

#### Scenario: A short tap is not lost
- **WHEN** `selectstart` and `selectend` both arrive between two frames
- **THEN** the target under the ray receives one press and one release

#### Scenario: A hand and a controller hold different targets
- **WHEN** a tracked hand pinches one Slider while a controller holds another target with its trigger
- **THEN** both holds continue independently

#### Scenario: Switching between hands and controllers
- **WHEN** the controllers are put down and hands are tracked, or the other way round, during a session
- **THEN** the leaving input's holds end, its ray and cursor disappear, and the arriving input works without re-entering the session

#### Scenario: A hand without joints is not a controller
- **WHEN** a tracked pointer has only hand profiles such as `generic-hand-select` and no joints, and reports a select event
- **THEN** it is neither drawn as a hand nor read as a controller, and no pointer or action follows

#### Scenario: A controller that is only tracked
- **WHEN** a controller is in `trackedSources` and not in `inputSources`, with its trigger down
- **THEN** it keeps a position, its hold ends as lost if it had one, and it never clicks or points until it is an input source again

#### Scenario: Both inputs ask for tracked sources
- **WHEN** both inputs are on
- **THEN** the session also asks for the optional `tracked-sources` feature and reads `trackedSources` apart from `inputSources`, counting a source once and preferring the active one

#### Scenario: Gamepad without the standard mapping
- **WHEN** a controller's gamepad does not report the `xr-standard` mapping
- **THEN** trigger and squeeze still act through `select` and `squeeze` events and the other inputs stay idle

#### Scenario: A fast double press is two presses
- **WHEN** a held trigger gets `selectend` and then `selectstart` between two frames, and is released later
- **THEN** the target under the ray receives a release and a new press, and a Button emits two clicks

#### Scenario: A page without controllers
- **WHEN** a page declares `xrInputs.controllers` false and a controller is tracked in its session
- **THEN** the controller is not read, drives no pointer or action, and no ray or cursor is drawn for it

### Requirement: Controllers show a ray and a hit cursor

While a controller is tracked in a headset session the runtime SHALL draw a simple line along its target ray and a
small cursor where the ray meets a target or control surface. It SHALL draw controller models and load their files
only as the `controller-models` setting asks, from the app's own files; with `off` it SHALL draw no line.

#### Scenario: Ray ends on the hit
- **WHEN** a controller's ray meets a Button
- **THEN** its drawn line ends at the hit point and its cursor shows there

#### Scenario: Untracked controller is hidden
- **WHEN** a controller has no pose in a frame or leaves the session
- **THEN** its line and cursor are hidden

#### Scenario: Simple setting draws no model
- **WHEN** a headset app with controller models set to `simple` runs and a controller is tracked
- **THEN** only its line and cursor are drawn and no model file is requested

### Requirement: Controller hit dots face the eye above scene depth

The headset controller hit dot SHALL face the current eye as it is rendered, without depth testing or depth writing, and SHALL render above scene depth. Its existing radius and colours SHALL remain unchanged.

#### Scenario: An oblique controller points at a surface
- **WHEN** a controller ray meets a surface at an oblique angle
- **THEN** its hit dot faces each eye and is not hidden behind the surface

### Requirement: Rays and hit dots follow the pointer look

The runtime SHALL draw each beam in the look's ray colour and each hit dot in its style, scale and colour. A beam SHALL brighten over a control, a hit dot SHALL tighten over a target and dip while the control is pressed. A hit dot SHALL show only for an input whose dot is on: a hand's with or without its beam, a controller's with or without its beam. A hand whose dot is on SHALL point and press like one with its beam.

#### Scenario: Ray Dot off
- **WHEN** the ray Dot is off and a beam meets a control
- **THEN** the beam ends there and no dot is drawn

#### Scenario: No beam and no dot
- **WHEN** a controller draws no beam, its dot is off and its ray meets a control
- **THEN** no dot is drawn

#### Scenario: No beam draws the dot
- **WHEN** a controller draws no beam, its dot is on and its ray meets a control
- **THEN** the dot shows where the ray meets the control

#### Scenario: Hand dot without its beam
- **WHEN** the hand ray is off, the hand's dot is on and the hand's target ray meets a control
- **THEN** the dot shows there without a beam, and a pinch presses that control

### Requirement: Live Input gates hands and controllers

A page stamped for a Run SHALL ask its session for hand tracking and tracked sources (both optional) and attach controller events whatever Input it started with, and SHALL act on hands and controllers only as its live Input allows. This Run-only exception leaves a fixed Build or Publish page reading no controller it declared off.

#### Scenario: Hands on mid-session
- **WHEN** a Run page started with Hands off receives Hands on
- **THEN** a tracked hand becomes an input without a new session

#### Scenario: Press made while Controllers is off
- **WHEN** a controller trigger is pressed and released while Controllers is off, and Controllers is then turned on
- **THEN** that press does not click anything after Controllers turns on

#### Scenario: Input queued or held across Controllers off
- **WHEN** a tap is queued, or a button is held, as Controllers is turned off and back on
- **THEN** the queued tap does not click and the held button is not a new press until it is released, and a new press clicks

#### Scenario: Hands off releases a hold
- **WHEN** a hand holds a Slider and Hands is turned off
- **THEN** the hold ends on the next frame

#### Scenario: Fixed page reads no controller
- **WHEN** a Build or Publish page declares Controllers off
- **THEN** it reads no controller pose or gamepad

### Requirement: A held controller hides its side's hand

With Hands and Controllers both on, a side whose controller is a session input source SHALL be held: its hand SHALL not be drawn, have a ray, touch or pinch. A side SHALL be held from the first frame its controller is an input source until it has not been one for 250 ms. A controller that is only tracked SHALL hold nothing. With only one input on, nothing SHALL be hidden.

#### Scenario: Picking up a controller
- **WHEN** both inputs are on and a controller becomes its side's input source while the hand around it stays in `trackedSources`
- **THEN** that hand is not drawn, its ray and touch stop on that frame, the controller's ray and model show, and the other hand keeps working

#### Scenario: One press acts once
- **WHEN** a held controller's trigger clicks a Button while the hand around it pinches with its ray on the same Button
- **THEN** the Button clicks once, with source `controller`

#### Scenario: Putting a controller down
- **WHEN** a held controller stops being an input source and its side's hand becomes the input source
- **THEN** the hand comes back once the controller has not been an input source for 250 ms, and a switch back within that time keeps the hand hidden

#### Scenario: A controller lying down
- **WHEN** a controller is only in `trackedSources` and its side's hand is the input source
- **THEN** the hand is drawn and works

#### Scenario: Hands only
- **WHEN** Controllers is off and a controller is its side's input source with the hand around it tracked
- **THEN** that hand is still drawn and works
