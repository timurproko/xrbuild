## MODIFIED Requirements

### Requirement: Failed-file retries use the current default branch without moving the pull request

A ready pull request's failed CI run SHALL be retried by re-running all jobs of that same pull request run, not by a manual dispatch. The shared planner SHALL select only the failed files recorded in the configured control-panel test step and test them on a verified merge of the unchanged head with the live default branch. That attempt's own `CI required` job SHALL pass only after those files pass and the snapshot is still current.

#### Scenario: An eligible control-panel file failed
- **WHEN** all jobs of a pull request run are re-run and its completed first attempt failed only in the configured control-panel test step
- **THEN** the new attempt runs only the files in the failed group reports, on a merge of the unchanged head with the live default branch, and publishes no footprints
- **AND** a passing attempt satisfies `CI required` through its own native job without changing the branch or protection

#### Scenario: The first attempt's artifacts are no longer served
- **WHEN** GitHub no longer serves the first attempt's plan or a failed group's report
- **THEN** the planner reads them from the first attempt's verified `CI required` job log and holds them to the same checks as artifacts
- **AND** evidence missing or incomplete in both places refuses the retry

#### Scenario: The retry cannot certify the pull request
- **WHEN** the shared planner refuses the retry, a selected test fails again, or the head or base changes before `CI required` verifies the attempt
- **THEN** that attempt's `CI required` fails and no separate run replaces it

#### Scenario: Manual CI runs without a retry request
- **WHEN** the CI workflow is dispatched manually
- **THEN** it takes no failed run ID and retains the existing full plan, footprint recording, and aggregate check
