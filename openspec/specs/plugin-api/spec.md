# plugin-api Specification

## Purpose

Plugins, in the user's workspace or embedded in core, use core only through one published, versioned plugin API
whose surface core CI pins, so core can reorganise its internals without breaking a plugin.

## Requirements

### Requirement: Core publishes one plugin API

Core SHALL publish `@xr-build/plugin-api` with a main entry and a `./testing` entry. They SHALL hold only the core
functions, classes and constants plugins use, plus path questions answered by the owning module, and
`PLUGIN_API_VERSION`. Plugins SHALL NOT need any other core file or folder layout.

#### Scenario: A path question follows its owner
- **WHEN** a plugin asks the API for the core native dependency folder, the plugin SDK folder or its CMake variables
- **THEN** the answer is the one the owning core module gives, also after that module changes where it keeps files

#### Scenario: Test helpers stay out of the main entry
- **WHEN** a plugin test needs a core fixture or test-only helper
- **THEN** it imports it from the `./testing` entry, and the main entry holds no test helper

### Requirement: The plugin API surface is pinned

Core SHALL keep a recorded list of every export of both plugin API entries with its kind, and its test suite SHALL
fail when the live exports differ. Removing an export or changing its kind SHALL also require incrementing
`PLUGIN_API_VERSION`; adding an export SHALL require only updating the list.

#### Scenario: A core change removes a plugin API export
- **WHEN** a core change makes the plugin API stop exporting a recorded name
- **THEN** the core test suite fails naming the export and stating the version and list rule

#### Scenario: A new export is added
- **WHEN** an export is added and the recorded list is updated
- **THEN** the test passes without a version change

### Requirement: Core tells plugins where the plugin API is

Core SHALL pass the absolute path of the plugin API module to every plugin script it calls, including packagers
with the legacy export, and SHALL set `XRB_PLUGIN_API` and `XRB_CORE` to the running core's values for every plugin
or packager it runs. The module path inside core SHALL never move.

#### Scenario: A plugin setup step runs
- **WHEN** core calls a plugin's runtime, dependency or mesh setup step, or a packager
- **THEN** the step receives the plugin API path and can import it

#### Scenario: A stale shell value
- **WHEN** the panel starts with `XRB_CORE` already set to another folder
- **THEN** plugins it runs see the running core, not the stale value

### Requirement: Embedded plugins use the plugin API

Core's embedded plugins SHALL reach core only through the plugin API and the CMake variables core passes, and their
CMake files SHALL stop with a message naming a missing variable instead of defaulting a core folder.

#### Scenario: Embedded plugin build without core variables
- **WHEN** an embedded plugin's CMake configure runs without a required core variable
- **THEN** it stops naming the variable and how to build from the panel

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

### Requirement: Public optional platform Run declaration

The plugin API SHALL publish a version-one optional platform Run declaration with typed parameters, ordered options, defaults, conditions, preset flags, summaries, safe bindings, capabilities and feature tabs, plus validation. A declaring packager SHALL use this public contract without private core imports. The package SHALL receive an additive minor version, updated export inventory, documentation and tests while retaining compatible API major version one.

#### Scenario: Headset declares its Run parameters
- **WHEN** core discovers the public Headset packager
- **THEN** its validated public declaration supplies its inputs, controller models, Hand ray, capabilities and feature-tab conditions to the shared Run registry and the headless models
- **AND** server preset processing needs no Headset parameter whitelist

#### Scenario: Browser-safe consumer
- **WHEN** the panel consumes public declaration data and evaluation contracts in a browser
- **THEN** their dependency graph contains no Node-only imports, private plugin paths or test drivers
- **AND** validation and evaluation use supplied data/context without implicitly reading DOM, storage, network or filesystem state

#### Scenario: Additive API surface
- **WHEN** the declaration types and runtime exports are introduced
- **THEN** the package minor revision, exact runtime inventory, type conformance fixtures and API documentation describe them while previous compatible imports continue working

### Requirement: Run declarations are bounded passive data

Core SHALL validate declaration version, identities, control and option types, defaults, condition references, dependency cycles, safe owner bindings and finite limits before publication. Declarations SHALL contain no executable predicates or arbitrary route/path access. Unsupported or malformed declarations SHALL report an owner-qualified problem rather than silently adopting another declaration. Discovery SHALL NOT start devices, install dependencies or write defaults.

#### Scenario: Invalid declaration
- **WHEN** a plugin supplies duplicate IDs, invalid options/defaults, cyclic conditions, unsafe bindings, excessive data or an unsupported version
- **THEN** its declaration is unavailable with a bounded owner-specific diagnostic and cannot supply unchecked Run settings

#### Scenario: Passive discovery
- **WHEN** a compatible declaration is loaded and serialized to the panel
- **THEN** only checked data is exposed, without hardware activity, dependency setup, executable callbacks or user-configuration writes

### Requirement: Missing Run declarations remain compatible

A packager omitting the optional Run declaration SHALL continue through the existing target-derived default behavior. Declared capabilities from the preceding compatible metadata surface SHALL remain honored. Missing metadata SHALL be distinct from an invalid declaration, and neither case SHALL authorize cross-owner settings writes.

#### Scenario: Previous-contract plugin
- **WHEN** a plugin with no Run declaration is discovered on a host or web target
- **THEN** its existing behavior and capability defaults remain available without source changes

#### Scenario: Previous capability declaration
- **WHEN** a compatible plugin declares overlay capabilities through the earlier optional metadata field but no Run declaration
- **THEN** those capabilities still determine overlay applicability through the normalized contract
