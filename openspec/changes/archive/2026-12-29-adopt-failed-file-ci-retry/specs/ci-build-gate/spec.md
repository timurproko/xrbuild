## ADDED Requirements

### Requirement: Failed-file retries use the current default branch without moving the pull request

The CI caller SHALL accept a failed pull request run ID on a manual dispatch from the default branch. It SHALL use the shared planner to select recorded failures from the configured control-panel test step and check out the pinned test merge. Only the shared aggregate SHALL publish a successful `CI required` on the unchanged pull request head after the retry passes and the snapshot is still current.

#### Scenario: An eligible control-panel file failed
- **WHEN** a completed first-attempt pull request run failed only in the configured control-panel test step and the shared planner confirms a current clean merge
- **THEN** the retry runs only the files in the failed group reports on that merge and publishes no footprints
- **AND** a passing retry can satisfy `CI required` through the same GitHub Actions check app without changing the branch or protection

#### Scenario: The retry cannot certify the pull request
- **WHEN** the shared planner refuses the retry, a selected test fails again, or the head or base changes before publication
- **THEN** the retry does not replace the required result and does not publish `CI required` on the default branch

#### Scenario: Manual CI runs without a retry request
- **WHEN** the CI workflow is dispatched without a failed run ID
- **THEN** it retains the existing full plan, footprint recording, and aggregate check
