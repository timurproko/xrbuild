## ADDED Requirements

### Requirement: Hosted hand targets expose reconstructable output

A hosted Hand target SHALL provide a reviewed format adapter that reconstructs its actual final installed namespace for closure reconciliation before publication. Expected paths and SHA-256 SHALL derive from verified inputs, not a target-supplied success receipt. Targets without supported reconstruction SHALL refuse with actionable migration guidance before producing a purportedly complete Hand package.

#### Scenario: Portable folder ZIP
- **WHEN** a Desktop Hand target creates its final ZIP
- **THEN** readback of that ZIP accounts for every expected installed path and file hash before versioned publication

#### Scenario: Hashed container names
- **WHEN** a target stores payloads under hashed container names or a format-native weaker digest
- **THEN** its adapter reconstructs the destination path map and independently checks the installed bytes with closure SHA-256

#### Scenario: Ambiguous container metadata
- **WHEN** a container has conflicting path records, duplicate destinations, unsafe paths or an unreadable member
- **THEN** the target fails with a bounded diagnostic and leaves earlier published output intact

#### Scenario: Legacy Hand target lacks an adapter
- **WHEN** a previous-contract hosted Hand target cannot reconstruct its final hand payload
- **THEN** Build refuses with target-update guidance instead of treating staged bytes or a warning as final package acceptance

#### Scenario: Existing unrelated target
- **WHEN** a non-Hand compatibility target or a web-only target uses its existing supported delivery path
- **THEN** this hosted Hand contract does not impose native payloads or remove its existing integrity checks
