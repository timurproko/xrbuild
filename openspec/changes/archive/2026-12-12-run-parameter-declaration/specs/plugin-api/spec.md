# Public Run declaration delta

## ADDED Requirements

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
