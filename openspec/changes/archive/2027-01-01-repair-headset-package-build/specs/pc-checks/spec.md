## ADDED Requirements

### Requirement: Failed headset package jobs retain diagnostics

A failed embedded headset package job SHALL record its final state, error and every job output line in the redacted run log included in the saved failure archive. A refused request SHALL record its status and error.

#### Scenario: Package job fails
- **WHEN** the embedded headset package job fails
- **THEN** the run log and saved failure archive retain all of its output lines with private details redacted

#### Scenario: Package request is refused
- **WHEN** the package request is refused before a job starts
- **THEN** the run log and saved failure archive retain the redacted refusal status and error
