## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `11` at the menu
- **THEN** the script names the checks 1 to 10 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The present check compares the present option off and on

The present check SHALL start the app twice in one run with Sync render with tracking off, first with the host's present option off and then on, each with the hand timeline, and SHALL print for both the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and the display refreshes that repeated a picture, then a verdict. It SHALL change no saved setting and say not tested when the host did not take the option.

#### Scenario: Both variants in one log
- **WHEN** a person runs `pc-checks.cmd present`
- **THEN** one log holds both variants' readings side by side and a verdict, and two hand timeline exports sit beside it

#### Scenario: A host without the option
- **WHEN** the host's log has no line saying it presented at the next refresh for the option-on run
- **THEN** the verdict says not tested and names what to do

#### Scenario: Unattended against a local panel
- **WHEN** the check runs with `XRB_PC_CHECKS_UNATTENDED=1` and `--port` naming a local panel
- **THEN** it completes without prompts and writes its log
