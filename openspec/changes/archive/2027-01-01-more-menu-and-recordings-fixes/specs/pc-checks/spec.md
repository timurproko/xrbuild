## MODIFIED Requirements

### Requirement: The hand appearance check uses the app's Headset Hands preset

Check 20, `handlook`, SHALL have two parts, the Hands preset in VR and in MR. Each SHALL launch the disposable copy with Hands as its only input and the part's mode, naming no preset, so the run uses the preset the app's Headset Hands tab shows. Once the app draws, it SHALL log that preset's name locally, ask only what the preset can show, calling the Quest's own hands Meta hands, and ask for a touch with each hand, each as one short question with plain answers.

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

- **WHEN** a part runs with a preset that draws a hand mesh
- **THEN** its app draws before any question, and the wearer is then asked Open the Quest menu: do you see the Meta hands?, whether the wrist edge and the bent fingers are the same as the Meta hands, and whether a touch with the left and the right hand responds

#### Scenario: A skeleton preset

- **WHEN** a part runs with a preset that draws only a skeleton or joints, such as UI Kit's
- **THEN** the wearer is asked You should see skeleton hands: do they bend with your fingers?, then for a touch with each hand, and is not asked about the Meta hands or the wrist edge
- **AND** the part's result records the Meta hands and the wrist edge as not applicable, so the run can end done

#### Scenario: Meta hands not seen

- **WHEN** the wearer answers No to seeing the Meta hands
- **THEN** the part asks no comparison and the run reads incomplete, saying the Meta hands were not seen

#### Scenario: Quest menu over the running app

- **WHEN** the frame lease lapses while the wearer has the Quest menu open over the app
- **THEN** the step goes on to its next question and keeps its answers, and the lapse is not a failure

#### Scenario: Shareable reading

- **WHEN** the run's readings enter the shareable report
- **THEN** the preset appears only as a hashed identity and its name stays in the local log

## REMOVED Requirements

## REMOVED Requirements

### Requirement: The headset stereo photos test logs whether the Quest syncs each photo to the Meta account

**Reason**: The reading served only the Recordings note about the headset's copy, which is removed.

**Migration**: None. Headset stereo photos keeps its photo checks and no longer logs media sync or asks about meta.com/gallery.
