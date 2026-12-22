## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `9` at the menu
- **THEN** the script names the checks 1 to 5 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The eyewidth check compares Eye width Full and Panel in one run

The `eyewidth` check SHALL start the app once and switch Eye width to Full, then Panel, for that run only, holding each for 40 s while sampling page fps, hand tracking fps and the drawn eye size. It SHALL then keep Panel on screen and ask what the person sees, and write both readings, their difference and the answer into one log.

#### Scenario: Both widths in one run

- **WHEN** the person runs `pc-checks.cmd 5`
- **THEN** the app runs at Full for 40 s and at Panel for 40 s with no setting switched by hand, the app's saved Eye width is unchanged, and the log gives page fps, hand fps and drawn eye size for each

#### Scenario: Comparing before answering

- **GIVEN** the readings are done and the app shows Panel
- **WHEN** the person presses Enter alone, then types what they saw
- **THEN** the app switches to Full, the typed answer ends the check and the log records it with the Eye width on screen

#### Scenario: Display that shows each eye whole

- **WHEN** the page reports a shown eye width that is not below its page eye width
- **THEN** the results say Panel draws the same as Full on that display

#### Scenario: Unattended run

- **WHEN** the check runs with `XRB_PC_CHECKS_UNATTENDED=1`
- **THEN** it asks nothing and the results say the question was not asked

### Requirement: The pacing summary follows the host's states

The log's host pacing summary SHALL read pacing and Sync render with tracking lines whether the host names tracking rates in fps or in Hz, and SHALL start a new state at each Sync render with tracking line and each Eye width line the page logs.

#### Scenario: Pacing per Sync and Eye width state

- **WHEN** host.log holds pacing reports in fps before and after a Sync render with tracking line and an Eye width Panel line
- **THEN** the summary gives the median page fps, tracking fps and pass time for each of those states
