## ADDED Requirements

### Requirement: Separate passive correction declaration

Plugins SHALL support one version-one handCorrection entry identifying a contained built JavaScript module with stable owner-qualified identity, label and settings version. Its bounded data settings SHALL allow only boolean, finite bounded number or select values with valid defaults. Provider, mesh execution, stage-order and bypass-policy fields SHALL NOT become correction fields.

#### Scenario: Bounded settings
- **WHEN** a declaration contains at most eight valid settings and supported bounded values
- **THEN** parsing returns validated metadata and value resolution inherits only declared defaults

#### Scenario: Invalid setting or role field
- **WHEN** metadata contains unknown fields, invalid defaults, duplicate keys or program/args/runtime/stage-order fields
- **THEN** correction parsing fails instead of interpreting the entry as a provider or mesh process

### Requirement: Passive correction catalog availability

Correction discovery SHALL use existing enabled/origin catalog rules and stable owner-qualified identities. Missing, disabled, unsafe or conflicting modules SHALL remain unavailable without another owner winning by scan order. Discovery SHALL NOT evaluate modules, write settings, build/install dependencies, query devices, spawn processing or select a correction for a run.

#### Scenario: Discovered module throws on evaluation
- **WHEN** an otherwise valid module would throw if evaluated
- **THEN** metadata and static source discovery succeed without executing it and no profile/build state is created

#### Scenario: Conflicting or missing origin
- **WHEN** the selected owner is ambiguous, disabled or lacks its module while another origin exists
- **THEN** no other owner is silently substituted

### Requirement: Checked static correction closure

Discovery SHALL check a bounded regular unlinked JavaScript closure of static relative imports/reexports, reject traversal, remote/bare/dynamic imports and linked paths, and bind the ordered file inventory to a content hash. Expected-hash rechecking SHALL refuse changed contents. These checks SHALL be documented as consistency checks for trusted code, not sandboxing or runtime readiness.

#### Scenario: Dependency changes
- **WHEN** any static dependency changes after a closure hash was captured
- **THEN** discovery reports a different identity and expected-hash rechecking fails

#### Scenario: Unsafe dependency or excessive closure
- **WHEN** an import escapes containment, resolves through a link, uses ambient/dynamic loading or exceeds closure bounds
- **THEN** the module is unavailable without evaluating it
