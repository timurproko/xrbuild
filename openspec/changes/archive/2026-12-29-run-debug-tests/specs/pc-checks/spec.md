## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `99` at the menu
- **THEN** the script lists every available check and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: Selectable comparisons share one execution engine
The panel and CLI SHALL dispatch real checks through one registry. A check SHALL run its full ordered comparison or independently prepare a named part. A check SHALL NOT replace missing measurements or wearer observations with a pass.

#### Scenario: An independent later part
- **WHEN** a later part is selected before any other part
- **THEN** the engine prepares its prerequisites and runs only that part without requiring earlier results

#### Scenario: Full comparison
- **WHEN** all steps is selected
- **THEN** every required variant runs in order with automatic setting changes and one attributable report

#### Scenario: A stopped or stalled run
- **WHEN** preparation fails, the user stops, or a fresh frame fails to arrive
- **THEN** the engine records the stage, retires only owned work, and preserves unrelated settings and applications
