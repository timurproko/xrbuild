## MODIFIED Requirements

### Requirement: The hand appearance check uses the app's Headset Hands preset

Check 20, `handlook`, SHALL have two parts, the Hands preset in VR and in MR. Each SHALL launch the disposable copy with Hands as its only input and the part's mode, naming no preset, so the run uses the preset the app's Headset Hands tab shows. Once the app draws, it SHALL log that preset's name locally, ask the wearer to compare the app's fingers and wrist edge with the Quest's own hands, and ask for a touch with each hand.

#### Scenario: Workspace without Hands presets

- **WHEN** the workspace lists no Hands presets and the app has none chosen
- **THEN** both parts run with the base default hands and the log names Default, without stopping for a missing preset

#### Scenario: No preset chosen for the app

- **WHEN** the workspace lists Hands presets and the app's Headset Hands tab has no saved choice
- **THEN** the run uses the first listed preset and the log names it

#### Scenario: Preset chosen for the app

- **WHEN** the app's Headset Hands tab has a saved preset
- **THEN** the run keeps that preset and the log names it, and no other preset is substituted

#### Scenario: Reference and observations

- **WHEN** a part runs
- **THEN** its app draws before any question, and the wearer is then asked, each in one short sentence, to look at the Quest's own hands in the Quest menu, how the app's fingers and wrist edge look next to them, and whether a touch with the left and the right hand responded

#### Scenario: Quest menu over the running app

- **WHEN** the frame lease lapses while the wearer has the Quest menu open over the app
- **THEN** the step goes on to its next question and keeps its answers, and the lapse is not a failure

#### Scenario: Shareable reading

- **WHEN** the run's readings enter the shareable report
- **THEN** the preset appears only as a hashed identity and its name stays in the local log

## ADDED Requirements

### Requirement: Headset tests replace the waiting text when the app draws

While a headset Debug Test waits for its app, the dialog SHALL name the panel's start stage in a few plain words, such as "Put on the headset". The moment the panel confirms the app's first drawn frame, the dialog SHALL show the launching test's own short text instead, so no waiting text stays up over a drawing app. A text about a setting SHALL show only the setting's name and value. The log's start stage names SHALL stay as they are.

#### Scenario: Render step draws

- **WHEN** a Headset Render variants step's app draws its first frame
- **THEN** the dialog shows that step's setting and value, such as "Anti-aliasing: On", in place of the waiting text

#### Scenario: Render change while the app runs

- **WHEN** the Render step that changes settings while the app runs makes a change
- **THEN** the dialog shows only that setting and its new value, such as "Render scale: 150%"

#### Scenario: Every headset test

- **WHEN** any headset test that waits for its app through the panel's run state sees the first drawn frame
- **THEN** its own text replaces the waiting text before the test reads, asks or records anything else
