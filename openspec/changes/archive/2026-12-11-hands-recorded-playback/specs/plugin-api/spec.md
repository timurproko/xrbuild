# Spec Delta

## ADDED Requirements

### Requirement: Published hand replay processing seam

Core SHALL publish additive browser-safe hand replay/reset/input-clock bindings through the existing API/runtime entries with pinned exports. Target registration SHALL remain core-only. Plugins SHALL consume owner-scoped replay operations and selected component exports, never private core ingress, implementation paths or browser DOM. Test-only driving SHALL remain confined to testing entries.

#### Scenario: Recorder integrates the Hands adapter
- **WHEN** the selected enabled recorder submits normalized hands to a negotiated target
- **THEN** it uses the public version-one capability while core alone binds actual session/page identity and consumer ACKs

#### Scenario: Browser dependency graph
- **WHEN** the browser-safe hand binding is bundled through the published package entry
- **THEN** no Node root, private core import or test driver enters its graph, and module-boundary checks require no exception

### Requirement: Ordered non-activating state envelopes

The published replay boundary SHALL distinguish bounded state-only checkpoint/focus/cancel/clock-segment records from input observations. These records SHALL retain original provenance/order and exact ACK fences on the same global frontier. A state envelope SHALL NOT manufacture physical input or authorize replay/cleanup-origin actions; unrepresentable state SHALL fail visibly rather than masquerade as neutral.

#### Scenario: Metadata record reaches a consumer
- **WHEN** a normalized storage state record is delivered
- **THEN** the matching consumer applies its state/reset semantics once and acknowledges it without a synthetic hand, key press, click or historical edit

#### Scenario: Existing consumer lacks state-record support
- **WHEN** a supported track requires a state record the consumer did not negotiate
- **THEN** the set refuses before gate changes or fails safely without loosening the existing kind/schema/origin checks
