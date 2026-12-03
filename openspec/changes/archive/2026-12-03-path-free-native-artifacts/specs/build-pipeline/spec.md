# Spec Delta

## ADDED Requirements

### Requirement: Core-native package artifacts contain no build-machine paths

Core-authored native package executables and libraries SHALL contain no absolute build-machine or author paths, including paths contributed by linked objects, assertion strings, debug records, resources or manifests. Producers SHALL achieve this during compilation and linking, without post-build binary patching or author-path exceptions. Existing supplier rules SHALL remain unchanged.

#### Scenario: Real host and supervisor
- **WHEN** a managed portable runtime is built with its actual browser wrapper and packaged mesh supervisor
- **THEN** their unmodified output bytes contain no author/source/build/cache-root strings and pass the existing author-path content gate without an exception

#### Scenario: Other core-native members
- **WHEN** another core-authored executable or library is selected into a native package
- **THEN** the same path-free requirement applies to that artifact and its linked objects, not just the host executable

#### Scenario: Compiler or linker embeds a path
- **WHEN** compiler assertions, generated source, PDB references or native resources retain an absolute build-machine path
- **THEN** runtime publication fails naming the affected artifact and no binary patch or review declaration converts it into an acceptable output

#### Scenario: Supplier payload remains independently checked
- **WHEN** a native package contains pinned supplier binaries alongside core-authored artifacts
- **THEN** existing supplier review and content rules still apply and no new blanket native-runtime exemption is granted

### Requirement: Cached package runtimes require the current portable recipe

A managed host runtime eligible for packaging SHALL bind the current portable build policy, its source/dependency inputs and immutable output bytes. Missing, obsolete, failed, changed or stale build state SHALL require an explicit successful rebuild before reuse, without deleting prior output or falling back from an invalid managed cache to source-local binaries. Read-only discovery SHALL NOT rebuild automatically.

#### Scenario: Old successful cache receipt
- **WHEN** an earlier runtime has a complete receipt but lacks the current portable recipe identity
- **THEN** it is not admitted for packaging and the user receives actionable Rebuild guidance

#### Scenario: Recipe or dependency changes
- **WHEN** portable policy, an included CMake file, linked source or pinned native dependency input changes
- **THEN** the previous managed runtime is stale even if its executable timestamp is newer than ordinary source files

#### Scenario: New rebuild fails
- **WHEN** a rebuild fails or is cancelled before verified runtime publication
- **THEN** no partially built runtime becomes active, no invalid-cache fallback is selected and previous published packages remain untouched

#### Scenario: Cached output is replaced
- **WHEN** a managed runtime member changes after a successful build
- **THEN** output-integrity checks reject reuse rather than trusting its recipe identity alone

### Requirement: Managed runtime publication rejects path-bearing native output

Before activating a new managed runtime, the producer SHALL check actual core-native output bytes for author and build-root leakage. A successful build command or receipt SHALL NOT substitute for this check or the independent delivery gate. Developer-facing host identity, launch behavior, provider compatibility and explicit source-local development builds SHALL remain unchanged.

#### Scenario: Contaminated successful build
- **WHEN** a native build exits successfully but an output member still contains a protected build root
- **THEN** publication fails before activation and reports the affected member without altering its bytes

#### Scenario: Relocated Desktop launch
- **WHEN** a verified Desktop package is extracted under another path containing spaces and non-ASCII characters with author roots unavailable and no ambient development tools
- **THEN** its included app starts through the packaged host using only its declared runtime and destination prerequisites

#### Scenario: Development host compatibility
- **WHEN** the developer uses the source-local host or authoring-panel launch after this producer change
- **THEN** existing executable names, window/log text, provider ABI and launch semantics are retained
