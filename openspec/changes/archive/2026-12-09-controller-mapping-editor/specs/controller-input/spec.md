## MODIFIED Requirements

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
