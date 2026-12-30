## MODIFIED Requirements

### Requirement: Models follow the controller and animate its inputs

A shown model SHALL sit at the controller's grip pose each frame, move its buttons, trigger, squeeze and thumbstick
from the gamepad values through the profile's visual responses, take no UI input, and hide while a hand of
their own side is drawn, while its controller has no pose, and when the setting is not `realistic`. A held
controller's hand is not drawn, so its model shows.

#### Scenario: Trigger moves on the model
- **WHEN** a controller's trigger value goes from 0 to 1
- **THEN** the model's trigger node moves from its minimum to its maximum transform

#### Scenario: Thumbstick tilts on the model
- **WHEN** a controller's thumbstick axes change
- **THEN** the model's thumbstick node follows them

#### Scenario: A hand hides only its own side's model
- **WHEN** a controller is put down during a session and the hand of its side is drawn
- **THEN** the controller model of that side hides, the other side's model stays shown, and the hidden one shows again when that hand is no longer drawn

#### Scenario: A held controller shows its model
- **WHEN** both inputs are on and a person holds a controller while the headset keeps tracking the hand around it
- **THEN** the controller's model is drawn and that hand is not

#### Scenario: Off hides model and line
- **WHEN** a headset app with `off` runs and a controller points at a Button
- **THEN** no model and no ray line are drawn, the hit cursor shows, and the trigger still clicks the Button

#### Scenario: Model never takes UI input
- **WHEN** a controller's ray passes through another controller's model to a Button
- **THEN** the Button is the hit target
