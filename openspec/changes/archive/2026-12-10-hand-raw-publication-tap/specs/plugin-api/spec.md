## ADDED Requirements

### Requirement: Versioned raw hand publication capability

The published plugin API SHALL define the version-one raw-publication capability, provenance, events, limits and validators, with additive runtime exports pinned in its surface inventory. Selected extensions SHALL receive only an owner-scoped rawHandPublicationsV1 context when the complete core implementation works. Missing target support SHALL remain explicit; plugins SHALL NOT use private core imports or browser ingress as fallback.

#### Scenario: Plugin consumes an existing source
- **WHEN** a selected enabled extension uses the published version-one capability for a current source
- **THEN** it can discover freshness and consume validated owned publications plus explicit gap/terminal events without a core implementation path or device start

#### Scenario: Version or runtime unsupported
- **WHEN** the capability version is unsupported or the active native runtime lacks a working raw-publication path
- **THEN** the operation is unavailable with a reason rather than being inferred from a run flag, native channel or library UI

#### Scenario: Public surface changes
- **WHEN** core adds the capability's public runtime exports and types
- **THEN** the additive package revision and exact surface inventory are updated while PLUGIN_API_VERSION remains compatible and browser imports remain Node-free
