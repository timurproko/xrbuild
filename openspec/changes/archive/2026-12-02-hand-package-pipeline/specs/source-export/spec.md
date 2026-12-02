## ADDED Requirements

### Requirement: Desktop export resolves the same native CPU hand prerequisites

Desktop-native export SHALL resolve the same frozen hand provider/profile, supported CPU mesh and prerequisites as embedded hosted delivery through the shared resolver. Native payload bytes SHALL retain their verified inventory independently of app-source pruning. Unsupported mode/context, missing distributed prerequisites or non-neutral native content SHALL block export rather than claim a degraded working hand.

#### Scenario: Supported hand export
- **WHEN** a Desktop-native export requests a supported CPU mesh
- **THEN** its selected native closure requires the provider/config/calibration/libraries, distributable CPU mesh runtime and notices with relative launch metadata
- **AND** unavailable or nonportable distributed prerequisites prevent publishing a ZIP

#### Scenario: Correction-enabled export
- **WHEN** a Desktop-native export has enabled correction
- **THEN** it proceeds without correction and explicitly reports that omission instead of refusing or claiming correction active

#### Scenario: Non-CPU export
- **WHEN** a Desktop-native export requests a non-CPU mesh preset
- **THEN** the shared resolver refuses with CPU/other-preset guidance without projecting settings

#### Scenario: Export is not online packaging
- **WHEN** the saved package Embed setting is off
- **THEN** Desktop-native export resolves an embedded local context independent of that package choice

#### Scenario: Runtime operational folders
- **WHEN** an approved verified native runtime requires test/build-folder files
- **THEN** app-source pruning does not remove them after verification

#### Scenario: Renamed branded binary
- **WHEN** a native binary is renamed but retains prohibited author paths/markers
- **THEN** export still fails without binary patching or a source-branding waiver

#### Scenario: Source rebuild versus offline runtime
- **WHEN** export reports prerequisite readiness
- **THEN** included runtime prerequisites and separate JavaScript rebuild requirements remain distinct, without claiming a fresh registry install is offline
