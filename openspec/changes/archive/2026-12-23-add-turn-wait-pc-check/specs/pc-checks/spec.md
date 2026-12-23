## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `9` at the menu
- **THEN** the script names the checks 1 to 6 and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

## ADDED Requirements

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

The `turn` check SHALL record the cameras as the record check does, then run the workspace's `pnpm bench:hands turn` on that recording for TensorRT and CUDA, each with the tracker's turn wait off, then on, with Sync render with tracking on at Render 45, Tracking 60 and Rate step 10. It SHALL write into one log the comparison table, each run's rates and turn wait totals, and whether the wait helps on each engine.

#### Scenario: Every variant from one recording

- **WHEN** the person runs `pc-checks.cmd 6`
- **THEN** the script records the cameras with the still, slow and fast prompts, runs `bench:hands turn` on that recording for TensorRT and CUDA with nothing switched by hand, and the log gives the table, a line per run with tracking fps, page fps and turn wait totals, and the verdict per engine

#### Scenario: Host or hand tracker needs Rebuild

- **WHEN** the panel reports the host is not built, or a hand tracker plugin build older than its source
- **THEN** the check stops before opening the cameras and its log says to press Rebuild in the panel

#### Scenario: Workspace that cannot replay

- **WHEN** the workspace's `bench:hands` has no `turn` command, or Ascendis has no build
- **THEN** the check stops before opening the cameras and its log names the step to take
