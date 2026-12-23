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

### Requirement: The tune check compares every tracker setting from one recording

The `tune` check SHALL record the cameras once as the record check does, then run the workspace's `pnpm bench:hands` on that recording: `turn` (turn wait off and on), `fresh` (fresher frames off and on) and `sweep --latency-variants` (second-hand search, depth sample and smoothing variants), each with TensorRT and CUDA wherever the command takes an engine. It SHALL switch every variant itself. The log SHALL end with one line per setting (turnWait, freshFrames, second-hand search interval, depth sample, smoothing) saying keep or change with the numbers behind it, hand drops included, and a line saying whether the hand models ran on TensorRT.

#### Scenario: Every comparison from one recording

- **WHEN** the person runs `pc-checks.cmd 7`
- **THEN** the script records the cameras once, runs the three comparisons unattended, and the last lines of the log are the verdict line of each setting and the TensorRT line

#### Scenario: Command the workspace does not have

- **WHEN** the workspace's `bench:hands` has no `fresh` command, or its `sweep` has no `--latency-variants` option
- **THEN** the log says in plain words which comparison was not run and what to do, and the other comparisons still run and get their verdict lines

#### Scenario: One comparison stops

- **WHEN** a `bench:hands` call exits with an error
- **THEN** the log names the call and its last lines, and the other comparisons still run

#### Scenario: No replay command at all

- **WHEN** the workspace's `bench:hands` has none of `turn`, `fresh` and `sweep`
- **THEN** the check stops before opening the cameras and its log names the step to take

#### Scenario: Hand models fell back to CUDA

- **WHEN** a TensorRT replay reports that the hand models ran on CUDA
- **THEN** CUDA's readings decide each verdict and the TensorRT line says no, with the benchmark's note
