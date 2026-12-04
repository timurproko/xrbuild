# Build pipeline delta

## ADDED Requirements

### Requirement: Published hand admission is frozen at Build
A hosted online Hand package SHALL freeze a versioned admission record containing canonical published HTTPS URL, exact origin, stable app identity and exact document route alongside its provider/profile/mesh snapshot. The launch URL and admission record SHALL agree. Build SHALL reject credentials, unsafe or ambiguous addresses and inconsistent records without changing previous output. No ephemeral mesh capability SHALL be serialized.

#### Scenario: Canonical published Hand app
- **WHEN** a Hand app with supported CPU mesh is built with Embed off
- **THEN** its selected publication identity and canonical HTTPS URL, origin and exact route are frozen with the same provider/profile/mesh configuration and included in artifact reconciliation
- **AND** the tracker and mesh runtime remain packaged locally

#### Scenario: Snapshot changes after resolution
- **WHEN** publication identity, address or preset settings change after the package snapshot is frozen
- **THEN** the target cannot adopt the new values and retains the resolved identity and matching hand snapshot

#### Scenario: Unsafe or disagreeing metadata
- **WHEN** the online address is non-HTTPS, credential-bearing, ambiguous, or inconsistent with the frozen origin, route, app identity or launch URL
- **THEN** delivery refuses before publication with neutral recovery guidance and preserves prior output

#### Scenario: Credentials are runtime-only
- **WHEN** a published Hand package or web publication is inspected
- **THEN** no host/page/consumer capability, live mesh credential or credential-bearing URL is present

#### Scenario: Embedded and no-Hand packages
- **WHEN** an embedded package or an app without Hand input is built
- **THEN** it retains its current launch and payload behavior without requiring published mesh admission metadata

## MODIFIED Requirements

### Requirement: Frozen configuration survives native delivery
Hosted delivery SHALL preserve the complete checked portable configuration, including selected provider settings, skeleton profile, mesh descriptor, published-app admission metadata when applicable and supported auxiliary settings. Role selection alone SHALL NOT replace it. Targets SHALL retain referenced payloads and relative path relationships without re-resolving author state or silently dropping fields.

#### Scenario: Settings beyond role names
- **WHEN** a hosted Hand build contains provider settings, a non-default skeleton profile and CPU mesh settings
- **THEN** the installed host receives those frozen values and the matching inventoried descriptor and assets, not a roles-only reconstruction

#### Scenario: Embed changes app content only
- **WHEN** the same supported Hand preset is packaged with either Embed value
- **THEN** provider configuration, profile and tracker/CPU mesh payloads remain identical except for declared app-content launch metadata
- **AND** online content retains its canonical HTTPS address and exact app admission record so the owning host can enable local mesh only for that selected app

#### Scenario: Frozen state changes during target work
- **WHEN** a preset or author payload changes after staging
- **THEN** the target cannot adopt it and any modification to either verified input tree still fails the build

#### Scenario: Installed admission record differs
- **WHEN** an artifact loses or changes the frozen published URL, origin, app identity or route
- **THEN** final installed-path and SHA-256 reconciliation refuses publication just as for changed provider/profile/mesh configuration
