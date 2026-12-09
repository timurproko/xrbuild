## MODIFIED Requirements

### Requirement: Controls rest on one base plane

Every UI Kit control SHALL rest on one base plane: Button caps are 17 mm, as deep as the Dial knob, and stand on it, and the Dial knob stands on it. A Button press SHALL move the face in 4.5 mm and never behind the plane.

#### Scenario: Press a Button
- **WHEN** a Button is pressed fully
- **THEN** its face moves in 4.5 mm and stays in front of the base plane

#### Scenario: Button beside a Dial
- **WHEN** a Button and a Dial stand side by side
- **THEN** the Button's face is as far in front of the base plane as the Dial knob's
