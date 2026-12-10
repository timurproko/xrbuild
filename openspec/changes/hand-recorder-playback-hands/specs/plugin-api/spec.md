# Spec Delta

## ADDED Requirements

### Requirement: Published recorded hand input capability

The plugin API SHALL publish version 1 of a target-neutral recorded input capability with discovery, adoption, ordered consumption credit, control and state reconciliation. Its checked data/types SHALL use only published entries, including a browser-safe extension context. The surface inventory SHALL pin additive exports; no private ingress or filesystem-layout dependency SHALL be required.

#### Scenario: Plugin requests a running target
- **WHEN** a selected enabled extension requests recorded input through its scoped context
- **THEN** it receives only current target descriptors and owner-bound operations, not a private runtime object or arbitrary-path access

#### Scenario: Capability or adapter absent
- **WHEN** the current target cannot provide acknowledged recorded input
- **THEN** the plugin receives an explicit unavailable reason and cannot claim Playing

#### Scenario: Browser imports the capability
- **WHEN** the browser contribution uses the published browser-safe context/types
- **THEN** its dependency graph contains no Node-only root import or private control-panel module

#### Scenario: Provider ABI compatibility
- **WHEN** a provider built against the unchanged native input ABI supplies live input
- **THEN** recorded input support does not require that provider to implement replay or a new hand packet layout
