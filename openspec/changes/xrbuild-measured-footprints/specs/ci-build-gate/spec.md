## MODIFIED Requirements

### Requirement: The nightly run records footprints and runs every job

The scheduled run SHALL plan every job, including the Host build and tests. Each control-panel group, the Node tests and the embedded owner tests SHALL record their test files' footprints, and a browser test's footprint SHALL include the repository files its page was served; the merged map is the planner's input for the next run. A manual dispatch SHALL plan every job and record no footprints.

#### Scenario: Nightly footprints
- **WHEN** the scheduled run completes
- **THEN** a merged footprint map is uploaded for the planner to read

#### Scenario: Browser-served modules
- **WHEN** the nightly runs a browser test whose page the panel serves a UI module to
- **THEN** that module's path is in the browser test's footprint, so a change to it reaches the test

#### Scenario: Node and embedded tests
- **WHEN** the nightly runs the Node tests and the embedded owner tests
- **THEN** each of their test files has a footprint of repository paths, with embedded sources named by their repository path rather than their copy

## ADDED Requirements

### Requirement: Control-panel groups are balanced by a measured duration map

The planner SHALL balance the control-panel groups by the committed map of measured seconds per test file, and every control-panel group SHALL upload the duration it measured for each file it ran, so the map can be refreshed from any run that ran every file.

#### Scenario: A full plan
- **WHEN** a plan runs every control-panel file
- **THEN** each group's files are balanced by the committed durations, and a file missing from the map counts as the median

#### Scenario: Refreshing the map
- **WHEN** the group duration artifacts of a full run are merged
- **THEN** the committed map lists every file once, with the longer time for a file measured twice
