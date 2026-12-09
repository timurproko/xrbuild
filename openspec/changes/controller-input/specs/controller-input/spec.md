## ADDED Requirements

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
The runtime SHALL export the list of controller inputs and actions and a default mapping, expose the current mapping,
and accept a replacement at run time that applies from the next frame. No control SHALL depend on a physical button.

#### Scenario: Default mapping
- **WHEN** an app starts a headset session without setting a mapping
- **THEN** trigger presses and drags the ray target, squeeze grabs grab and volume targets, and the thumbstick steps the hovered Slider, Dial or Segmented

#### Scenario: Replacing the mapping changes behaviour
- **WHEN** an app sets a mapping that binds squeeze to press and trigger to none
- **THEN** squeeze presses a Button under the ray and trigger no longer does

#### Scenario: Invalid mapping is refused
- **WHEN** a mapping names an unknown input or action
- **THEN** parsing or setting it throws with the offending path and the current mapping stays in force

#### Scenario: A removed binding releases its hold
- **WHEN** the mapping is replaced while a controller holds a target through an action the new mapping no longer binds
- **THEN** that hold ends with reason `release`

### Requirement: Headset sessions read tracked controllers

In a WebXR session the runtime SHALL read every tracked-pointer input source without a hand each frame: its target
ray and grip pose in the panel frame and, for an `xr-standard` gamepad, trigger, squeeze, thumbstick axes and click,
the face buttons and menu. Press edges SHALL also come from `select` and `squeeze` events.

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

#### Scenario: Gamepad without the standard mapping
- **WHEN** a controller's gamepad does not report the `xr-standard` mapping
- **THEN** trigger and squeeze still act through `select` and `squeeze` events and the other inputs stay idle

### Requirement: Controllers show a ray and a hit cursor

While a controller is tracked in a headset session the runtime SHALL draw a simple line along its target ray and a
small cursor where the ray meets a target or control surface. It SHALL NOT draw controller models or fetch assets.

#### Scenario: Ray ends on the hit
- **WHEN** a controller's ray meets a Button
- **THEN** its drawn line ends at the hit point and its cursor shows there

#### Scenario: Untracked controller is hidden
- **WHEN** a controller has no pose in a frame or leaves the session
- **THEN** its line and cursor are hidden
