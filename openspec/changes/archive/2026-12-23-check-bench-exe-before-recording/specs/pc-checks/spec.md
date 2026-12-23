## MODIFIED Requirements

### Requirement: The record check makes a recording for the hand benchmark

The record check SHALL close any app the panel runs and run the workspace's `pnpm bench:hands record` into a folder named after its log. During it the script SHALL prompt a still hand, slow moves and fast moves of half a metre per second or more, one third of the time each. Afterwards it SHALL log the folder's size and that the recording stays on the PC.

#### Scenario: Prompts across a 20-second recording

- **WHEN** a 20-second recording runs
- **THEN** the script asks for a still hand from 0 s, slow moves from 7 s and fast moves from 14 s

#### Scenario: Workspace without the recorder

- **WHEN** the panel's workspace has no `bench:hands` command
- **THEN** the check stops before opening the cameras and its log says why

#### Scenario: Hand tracker without its bench exe

- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the check stops before asking the person to record, makes no recording folder, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

The `turn` check SHALL record the cameras as the record check does, then run the workspace's `pnpm bench:hands turn` on that recording for TensorRT and CUDA, each with the tracker's turn wait off, then on, with Sync render with tracking on at Render 45, Tracking 60 and Rate step 10. It SHALL write into one log the comparison table, each run's rates and turn wait totals, and whether the wait helps on each engine.

#### Scenario: Every variant from one recording

- **WHEN** the person runs `pc-checks.cmd 6`
- **THEN** the script records the cameras with the still, slow and fast prompts, runs `bench:hands turn` on that recording for TensorRT and CUDA with nothing switched by hand, and the log gives the table, a line per run with tracking fps, page fps and turn wait totals, and the verdict per engine

#### Scenario: Host or hand tracker needs Rebuild

- **WHEN** the panel reports the host is not built, or a hand tracker plugin build older than its source
- **THEN** the check stops before opening the cameras and its log says to press Rebuild in the panel

#### Scenario: Hand tracker without its bench exe

- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the check stops at its preflight step, before it closes any app or asks the person to record, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

#### Scenario: Bench exe found

- **WHEN** `XRB_TRACKER_BENCH_EXE` names an existing file, or the workspace's `plugins/input-tracker/bin` holds `input-tracker-bench.exe`
- **THEN** the preflight logs that file and the check goes on to record

#### Scenario: Workspace that cannot replay

- **WHEN** the workspace's `bench:hands` has no `turn` command, or Ascendis has no build
- **THEN** the check stops before opening the cameras and its log names the step to take
