## ADDED Requirements

### Requirement: Control-panel test worker stalls fail by name

The control-panel test runner SHALL enforce a deadline for each running test file outside the file's event loop. If the file exceeds its deadline, the runner SHALL report the file, end the stalled worker and record a failure before relying on the CI job deadline.

#### Scenario: An active test stops making progress
- **WHEN** a control-panel test worker is still executing at its deadline
- **THEN** the CI log names the stalled file and the failed-file artifact lists it

#### Scenario: A test leaves a resource open after reporting its result
- **WHEN** the worker reaches the deadline without exiting
- **THEN** the group reports a failure for that file instead of waiting for job cancellation

#### Scenario: A file waits for a slot
- **WHEN** every control-panel test slot is occupied
- **THEN** a queued file's deadline does not begin until its worker starts
