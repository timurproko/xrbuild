## ADDED Requirements

### Requirement: Tracker tuning sweeps run unattended

One start in Debug Tests SHALL run a Tracker tuning batch for the selected engine, replaying the same kept Camera recording as a series of cases under five minutes each. Each case SHALL run selected variants at one rate without a camera operator. The batch SHALL be stoppable between cases and save one result per engine, with comparisons against the matching reference and baseline and any incomplete comparisons named.

#### Scenario: An unattended sweep has a kept recording
- **WHEN** a person starts a Tracker tuning batch with a kept Camera recording
- **THEN** it uses that recording for every variant at both rates without waiting for any operator input
- **AND** no sweep case is offered as a test over the time limit

#### Scenario: A person stops before the next case
- **WHEN** a person stops the batch between cases
- **THEN** the next case does not start and one saved result identifies which cases did not finish

#### Scenario: A replay fails or exceeds its case budget
- **WHEN** a case cannot finish within its time budget or returns unusable results
- **THEN** the report marks the missing case and does not issue a complete verdict for the affected comparison

### Requirement: Turn wait measures whether a shorter replay stays comparable

One Play in Debug Tests SHALL compare the 40- and 60-second Turn wait windows using the same kept Camera recording and the same case runner as the Tracker tuning sweep. It SHALL run both sides of each duration on both engines as separate cases under five minutes each and save one result with timings and verdicts only. The ordinary tests SHALL retain 60-second measurements unless the saved comparison passes.

#### Scenario: Both measurement windows give comparable results
- **WHEN** both engines give comparable tracking and page rates, with the same verdict at each duration
- **THEN** the saved comparison shows that the shorter measurement is comparable on both engines

#### Scenario: A deliberate short deadline
- **WHEN** validation runs the timeout probe with a limit shorter than its measurement
- **THEN** the saved result shows that the probe ended without a verdict and that a normal case finished inside its 270-second budget

#### Scenario: A measurement case times out or is incomplete
- **WHEN** any case runs out of time or cannot be measured reliably
- **THEN** the comparison does not pass and names the missing result without offering a verdict for the affected comparison

## MODIFIED Requirements

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

Turn wait SHALL be a batch per inference engine, replaying the newest kept Camera recording listed in Prerequisites. It SHALL measure the wait off and on as separate cases under five minutes with Sync render at Render 45, Tracking 60 and Rate step 10. Each side SHALL keep its 60-second measurement, warm-up and cooling. The saved log SHALL show the table, rates, turn wait totals and verdict. Incomplete or out-of-budget measurements do not produce a verdict.

#### Scenario: Every variant from one recording
- **WHEN** the person runs a Turn wait test in Debug Tests with a Camera recording kept
- **THEN** the test records nothing, runs `bench:hands turn` on the newest kept recording for its engine with nothing switched by hand, and the log gives the table, a line per run with tracking fps, page fps and turn wait totals, and the verdict for that engine

#### Scenario: Host or hand tracker needs Rebuild
- **WHEN** the panel reports the host is not built, or a hand tracker plugin build older than its source
- **THEN** the test stops before it closes any app or replays, and its log says to press Rebuild in the panel

#### Scenario: Hand tracker without its bench exe
- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the test stops at its preflight step, before it closes any app, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

#### Scenario: Bench exe found
- **WHEN** `XRB_TRACKER_BENCH_EXE` names an existing file, or the workspace's `plugins/input-tracker/bin` holds `input-tracker-bench.exe`
- **THEN** the preflight logs that file and the test goes on to replay

#### Scenario: Workspace that cannot replay
- **WHEN** the workspace's `bench:hands` has no `turn` command, or Ascendis has no build
- **THEN** the test stops before it closes any app and its log names the step to take

#### Scenario: No kept recording
- **WHEN** no Camera recording result keeps its recording
- **THEN** Prerequisites shows Camera recording with Run Camera recording first, and Play does not start the test

#### Scenario: An app running at Play
- **WHEN** XR Build runs an app when the test is about to replay
- **THEN** the test asks whether to close it, so the replays have the graphics card to themselves, and No ends the test before it replays

#### Scenario: Time or data runs out
- **WHEN** either case cannot finish within its time budget or cannot measure both sides reliably
- **THEN** it stops and the log says why no verdict was produced

### Requirement: The tune check compares every tracker setting from one recording

Tracker tuning in Debug Tests SHALL compare fresh frames off and on in one test per engine, replaying the newest kept Camera recording with `bench:hands fresh`. The log SHALL end with a keep or change line with the supporting numbers and, for the optimized engine, whether the hand models ran on it.

#### Scenario: Every comparison from one recording
- **WHEN** the person runs a Tracker tuning test in Debug Tests with a Camera recording kept
- **THEN** the test records nothing, runs its one `bench:hands fresh` call on the newest kept recording unattended, and the last lines of the log are the verdict line of each setting it compared and, for the optimized engine, the engine confirmation line

#### Scenario: Command the workspace does not have
- **WHEN** the workspace's `bench:hands` has no `fresh` command
- **THEN** Prerequisites lists bench:hands with Update for the test that uses it, and a test started without it stops before it closes any app, its log saying in plain words what to do

#### Scenario: One comparison stops
- **WHEN** the test's `bench:hands` call exits with an error
- **THEN** the test stops and its log names the call and its last lines

#### Scenario: No replay command at all
- **WHEN** the workspace's `bench:hands` has no replay commands
- **THEN** the test stops before it closes any app and its log names the step to take

#### Scenario: No kept recording
- **WHEN** no Camera recording result keeps its recording
- **THEN** Prerequisites shows Camera recording with Run Camera recording first, and Play does not start the test

#### Scenario: An app running at Play
- **WHEN** XR Build runs an app when the test is about to replay
- **THEN** the test asks whether to close it, so the replays have the graphics card to themselves, and No ends the test before it replays

#### Scenario: Hand models fell back to CUDA
- **WHEN** a TensorRT test's replay reports that the hand models ran on CUDA
- **THEN** the TensorRT line says no, with the benchmark's note, and the run reads incomplete for want of a TensorRT reading
