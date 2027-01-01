## ADDED Requirements

### Requirement: Every Debug test reports one row for the whole test
Each Debug test SHALL report the substeps of all the steps it runs as one row: the row's length, the substep reached, and the range the current step covers. This row replaces the per-step count the run reported before.

#### Scenario: A test with several steps
- **WHEN** a test runs two steps of three and four substeps
- **THEN** the run reports seven substeps, and the current step's range inside them, and the row stays in the saved run after it ends
