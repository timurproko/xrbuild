# Packaged prerequisite contract delta

## Purpose

Defines how a plugin declares optional user-supplied data for packaged applications, how its checked tools and shared setup view enter delivery, and how unsupported consumers are refused without changing author setup.

## ADDED Requirements

### Requirement: Optional prerequisite declarations are strict data

A checked mesh package policy SHALL optionally declare one versioned user-supplied prerequisite with opaque identity, compatible store schema/version, per-user known-folder child identity, bounded plain text and file filter, fixed validator/converter launches, typed operands and finite limits. Unknown fields/versions, executable discovery, expressions and arbitrary filesystem roots SHALL fail. Reading declarations SHALL execute no plugin code.

#### Scenario: Neutral declaration
- **WHEN** a selected CPU mesh declares a valid optional prerequisite using generic contract fields
- **THEN** discovery returns checked metadata without starting tools, selecting files or reading a user store

#### Scenario: Unsafe or excessive declaration
- **WHEN** a declaration contains an unknown field/version, traversal, rooted path, shell expression, executable search or excessive text/resource limit
- **THEN** parsing refuses it with a named bounded reason and does not normalize it into an executable request

#### Scenario: Existing plugin
- **WHEN** a plugin omits the optional declaration
- **THEN** its author setup and existing packageability behavior remain unchanged

### Requirement: Local operations have bounded capability operands

The validator/converter contract SHALL version requests, progress, results and cancellation. Only host-owned selected-file, user-store and scratch capabilities plus inventoried package operands SHALL supply filesystem access. Results SHALL distinguish available, missing, invalid, incompatible, cancelled and failed states. Success SHALL require compatible exact-store validation, not file presence or a persisted success flag.

#### Scenario: Valid operation transcript
- **WHEN** a fixture provides bounded version-one messages for a declared check or install operation
- **THEN** the contract accepts only the matching operation identity and documented state transitions

#### Scenario: Malformed or foreign result
- **WHEN** a tool emits oversized output, unknown fields/versions, foreign operation identity or success without required compatible validation evidence
- **THEN** the contract rejects that result instead of making the optional feature available

#### Scenario: No browser-selected paths
- **WHEN** an app page supplies a raw path, executable, store root or selected-file token not issued to the current host dialog
- **THEN** it cannot form an authorized prerequisite operation

### Requirement: Panel and packaged adapters use one existing setup view

The panel and packaged-dialog adapters SHALL use the same authored prerequisite view, existing classes, styles, icons, spacing, log/Copy, keyboard/focus behavior and bottom-right actions. Plugins SHALL supply text and file-filter data only, not markup or styles. Packaged completion SHALL hide the entire file row. Panel authoring behavior SHALL remain unchanged.

#### Scenario: Equivalent adapters
- **WHEN** panel and packaged fixture adapters render equivalent setup states with identical texts and viewport/theme
- **THEN** the dialog structure, computed layout and normal action placement match without a second template or restyled copy

#### Scenario: Packaged file selection and completion
- **WHEN** a packaged adapter requests a file and later reports validated completion
- **THEN** the existing file row first shows supplied text/filter and the selected name, then the entire row is hidden on Done

#### Scenario: Cancel and corner close
- **WHEN** the person presses Cancel during a job or uses corner X or Escape
- **THEN** Cancel requests owned-operation cancellation while X and Escape only hide the view, and adapter events distinguish those actions

#### Scenario: Neutral package presentation
- **WHEN** a packaged adapter displays progress, failure, details or recovery
- **THEN** all visible text is neutral, no authoring-menu recovery text is shipped, and no separate licence/notice prompt or banner is created

### Requirement: Portable closure contains tools and resources but not provisioned data

Build SHALL freeze prerequisite metadata, checked validator/converter files and shared view/resources with the selected CPU mesh closure. Every referenced program, cwd and package operand SHALL resolve against its shipped inventory. Neither author-store contents, archive choice, original/converted data, data digests, receipts nor provisioning results SHALL enter portable metadata or reports. Embed SHALL not alter this closure.

#### Scenario: Both app-content modes
- **WHEN** the same selected prerequisite is resolved for a hosted package with either Embed value
- **THEN** its tool/resource/configuration closure is identical apart from ordinary app-content launch metadata

#### Scenario: Store canary
- **WHEN** a build machine has a provisioned store and an author-side archive containing sentinel bytes and data digests
- **THEN** staging never reads those sources and neither their bytes nor their metadata appear in the closure or report

#### Scenario: Missing converter or changed resource
- **WHEN** a declared tool is not inventoried or prerequisite resources change after resolution or inside the final artifact
- **THEN** delivery refuses before publication and preserves prior output

#### Scenario: Target drops configuration
- **WHEN** a target loses prerequisite fields or changes installed tool/resource paths despite a verified input tree
- **THEN** final reconciliation fails instead of certifying the target's claim

### Requirement: First-party view identity relief is exact and non-visible

Existing internal view identifiers SHALL be admitted only through audited first-party resource provenance binding exact bytes, destinations and non-visible occurrences. Plugins SHALL NOT grant that authority. User-visible branding, author paths, secrets, unsafe entries and integrity failures SHALL remain blocking. No existing UI class or style SHALL be renamed to evade scanning.

#### Scenario: Unchanged shared resource
- **WHEN** a resolver-proven core view resource contains only its audited internal class or style identifiers
- **THEN** those exact occurrences pass while unrelated content receives ordinary delivery checks

#### Scenario: Copied or altered resource
- **WHEN** a plugin copies a resource, adds visible branding or reuses its proof for another destination or changed bytes
- **THEN** the exception is refused and normal blocking gates apply

### Requirement: Unsupported hosts and targets cannot silently omit first-run support

A package using this declaration SHALL require checked host and target support for its prerequisite protocol and shared-view resources. Unsupported or unverifiable capability versions SHALL refuse delivery with update guidance. Metadata or fixture support SHALL NOT certify a working native first-run consumer, and capability checks SHALL NOT execute an unchecked host.

#### Scenario: Old host
- **WHEN** the selected host lacks the required first-run capability
- **THEN** Build refuses the affected package instead of shipping data-free tools that cannot ask the user

#### Scenario: Unsupported station target
- **WHEN** a target cannot preserve and reconcile the checked prerequisite closure
- **THEN** Build refuses that target with update guidance rather than offering a different dialog or manual place-files workflow

#### Scenario: Ordinary package
- **WHEN** a package has no first-run prerequisite
- **THEN** this capability gate does not impose a new prerequisite or prompt
