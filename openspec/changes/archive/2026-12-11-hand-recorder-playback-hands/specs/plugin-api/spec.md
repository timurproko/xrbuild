# Spec Delta

## ADDED Requirements

### Requirement: Published generic recorded input capability

The plugin API SHALL publish version 1 of a generic recorded-input capability with typed kind/schema registration, track discovery, atomic adoption, global consumption credit, shared timeline control and state reconciliation. It SHALL not expose a hand-only payload under a generic name. Pinned additive exports and browser-safe extension contexts SHALL avoid private ingress or filesystem-layout dependencies.

#### Scenario: Plugin requests a running target
- **WHEN** a selected enabled extension requests recorded input through its scoped context
- **THEN** it receives current kind/schema/availability descriptors and owner-bound operations, not a private runtime object or arbitrary-path access

#### Scenario: Distinct input payloads
- **WHEN** hand, mouse and keyboard tracks are validated
- **THEN** each uses its declared codec, units, bounds and semantics rather than global HANDS/panel/QPC assumptions

#### Scenario: Capability or adapter absent
- **WHEN** the current target cannot provide any acknowledged supported track
- **THEN** state reports the unavailable reason and the plugin cannot claim Playing

#### Scenario: Browser imports the capability
- **WHEN** the browser contribution uses the published browser-safe context/types
- **THEN** its dependency graph contains no Node-only root import or private control-panel module

#### Scenario: Existing hand provider
- **WHEN** a provider built against the unchanged native input ABI supplies observations
- **THEN** its raw hand capability and layout remain hand-specific and unchanged, without implementing generic replay or keyboard/mouse events

### Requirement: Recorded input conformance is test-only and reusable

The API testing entry SHALL re-export a generic versioned recorded-input trace/oracle bundle and deterministic clock/consumer harness from the runtime testing entry, with pinned exports. Both adapters SHALL consume the same common and supported-kind subsets. Production entries SHALL expose neither fixtures nor test-driving controls.

#### Scenario: Adapter imports conformance helpers
- **WHEN** a Hands or managed-app adapter test imports the shared conformance helpers through its published testing entry
- **THEN** it receives the same versioned common oracle plus hand/mouse/keyboard subsets rather than copied adapter-specific expectations

#### Scenario: Normal application or plugin import
- **WHEN** production code imports the API's normal entry
- **THEN** no fixture, test-clock or consumer-driving helper is exported or activated
