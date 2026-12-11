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
