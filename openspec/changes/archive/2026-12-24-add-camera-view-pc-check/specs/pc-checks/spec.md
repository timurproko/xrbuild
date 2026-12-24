## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `10` at the menu
- **THEN** the script names the checks 1 to 9 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

### Requirement: The pacing summary follows the host's states

The log's host pacing summary SHALL read pacing and Sync render with tracking lines whether the host names tracking rates in fps or in Hz, and SHALL start a new state at each Sync render with tracking line, each Eye width line the page logs and each camera images line the host logs. A check that runs the app more than once SHALL give each run's pacing under that run's name.

#### Scenario: Pacing per Sync and Eye width state

- **WHEN** host.log holds pacing reports in fps before and after a Sync render with tracking line and an Eye width Panel line
- **THEN** the summary gives the median page fps, tracking fps and pass time for each of those states

#### Scenario: Pacing before and after the camera images switch

- **WHEN** the host.log of the camera view on run holds pacing reports before and after a `camera images on` line
- **THEN** the summary names that run and gives the reports before the line and after it as two states

## ADDED Requirements

### Requirement: The cameraview check compares tracking with the camera view off and on

The `cameraview` check SHALL run the app with the camera view off, then on, for 60 s each in its own run, switching the view for that run only, and log each run's page fps, hand fps and each camera's frames a second from the last 30 s of its hand timeline. Its verdict SHALL say whether tracking fps with the view on is within 5% of off and whether each camera gives 57 to 63 frames a second in both. The check SHALL stop before the app starts when a build needs Rebuild.

#### Scenario: Camera view off and on in one session

- **WHEN** the person runs `pc-checks.cmd 9`
- **THEN** the app runs with the camera view off, then on, for 60 s each with no setting switched by hand, and the log gives page fps, hand fps and each camera's frames a second per run and a verdict on tracking fps and camera frames

#### Scenario: Cameras card open during the view off run

- **WHEN** host.log of the camera view off run says the host streamed the camera images
- **THEN** the log says a Cameras card showed them, so that run is not a reading with the view off, and to close the card and run the check again

#### Scenario: App with no camera input

- **WHEN** the panel refuses to switch the camera view because the app has no camera input
- **THEN** the log says the app has no camera view to switch and to run the check with an app whose hands come from the hand tracker

#### Scenario: Hand tracker needs Rebuild

- **WHEN** the panel reports that the hand tracker build is older than its source
- **THEN** the check stops at its second step, naming the changed file and saying to press Rebuild, and starts no app
