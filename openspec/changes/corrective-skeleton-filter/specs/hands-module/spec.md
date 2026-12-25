# Hands-module spec delta

## MODIFIED Requirements

### Requirement: Smoothing settings adjust live

The Smoothing layer card SHALL show the engine's six declared settings (steadiness, responsiveness, prediction, bone length lock, palm rigidity, outlier rejection) and, beside them, Tracker noise, drawn jitter and lag readouts. A finished edit SHALL redraw the corrected skeleton within half a second without resetting tracked hands or learned lengths. Edits SHALL save to the current Hands preset when idle and stay run-only during a managed app run.

#### Scenario: Dragging a slider while hands are tracked
- **WHEN** the person drags a setting while a hand is tracked
- **THEN** the corrected skeleton changes within 0.5 s and the hand is not re-learned or briefly drawn raw

#### Scenario: Managed run
- **WHEN** a setting is edited while a managed app runs
- **THEN** the running app's correction changes and the saved preset stays unchanged

#### Scenario: Readouts while tracking
- **WHEN** a hand is tracked
- **THEN** the card shows millimetre readings of tracker noise, drawn jitter and lag, and dashes otherwise

### Requirement: Smoothing settings version 2

A saved Smoothing choice at settings version 1 SHALL open without its Finger hinge value and with every other value intact, and then migrate on to the current version.

#### Scenario: Preset saved before Finger hinge moved
- **WHEN** a preset selects Smoothing at settings version 1 with a Finger hinge value
- **THEN** the page shows Smoothing at the current version with its other saved values and no Finger hinge

## ADDED Requirements

### Requirement: Smoothing settings version 3

A saved Smoothing choice at settings version 2 SHALL open at version 3 with Steadiness of 1.5 over the mean of its palm and finger cutoffs, Prediction as 100% for any positive milliseconds (as it predicted to the display time before) and 0% for 0, and every other value intact.

#### Scenario: Preset saved with Prediction in milliseconds
- **WHEN** a preset selects Smoothing at settings version 2 with a prediction of 20 ms
- **THEN** the page shows Smoothing at version 3 with Prediction 100%

### Requirement: Smoothing predicts from an estimated velocity

Smoothing SHALL estimate each hand's palm pose and velocity and its finger directions at each pose's capture time, with measurement noise that grows with the hand's speed and outlier rejection by innovation. A draw SHALL carry the estimate to its sample time from its capture to the draw and on by Prediction's share of the display lead, limited by the estimate's uncertainty and never shorter than the late-pose window for a moving hand. Meshes SHALL read only the chain's final skeleton.

#### Scenario: Replay of a recorded wrist
- **WHEN** the recorded wrist timelines of the PC's check run through Smoothing at Prediction 100%
- **THEN** the moving drawn wrist's jitter is at most 3.8 mm with the next-refresh present and 5.4 mm with the default present, and its lag is within 1 mm of the shipped page filter's
