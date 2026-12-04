## ADDED Requirements

### Requirement: Declared target-machine path settings

A plugin SHALL be able to mark a text runtime setting with `targetMachinePath: true`. Hosted delivery SHALL admit its absolute value only at that selected provider's declared direct setting location in frozen configuration, subject to protected-author checks. Undeclared settings and other configuration locations SHALL retain existing path refusals. The existing plugin Settings editor SHALL remain the only editor, without Hands or preset additions.

#### Scenario: Selected provider target path
- **WHEN** a selected provider's owning plugin declares a text target-machine path setting and its absolute value passes protected-author checks
- **THEN** configuration admission and the final config gate accept that exact value at that provider's declared setting location
- **AND** staged and Desktop-installed configuration retain the value unchanged without reading or bundling the referenced target file

#### Scenario: Another setting or config location
- **WHEN** the same absolute value appears in an undeclared setting, another plugin's undeclared setting, a nested object, an array or another configuration location
- **THEN** the build refuses that occurrence even if the value is accepted at a declared location elsewhere

#### Scenario: Selected owner identity
- **WHEN** a different or unselected plugin declares the same setting key, or a staged configuration claims its own permission
- **THEN** that declaration grants no exception to the selected provider's configuration

#### Scenario: Empty or relative value
- **WHEN** a declared target-machine path setting contains an empty or already-supported relative value
- **THEN** delivery preserves the value and existing behavior unchanged

#### Scenario: Invalid annotation
- **WHEN** target-machine path metadata uses a non-boolean flag, a non-text setting or a panel-only or service-config field
- **THEN** declaration validation refuses it rather than broadening runtime path admission

### Requirement: Target-machine declarations cannot carry author paths

A target-machine path SHALL remain refused under the author's workspace, repository, user profile, source/preparation roots or build output. Existing protected-author normalization and byte checks SHALL apply before any exception. Credentials, prohibited branding, integrity failures and other leak checks SHALL remain blocking. No value-wide, file-wide or cross-build path exemption SHALL be created.

#### Scenario: Protected root
- **WHEN** a declared target-machine value names an author root or a descendant, including normalized traversal, alternate separators, case or encoded spellings
- **THEN** the build refuses before target execution and leaves prior output unchanged

#### Scenario: Same value in another file
- **WHEN** an accepted target-machine value also occurs in an app file, another JSON file or portable metadata outside its declared config location
- **THEN** the normal path gate still refuses that other occurrence

#### Scenario: Changed or forged exception
- **WHEN** a declaration, provider identity, permitted value, staged bytes or cross-build validation context is changed or forged
- **THEN** the build refuses rather than reusing earlier permission

#### Scenario: Other blocking content
- **WHEN** an otherwise declared target-machine setting contains prohibited branding or credential material
- **THEN** the ordinary content gates remain blocking

### Requirement: Target-machine paths are disclosed as external requirements

The build report SHALL state that a package carries an absolute target-machine path setting and name its provider, setting and exact value. It SHALL identify the referenced file as a target prerequisite, not a distributed or build-machine-verified file. Portable closure summaries SHALL not duplicate absolute values into undeclared locations.

#### Scenario: Carried target setting
- **WHEN** a package carries an admitted absolute target-machine setting
- **THEN** the job report names the provider, setting and value and explains that the target supplies the file
- **AND** no target file is probed, copied or certified by the build

#### Scenario: Portable report retains its leak boundary
- **WHEN** the package includes its closure summary
- **THEN** the summary may identify the external setting without repeating its absolute value outside the authorized configuration location
