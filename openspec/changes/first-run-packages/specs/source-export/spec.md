## ADDED Requirements

### Requirement: Native prerequisite exports require complete destination provenance

Desktop-native export with a user-supplied prerequisite SHALL require destination-bound provenance for every shared resource, validator/converter operand, native runtime member, configuration and launcher. Proof SHALL bind the staged root, exact bytes and installed paths. Only audited non-visible view identifiers SHALL receive relief; branding, author paths, credentials, unsafe entries and integrity findings SHALL remain blocking.

#### Scenario: Supported native prerequisite export
- **WHEN** a supported CPU prerequisite export resolves a complete checked native closure
- **THEN** the export retains the same declaration, local converter, compatible store identity and shared view under the standalone native host's exact installed paths

#### Scenario: Incomplete remapped or copied proof
- **WHEN** a resource, tool, configuration or launcher lacks provenance, changes bytes, moves to an unproved destination or reuses another staged root's proof
- **THEN** export refuses before publishing a ZIP rather than silently dropping the prerequisite or changing execution mode

#### Scenario: Copied shared resource or added marker
- **WHEN** plugin or app content copies an audited view, adds a visible build-tool name or introduces extra internal marker occurrences
- **THEN** that content receives no first-party authority and normal source leak gates block it

#### Scenario: Non-neutral native binary
- **WHEN** a native executable or library retains prohibited branding or author paths despite a neutral filename
- **THEN** source export remains refused without binary patching or importing package host/ABI exemptions

#### Scenario: User store and app-content choice
- **WHEN** export runs with a provisioned author store or a saved online-package Embed choice
- **THEN** no store/archive/data evidence enters the export and the standalone source launcher retains its local native execution context independently of that package choice

### Requirement: Source ZIP publication reconciles the emitted artifact

The source target SHALL reconstruct the actual quarantined ZIP's complete installed member inventory and SHA-256 values before publishing those same checked bytes. Missing, changed, extra, duplicate, unsafe or incorrectly mapped members SHALL block publication and preserve earlier exports. Native prerequisite reconciliation SHALL cover resources, tools, configuration and launchers together.

#### Scenario: Relocated extracted native export
- **WHEN** a verified prerequisite source ZIP is extracted into a new folder and its frozen app source is rebuilt
- **THEN** its included standalone launcher starts the included native host with the checked local prerequisite closure, without a core checkout or ambient converter toolchain

#### Scenario: Artifact differs from staged source
- **WHEN** the archive step omits or changes any checked member, introduces an extra entry or breaks a host-relative prerequisite path
- **THEN** final reconciliation fails and publishes no new ZIP even if the staged tree fingerprint still matches

#### Scenario: Ordinary source export
- **WHEN** a browser-only or non-prerequisite native source export is produced
- **THEN** complete emitted-member verification applies without adding a prerequisite, changing its launcher mode or weakening its existing source boundary
