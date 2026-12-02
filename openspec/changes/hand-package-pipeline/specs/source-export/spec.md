## ADDED Requirements

### Requirement: Desktop export resolves the same native hand prerequisites

A Desktop-native export SHALL resolve the same frozen hand provider, profile, authored mesh mode and prerequisite closure as embedded hosted delivery, through the shared resolver. Native payload bytes SHALL retain their verified inventory independently of app-source pruning. Unsupported context, correction, missing prerequisite or non-neutral native content SHALL block export rather than produce a degraded working-hand claim.

#### Scenario: GPU hand export
- **WHEN** a Desktop-native export requests a Hand preset with GPU mesh and correction Off
- **THEN** its selected native closure requires verified GPU generation, compatible CPU base, provider models/config/libraries and notices with package-relative mode/launch metadata
- **AND** unavailable or nonportable prerequisites prevent a ZIP from being published

#### Scenario: Export is not online packaging
- **WHEN** a Desktop-native export is requested while the app's package Embed setting is off
- **THEN** the export resolves an embedded local native hand context rather than inheriting the published-URL package mode

#### Scenario: Runtime test-folder dependency
- **WHEN** a verified approved native runtime requires operational files under a test or build folder
- **THEN** app-source pruning does not remove those inventoried runtime files after native verification

#### Scenario: Renamed branded binary
- **WHEN** a native binary is renamed but retains prohibited build-tool markers or author paths
- **THEN** export still fails the source leak gate without binary string rewriting or a new branding waiver

#### Scenario: Source rebuild versus offline runtime
- **WHEN** source-export delivery reports its prerequisite readiness
- **THEN** it distinguishes included native runtime prerequisites from the separately documented JavaScript source-rebuild requirements and does not claim that a fresh registry installation is offline
