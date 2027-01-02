## ADDED Requirements

### Requirement: A press outside a text field leaves it

A press outside the focused field SHALL leave it as Esc does: its ring goes, the headset keyboard hides and its text
stays. Outside SHALL be the empty panel, anything on it that is not a control and the space around it, by mouse,
touch, controller ray, hand ray or hand poke. The field, its clear button, the keyboard and parts an app keeps for the
field SHALL NOT be outside. Nothing SHALL focus the field again by itself.

#### Scenario: The empty panel or beside it

- **WHEN** a field holding Anna is focused and the mouse, a controller ray or a hand's ray presses the empty panel or the space beside it
- **THEN** the field loses focus with that source, still holds Anna, and stays unfocused

#### Scenario: A fingertip through the glass

- **WHEN** a fingertip that touches no control is pushed through the glass while a field is focused
- **THEN** the field loses focus with the source hand, and a fingertip in front of the glass changes nothing

#### Scenario: Another control or another field

- **WHEN** a field is focused and a button or another field is pressed
- **THEN** the field loses focus, the button is clicked by the same press, and the other field is focused

#### Scenario: Parts of the field and the keyboard

- **WHEN** the focused field, its clear button, a key or the keyboard's tray is pressed
- **THEN** the field keeps the focus, the clear button empties it and the key types into it
