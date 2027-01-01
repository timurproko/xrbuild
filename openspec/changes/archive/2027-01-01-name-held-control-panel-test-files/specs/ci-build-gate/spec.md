## MODIFIED Requirements

### Requirement: Control-panel test worker stalls fail by name

The control-panel test runner SHALL enforce a deadline for each test file outside the file's event loop, from its worker's start until Node's test runner has finished with the file. If the file exceeds its deadline, the runner SHALL report the file, end its stalled worker or the processes it left holding its output, name them, and record a failure before relying on the CI job deadline. Each group's test step SHALL end before the job limit.

#### Scenario: An active test stops making progress
- **WHEN** a control-panel test worker is still executing at its deadline
- **THEN** the CI log names the stalled file and the failed-file artifact lists it

#### Scenario: A test leaves a resource open after reporting its result
- **WHEN** the worker reaches the deadline without exiting
- **THEN** the group reports a failure for that file instead of waiting for job cancellation

#### Scenario: A file waits for a slot
- **WHEN** every control-panel test slot is occupied
- **THEN** a queued file's deadline does not begin until its worker starts

#### Scenario: A process the file started holds its output
- **WHEN** a file's worker has exited but a process it started still holds its output at the deadline
- **THEN** the runner ends that process, the CI log and the failed-file artifact name the file and the ended process,
  and the files queued after it run

#### Scenario: A group runs past its step limit
- **WHEN** a control-panel group's test step reaches its limit
- **THEN** the step fails before the job limit, the job uploads its failed tests and GitHub keeps its log
