## ADDED Requirements

### Requirement: Rebuild reports step durations

A Rebuild job SHALL write to its log how long each prepared step and each of its main parts took, and SHALL end with one line giving the total and the time per step. A step that fails or is cancelled SHALL report the time until it stopped. Reporting durations SHALL NOT change what Rebuild prepares.

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild prepares application components and the host
- **THEN** its log holds a duration line for each of them and for their parts, and a final line with the total

#### Scenario: A step fails
- **WHEN** a package build fails during Rebuild
- **THEN** the log states how long that step ran before the failure, and the job fails as before
