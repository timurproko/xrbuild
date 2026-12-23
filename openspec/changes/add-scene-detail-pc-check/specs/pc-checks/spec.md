## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `9` at the menu
- **THEN** the script names the checks 1 to 7 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The scene check compares Scene detail High, Medium and Low

The `scene` check SHALL run the app named by `--app`, Ascendis by default, once for each of Scene detail High, Medium and Low, switching the level through the panel's temporary settings for that run only and holding each for 40 s while sampling page fps, frame time and hand tracking fps. It SHALL write into one log, per level, those rates, the hand delay from camera to display, and the GPU load of the busiest GPU engine where Windows gives it, then a verdict naming how much Medium and Low sped hands up against High. An app without a `sceneDetail` App setting SHALL end the check with a message saying so, before the app starts.

#### Scenario: Scene detail levels in one session

- **WHEN** the person runs `pc-checks.cmd 7`
- **THEN** Ascendis runs at High, Medium and Low for 40 s each with no setting switched by hand, its saved Scene detail is unchanged, and the log gives page fps, hand fps, hand delay and GPU load per level and a verdict

#### Scenario: App without Scene detail

- **WHEN** the person runs `pc-checks.cmd 7 --app Launcher` and Launcher declares no `sceneDetail` App setting
- **THEN** the log says Launcher has no Scene detail App setting, naming Ascendis as an app that has one, and the check starts and switches nothing

#### Scenario: No hand tracked at High

- **WHEN** hand tracking reports no rate at High
- **THEN** the verdict says there is none and to run the check again with a hand moving
