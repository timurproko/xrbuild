## MODIFIED Requirements

### Requirement: Smoothing settings adjust live

The Smoothing layer card SHALL show the engine's seven declared settings (palm steadiness, finger steadiness, responsiveness, prediction, bone length lock, palm rigidity and outlier rejection). A finished edit SHALL redraw the corrected skeleton within half a second without resetting tracked hands or learned lengths. Edits SHALL save to the current Hands preset when idle and stay run-only during a managed app run.

#### Scenario: Dragging a slider while hands are tracked
- **WHEN** the person drags a setting while a hand is tracked
- **THEN** the corrected skeleton changes within 0.5 s and the hand is not re-learned or briefly drawn raw

#### Scenario: Managed run
- **WHEN** a setting is edited while a managed app runs
- **THEN** the running app's correction changes and the saved preset stays unchanged

## ADDED Requirements

### Requirement: Constraints layer card

The Add layer picker SHALL offer Constraints in its Filters group, and its card SHALL show six settings: Finger hinge, Joint limits, Spread limit, DIP follows PIP, Thumb hinges and Fingertip hold. A finished edit SHALL apply to the running layer without resetting tracked hands.

#### Scenario: Constraints in the picker
- **WHEN** the person opens Add layer on the Layers tab
- **THEN** Constraints is offered and picking it adds a card with the six settings at their defaults: Finger hinge 1, Joint limits on, Spread limit 20 degrees, DIP follows PIP 0.3, Thumb hinges on and Fingertip hold 1

### Requirement: Smoothing settings version 2

A saved Smoothing choice at settings version 1 SHALL open at version 2 without its Finger hinge value and with every other value intact.

#### Scenario: Preset saved before Finger hinge moved
- **WHEN** a preset selects Smoothing at settings version 1 with a Finger hinge value
- **THEN** the page shows Smoothing at version 2 with its other saved values and no Finger hinge
