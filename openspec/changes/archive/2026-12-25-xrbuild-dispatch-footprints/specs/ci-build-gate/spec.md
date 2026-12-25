## MODIFIED Requirements

### Requirement: The nightly run records footprints and runs every job

The scheduled run and a manual dispatch SHALL plan every job, including the Host build and tests. In both, each control-panel group, the Node tests and the embedded owner tests SHALL record their test files' footprints, and a browser test's footprint SHALL include the repository files its page was served. The parts SHALL be merged whenever the plan succeeded, even when a test failed; the merged map is the planner's input for later runs.

#### Scenario: Nightly footprints
- **WHEN** the scheduled run completes
- **THEN** a merged footprint map is uploaded for the planner to read

#### Scenario: Dispatched footprints
- **WHEN** a manual dispatch of CI on `main` completes
- **THEN** a merged footprint map is uploaded for the planner to read

#### Scenario: A test group fails
- **WHEN** one control-panel group fails in a scheduled or dispatched run whose plan succeeded
- **THEN** that group's footprint part is still merged and the merged map is uploaded

#### Scenario: Pull request and push runs
- **WHEN** CI runs for a pull request or a push to `main`
- **THEN** no footprints are recorded and no map is merged

#### Scenario: Browser-served modules
- **WHEN** the nightly runs a browser test whose page the panel serves a UI module to
- **THEN** that module's path is in the browser test's footprint, so a change to it reaches the test

#### Scenario: Node and embedded tests
- **WHEN** the nightly runs the Node tests and the embedded owner tests
- **THEN** each of their test files has a footprint of repository paths, with embedded sources named by their repository path rather than their copy
