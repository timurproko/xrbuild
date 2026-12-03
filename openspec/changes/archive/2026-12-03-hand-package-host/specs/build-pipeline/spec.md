## ADDED Requirements

### Requirement: Frozen configuration survives native delivery

Hosted delivery SHALL preserve the complete checked portable configuration, including selected provider settings, skeleton profile, mesh descriptor and supported auxiliary settings. Role selection alone SHALL NOT replace it. Targets SHALL retain referenced payloads and relative path relationships without re-resolving author state or silently dropping fields.

#### Scenario: Settings beyond role names
- **WHEN** a hosted Hand build contains provider settings, a non-default skeleton profile and CPU mesh settings
- **THEN** the installed host receives those frozen values and the matching inventoried descriptor and assets, not a roles-only reconstruction

#### Scenario: Embed changes app content only
- **WHEN** the same supported Hand preset is packaged with either Embed value
- **THEN** provider configuration, profile and tracker/CPU mesh payloads remain identical except for declared app-content launch metadata
- **AND** online content retains its canonical HTTPS address without claiming published-page mesh execution before that consumer is supported

#### Scenario: Frozen state changes during target work
- **WHEN** a preset or author payload changes after staging
- **THEN** the target cannot adopt it and any modification to either verified input tree still fails the build

### Requirement: Final hosted hand payload matches the verified closure

Before publication, a hosted Hand artifact SHALL be read back and its reconstructed installed paths and SHA-256 checked against the closure-derived destination inventory. Every required file SHALL be accounted for. Missing, changed, extra, duplicate, colliding, unsafe or unverifiable payloads SHALL fail without replacing prior output. Target claims alone SHALL NOT establish successful reconciliation.

#### Scenario: Archive loses a required runtime library
- **WHEN** a target drops an inventoried runtime library, model, provider config, profile or mesh descriptor while making an archive
- **THEN** final reconciliation names the missing installed path and no new package is published

#### Scenario: Archive contents differ from staging
- **WHEN** final archive bytes change a file or contain an unexpected or duplicate managed path despite an unchanged staging fingerprint
- **THEN** reconciliation refuses the artifact rather than accepting the pre-archive tree as proof

#### Scenario: Target-owned metadata
- **WHEN** a target requires a package manifest, launcher metadata or notices alongside mapped closure files
- **THEN** those files have explicit expected destinations and checked content rather than an unrestricted extra-file exemption

#### Scenario: Large inventory and cancellation
- **WHEN** a large CPU runtime is reconciled or the build is cancelled
- **THEN** byte counts use overflow-safe sizes, work remains streamed and bounded, and incomplete verification cannot publish output
