## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `16` at the menu
- **THEN** the script names the checks 1 to 15 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The wake check reports only what the run log shows

Check 15, `wake`, SHALL let the headset sleep, press Play over the cable without touching the headset, and measure whether an app survives the headset sleeping again after the proximity sensor is handed back. Each result line SHALL be qualified by the run log: an asleep reading before Play, the put-on, an awake reading, the hand-back, and whether Enter had to be pressed by hand.

#### Scenario: Headset read as awake before Play

- **WHEN** the log shows no asleep reading before Play
- **THEN** the result says waking was not exercised rather than that Play woke the headset

#### Scenario: Cable run ends early

- **WHEN** the cable run ends before the headset slept again
- **THEN** the result says survival was not measured

### Requirement: A finished run keeps the survival result

A run that ends SHALL NOT discard the survival result, and the panel's run state SHALL be kept apart from the wearer's answer.

#### Scenario: Run ends after the wearer answered

- **WHEN** the run ends after the wearer reported whether the app survived
- **THEN** the survival result is still reported

