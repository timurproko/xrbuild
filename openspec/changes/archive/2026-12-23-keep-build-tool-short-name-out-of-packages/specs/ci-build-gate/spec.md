## ADDED Requirements

### Requirement: CI scans each produced archive

The public build CI job SHALL extract each ZIP a desktop or source target produced and scan every file in it with the
package check's marker rule, after the target wrote it, and SHALL fail the pull request when any file in it carries the
build tool's name.

#### Scenario: A target writes a marked file after verification
- **WHEN** a produced ZIP holds a file that carries the build tool's name
- **THEN** the public build job fails and names that file

## MODIFIED Requirements

### Requirement: Gates are proven by negative fixtures

CI SHALL include fixtures that plant a marker, the build tool's short name on its own, an absolute path and an
undeclared file, and SHALL expect each to be refused.

#### Scenario: Gate regression
- **WHEN** a change stops the gate from refusing a planted marker
- **THEN** the negative fixture test fails

#### Scenario: Short name planted
- **WHEN** a fixture plants the short name as a library export or as a JSON key
- **THEN** the gate refuses it and names the file
