## ADDED Requirements

### Requirement: Embedded Headset package checks Headset Setup before copying

The Embedded Headset package test SHALL check the same prerequisites as Build > Headset > Setup in the same workspace before copying UI Kit. The test SHALL reuse Setup's rows, licence acceptance and installation jobs and resume the same run when the prerequisites are ready. Play SHALL NOT install any prerequisite.

#### Scenario: Only Android platform-tools is installed

- **WHEN** preparation step 1 runs in a workspace with Android platform-tools ready but Java JDK, Android SDK, Gradle, Meta's Android Browser Helper and Packaging library missing
- **THEN** step 1 stays current and the test names the missing rows from the shared Headset status
- **AND** it has created no app copy and started no install or build job

#### Scenario: Install from the test window

- **WHEN** the person views the missing rows, ticks a licence checkbox or presses Install on an eligible row
- **THEN** the checklist uses Setup's ordinary licence and install controls, and only pressing Install with the necessary acceptance starts that row's job
- **AND** closing the checklist or a failed job does not mark its row ready

#### Scenario: Setup opens from preparation

- **WHEN** the install cannot be started directly in the test window
- **THEN** the test offers a button that opens the existing Headset Setup checklist for that workspace and continues to check readiness at step 1

#### Scenario: Headset prerequisites become ready

- **WHEN** the shared status reports every prerequisite ready during step 1
- **THEN** the same run continues to copy and prepare UI Kit without another Play or Retry
- **AND** a run already stopped neither resumes nor accepts its old Install action

#### Scenario: A later preparation step fails

- **WHEN** the prerequisites passed and a later preparation step fails
- **THEN** the dialog shows one short reason for that failure, not “Finish Headset Setup” merely because the diagnostic mentions Setup
- **AND** the log and report retain the sanitized diagnostic
