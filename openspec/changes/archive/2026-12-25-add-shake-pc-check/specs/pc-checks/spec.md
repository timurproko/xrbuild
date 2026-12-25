## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `13` at the menu
- **THEN** the script names the checks 1 to 12 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The shake check compares the hand's paths to the screen by speed

The shake check SHALL start the app five times in one run, each for 60 s with the hand timeline, and change no saved setting: with no correction layer and Sync render with tracking off; with no layer and Sync on at Render 45, Tracking 60 and Rate step 10; and with Smoothing alone at Prediction 0%, 50% and 100% with Sync off. It SHALL print one table with a column per variant and no verdict.

#### Scenario: Five variants in one log
- **WHEN** a person runs `pc-checks.cmd shake`
- **THEN** one log holds the five columns and five hand timeline exports sit beside it

#### Scenario: What each column gives
- **WHEN** the log is read
- **THEN** each column has the hand tracker's wrist jitter by speed (bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s), the drawn wrist's jitter moving (over 0.3 m/s) and still, wrist steps, lag, the age of the pose a draw used at the sample and at the display target, refreshes that repeated a picture, page and tracking fps, the tracker's pass times and hands lost

#### Scenario: Layers set for one run
- **WHEN** a variant runs Smoothing at Prediction 50%
- **THEN** the panel's run-bound settings turn every other layer off and Smoothing on with that Prediction, and no saved preset is written

#### Scenario: A host without wrist records
- **WHEN** a hand timeline holds no tracker wrist
- **THEN** its column shows no jitter figure and the log says to use Update, then Rebuild

### Requirement: The hand timeline summary gives the hand tracker's wrist jitter by speed

Every hand timeline summary SHALL give, above its wrist steps line, the root mean square distance of each tracker wrist from the quadratic through the 7 poses around it, in mm with the number of wrists, for the speed bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s. A window spanning more than 140 ms SHALL give none.

#### Scenario: A hand moving at every speed
- **WHEN** the summary reads a timeline of a hand moving from rest to over 0.8 m/s
- **THEN** the line gives six readings that rise with speed

#### Scenario: A host without wrist records
- **WHEN** the export comes from a host built before wrist records
- **THEN** the line says the host records no wrist and to use Update, then Rebuild
