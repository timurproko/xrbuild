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
