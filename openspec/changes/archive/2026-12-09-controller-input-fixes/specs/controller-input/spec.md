## MODIFIED Requirements

### Requirement: Controllers act through a replaceable mapping

Controller inputs SHALL reach the UI only through named actions chosen by a mapping that is plain, serialisable data.
The runtime SHALL export the inputs, the core actions (press, grab, step-up, step-down, recenter-panel, move-panel,
none) and a default mapping, expose the current mapping and accept a replacement at run time from the next frame.

#### Scenario: Default mapping
- **WHEN** an app starts a headset session without setting a mapping
- **THEN** trigger presses and drags the ray target, squeeze grabs grab and volume targets without clicking anything else, the thumbstick steps the hovered Slider, Dial or Segmented, and menu, the face buttons and the panel actions are unbound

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

### Requirement: Headset sessions read tracked controllers

In a WebXR session the runtime SHALL read every tracked-pointer input source without a hand each frame: its target
ray and grip pose in the panel frame and, for an `xr-standard` gamepad, trigger, squeeze, thumbstick axes and click,
the face buttons and menu. Press edges SHALL also come from `select` and `squeeze` events. A page that declares
`xrInputs.controllers` false SHALL have no controller read or drawn.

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

#### Scenario: A fast double press is two presses
- **WHEN** a held trigger gets `selectend` and then `selectstart` between two frames, and is released later
- **THEN** the target under the ray receives a release and a new press, and a Button emits two clicks

#### Scenario: A page without controllers
- **WHEN** a page declares `xrInputs.controllers` false and a controller is tracked in its session
- **THEN** the controller is not read, drives no pointer or action, and no ray or cursor is drawn for it
