# build-pipeline Specification

## Purpose

Defines the shared app-delivery pipeline that resolves an allowlisted runtime closure, stages and verifies portable content, and supplies a read-only tree to packaging targets.

## Requirements

### Requirement: One pipeline for every app delivery

Every app delivery SHALL run the same ordered stages: resolve the app closure, stage an allowlisted tree, verify it, then pass it to one target. A target SHALL receive the verified tree read-only and SHALL not read the workspace, the core sources or the author's machine.

#### Scenario: Desktop package
- **WHEN** the person builds a desktop package of an app
- **THEN** the package is produced by the desktop target from the verified staged tree

#### Scenario: Target reads the workspace
- **WHEN** a target tries to read a file outside the staged tree and its output folder
- **THEN** the build fails and names the target and the path

### Requirement: The closure is the only source of staged files

The closure SHALL contain the app's output and the declared runtime payload of every plugin the app resolves to, including the concrete Hand provider. The staged tree SHALL start empty and contain only closure files in a neutral layout.

#### Scenario: Unselected plugin
- **WHEN** a workspace holds plugins the app does not resolve to
- **THEN** none of their files are staged

### Requirement: Plugins declare their runtime payload

A plugin SHALL declare its runtime payload in one versioned manifest beside its binaries, listing files from its own folder and from dependencies it pins, each with a relative destination. Absolute sources SHALL be refused. Older runtime lists and include files SHALL be read as compatible inputs with a build warning.

#### Scenario: Provider with a pinned runtime
- **WHEN** a hand provider declares its pinned runtime libraries, models and configuration
- **THEN** the package contains them beside the provider and runs on a machine without the author's workspace

#### Scenario: Absolute source
- **WHEN** a payload entry names an absolute path
- **THEN** the build fails and names the plugin and the entry

### Requirement: Completeness gate

The build SHALL fail when a declared payload file is missing or a staged plugin library imports a library that is not in its own folder, the runtime folder or the operating system.

#### Scenario: Missing dependency
- **WHEN** a provider declares a runtime library that is not present
- **THEN** the build fails before any output is written

### Requirement: Leak gate

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string. The host image and plugin DLLs SHALL have no branding exception: Build SHALL apply the same marker rule to them as source export. The only exception is a hash-pinned NVIDIA TensorRT file, per its scenario. Blocking findings SHALL name the staged path and reason and leave output unchanged.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Compressed pixels resemble an author path
- **WHEN** a recognized Radiance RGBE raster has complete and valid RLE scanlines containing path-shaped pixel data
- **THEN** that raster alone does not produce an ordinary author-path verdict, and branding, protected-root and exact supplier evidence still cover the whole file

#### Scenario: Author paths in metadata or unrecognized binary data
- **WHEN** a delimited absolute author path occurs in HDR metadata or trailing data, or is found by the ordinary scan of an unrecognized or malformed raster
- **THEN** the author-path check still blocks delivery; a file name or extension alone never exempts it

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker in the host image
- **WHEN** the staged host executable contains any build-tool marker, including a former compatibility name
- **THEN** the build fails and names the host file

#### Scenario: Deprecated plugin DLL name
- **WHEN** a package stages a plugin DLL named `xrb_*.dll` or exporting an `xrb_*` entry point
- **THEN** the build fails, names that DLL, and leaves the output folder unchanged

#### Scenario: Pinned NVIDIA TensorRT file
- **WHEN** a staged plugin folder holds a pinned NVIDIA TensorRT file with its exact bytes
- **THEN** `nvinfer_10.dll` is excused from the author-path inventory and `nvinfer_builder_resource_sm89_10.dll` from the marker search of its bytes, and neither is excused from credential, protected-author-root or file-name checks

#### Scenario: Same name, other bytes
- **WHEN** a staged file has a pinned NVIDIA file name but different bytes, or pinned bytes under another name
- **THEN** the gate scans it in full with no exception

### Requirement: Temporary SDK app-branding compatibility

Until roadmap step 2 (`neutral-app-runtime`, PR #79), app-file branding under `app/` SHALL emit visible job-output warnings naming the staged path and reason, without blocking an otherwise valid current SDK app package. Step 2 SHALL remove this window and restore blocking app-branding checks. No other gate SHALL be relaxed.

#### Scenario: Marker in current SDK app output
- **WHEN** a staged current SDK app file contains a build-tool marker before roadmap step 2 lands
- **THEN** job output warns with that file and the reason, and the target receives the verified tree if no blocking finding exists

### Requirement: Resolve prerequisites from actual app use

Build SHALL freeze actual input methods, effective provider, resolved hand preset/profile, mesh/correction choices/settings, Embed and target context once. It SHALL resolve selected transitive prerequisites from bounded versioned plugin declarations before staging, without modifying presets, installing dependencies or substituting providers.

#### Scenario: Full selected CPU hand closure
- **WHEN** a hosted Hand app selects a supported CPU mesh with either Embed value
- **THEN** resolution includes its provider, required models/config/calibration/libraries, distributable CPU mesh runtime, supervisor and notices through declared edges

#### Scenario: Correction omission is explicit
- **WHEN** a Hand package or native export has enabled correction
- **THEN** Build proceeds without correction and reports its identity and omission, without an active correction claim or altered preset

#### Scenario: No Hand input
- **WHEN** an app uses no Hand input but its unused preset selects a mesh
- **THEN** no hand provider/model/correction/mesh/supervisor is included or prepared

#### Scenario: Mesh None or disabled
- **WHEN** a Hand app selects None or disables mesh
- **THEN** skeleton provider prerequisites remain but no mesh runtime/models/service/supervisor enters the closure

#### Scenario: Invalid dependency graph
- **WHEN** declarations contain cycles, conflicting/unknown owners, unsupported versions or excessive bounds
- **THEN** Build fails naming the prerequisite and reason before target entry

#### Scenario: Multiple providers share one catalog owner
- **WHEN** selected providers share a consistent plugin owner but have independent effective settings
- **THEN** its graph resolves once using the union of complete matching setting snapshots, preserving provider configurations and staging destinations without merging settings

#### Scenario: Inconsistent owner records
- **WHEN** repeated owner records disagree on source/dependency/bin/user roots or repeated consumer settings
- **THEN** Build refuses the conflict even without a delivery graph

#### Scenario: Snapshot changes
- **WHEN** declarations, pins, payload membership or bytes change after resolution
- **THEN** Build refuses the snapshot without adopting newer preset/settings or changing published output

### Requirement: Every selected distributed prerequisite is checked

Each selected distributed prerequisite SHALL be present, prepared, integrity-verified, explicitly approved for its declared distribution and portable before target entry. Notices and external destination requirements SHALL be independent declarations. Missing or unsupported requirements SHALL produce actionable named failures, not successful incomplete packages.

#### Scenario: Missing provider prerequisite
- **WHEN** a selected provider model/config/calibration/library is missing although its DLL exists
- **THEN** Build names owner, prerequisite, dependent feature and recovery and does not enter the target

#### Scenario: Notice or approval missing
- **WHEN** a selected runtime lacks a required notice or distribution approval
- **THEN** Build refuses instead of treating a verified receipt as legal permission

#### Scenario: External physical requirement
- **WHEN** a provider declares destination camera/driver/accelerator requirements
- **THEN** Build reports their checks/guidance as external, not as certified by the build machine

### Requirement: CPU-only mesh packageability is plugin-declared

A versioned generic plugin policy SHALL attest fixed CPU execution or identify schema-valid execution-setting values that run on CPU. Build SHALL refuse unsupported values or missing policy without changing settings. Only the declared CPU runtime SHALL be resolved; no additional execution generation, settings projection, target execution-mode probe or execution fallback SHALL be introduced.

#### Scenario: Supported CPU value
- **WHEN** a preset's validated setting matches its plugin's declared CPU packageability values
- **THEN** only the CPU runtime and its prerequisites are resolved and preset bytes/revision remain unchanged

#### Scenario: Non-CPU setting
- **WHEN** a preset's mesh setting is not among declared CPU values
- **THEN** Build refuses with the shared message explaining CPU is required and asking to change the preset's mesh to CPU or choose another preset

#### Scenario: Unknown mode policy
- **WHEN** a selected mesh lacks valid CPU package support
- **THEN** Build refuses with plugin-update/other-preset guidance rather than guessing from installed files

#### Scenario: Package launch mapping
- **WHEN** a plugin declares a portable package launch
- **THEN** program/cwd/arguments must be contained and refer only to inventoried paths, without ambient executables or author paths

#### Scenario: Explicit launch operands
- **WHEN** package arguments reference files or directories, positionally or through flag values
- **THEN** explicit typed operands must match the shipped inventory relative to packaged cwd, while literal switches/scalars remain separate

#### Scenario: Launch escape or non-member
- **WHEN** explicit or implicit package arguments contain Windows/POSIX traversal, rooted/UNC/drive-relative paths, or file/directory operands absent from the shipped inventory
- **THEN** Build refuses before staging or target entry even if the author's runtime contains the referenced file

### Requirement: Verified runtime operational names

Only exact files backed by resolver-verified prepared-generation provenance and explicit distribution approval SHALL bypass required operational source/header/library/test/build/config filename bans. Proof SHALL bind receipt, owner/generation, declaration, membership, hashes and destination mapping; ordinary source/dependency entries SHALL keep full restrictions.

#### Scenario: Runtime operational files
- **WHEN** checked required runtime headers/libraries/config/test folders have approved notice coverage
- **THEN** operational names do not block staging and hashes remain checked through delivery

#### Scenario: Runtime label without proof
- **WHEN** legacy runtime resolution points at source without a complete checked receipt
- **THEN** a runtime label or destination prefix grants no exception

#### Scenario: Proof laundering
- **WHEN** source/dependency files claim a runtime proof or verified bytes change during copying
- **THEN** Build refuses instead of carrying the privilege onto replacement bytes

### Requirement: Runtime exceptions never bypass safety

Runtime exceptions SHALL NOT admit dot-files/directories, credentials, keys/certificates/keystores, author receipts, unsafe/reserved paths, links, duplicate destinations, author paths or non-app markers. Both containment directions, exact membership and hashes SHALL remain blocking. No plugin flag or receipt SHALL waive content leak checks.

#### Scenario: Sensitive runtime names
- **WHEN** a selected runtime file has a dot/credential/key/certificate/keystore name
- **THEN** Build refuses despite a valid receipt and approval

#### Scenario: Unsafe or changed runtime
- **WHEN** a source/destination traverses containment, uses links/reserved names/collisions or contains an author path/marker
- **THEN** Build names the file/reason and preserves output

#### Scenario: Author receipt
- **WHEN** a prepared runtime is packaged
- **THEN** the author receipt is verification input only and never portable payload

#### Scenario: Existing hidden app-source payload
- **WHEN** an app-source dependency has a supported hidden entry outside native runtime payloads
- **THEN** scoped runtime rules do not remove existing source-export support

### Requirement: Explain decisions and measured sizes

Build SHALL report included/excluded/blocked/external prerequisite reasons, generation/digest, counts and measured included bytes with deduplicated totals. Unvisited excluded inventory sizes SHALL be unknown, not invented; shipped bytes SHALL be zero. Portable summaries SHALL omit author paths, receipts and secrets and distinguish measured stage/archive/install/peak values from unavailable measurements.

#### Scenario: CPU closure summary
- **WHEN** a supported hand closure resolves
- **THEN** output identifies provider/CPU runtime/notices contributions and excludes unrelated runtimes with reasons

#### Scenario: Excluded storage
- **WHEN** a feature is not used
- **THEN** output explains zero shipped bytes without scanning unrelated installations or inventing inventory size

#### Scenario: Phase measurements
- **WHEN** stage or target phases finish
- **THEN** reporting labels actually measured logical/archive bytes and timings separately from unavailable install/peak measurements

### Requirement: Frozen configuration survives native delivery
Hosted delivery SHALL preserve the complete checked portable configuration, including selected provider settings, skeleton profile, mesh descriptor, published-app admission metadata when applicable and supported auxiliary settings. Role selection alone SHALL NOT replace it. Targets SHALL retain referenced payloads and relative path relationships without re-resolving author state or silently dropping fields.

#### Scenario: Settings beyond role names
- **WHEN** a hosted Hand build contains provider settings, a non-default skeleton profile and CPU mesh settings
- **THEN** the installed host receives those frozen values and the matching inventoried descriptor and assets, not a roles-only reconstruction

#### Scenario: Embed changes app content only
- **WHEN** the same supported Hand preset is packaged with either Embed value
- **THEN** provider configuration, profile and tracker/CPU mesh payloads remain identical except for declared app-content launch metadata
- **AND** online content retains its canonical HTTPS address and exact app admission record so the owning host can enable local mesh only for that selected app

#### Scenario: Frozen state changes during target work
- **WHEN** a preset or author payload changes after staging
- **THEN** the target cannot adopt it and any modification to either verified input tree still fails the build

#### Scenario: Installed admission record differs
- **WHEN** an artifact loses or changes the frozen published URL, origin, app identity or route
- **THEN** final installed-path and SHA-256 reconciliation refuses publication just as for changed provider/profile/mesh configuration

### Requirement: Final hosted hand payload matches the verified closure

Before publication, a hosted Hand artifact SHALL be read back and its reconstructed installed paths and SHA-256 checked against the closure-derived destination inventory. Every required file SHALL be accounted for. Missing, changed, extra, duplicate, colliding, unsafe or unverifiable payloads SHALL fail without replacing prior output. Target claims alone SHALL NOT establish successful reconciliation.

#### Scenario: Archive loses a required runtime library
- **WHEN** a target drops an inventoried runtime library, model, provider config, profile or mesh descriptor while making an archive
- **THEN** final reconciliation names the missing installed path and no new package is published

#### Scenario: Archive contents differ from staging
- **WHEN** final archive bytes change a file or contain an unexpected or duplicate managed path despite an unchanged staging fingerprint
- **THEN** reconciliation refuses the artifact rather than accepting the pre-archive tree as proof

#### Scenario: Target-owned metadata
- **WHEN** a target requires a package manifest, launcher metadata or notices alongside mapped closure files
- **THEN** those files have explicit expected destinations and checked content rather than an unrestricted extra-file exemption

#### Scenario: Large inventory and cancellation
- **WHEN** a large CPU runtime is reconciled or the build is cancelled
- **THEN** byte counts use overflow-safe sizes, work remains streamed and bounded, and incomplete verification cannot publish output

### Requirement: Dependency-owned upstream path reviews

A selected version 2 payload MAY declare bounded reviewed upstream path exceptions. Each exception SHALL identify an existing third-party dependency, exact destination, independently pinned per-file SHA-256, exact path findings and a nonempty review reason. Unknown fields, wildcards, duplicates and invalid bounds SHALL fail. Private review data SHALL remain with its owning repository.

#### Scenario: Exact reviewed supplier file
- **WHEN** a selected dependency's actual bytes and destination match its independent per-file pin and every reviewed upstream path occurrence
- **THEN** only those occurrences may pass the path gate after verified review-context admission

#### Scenario: Machine-generated review inventory
- **WHEN** a dependency contains hundreds of upstream path occurrences
- **THEN** an explicit generator records exact per-file hashes and finding counts/digests with a separate full occurrence audit for human review, without changing pins or declaring approval

#### Scenario: Bounded large review sidecar
- **WHEN** hundreds of selected supplier files exceed the embedded review limit
- **THEN** a contained owner-relative JSON sidecar supplies up to 4096 records within 1 MiB without enlarging the 64 KiB payload manifest limit, and its hash is rechecked through staging

#### Scenario: Coarse catalogue is not approval
- **WHEN** the generator reads a packaged-file catalogue of paths, hashes and coarse finding reasons
- **THEN** it selects only packaged path-only inputs, verifies their independent per-file pins and catalogue hashes, and rescans exact findings before producing review candidates

#### Scenario: Invalid declaration
- **WHEN** a selected payload review has unknown fields, excessive bounds, duplicate findings, wildcard destinations or an invalid digest
- **THEN** Build refuses the declaration before target execution

### Requirement: Reviews require checked dependency provenance

Only resolver-issued, non-serializable review capabilities bound to a selected owner, dependency, declaration, independent per-file pin, exact bytes and destination SHALL authorize relief. App code, plugin source, author-built binaries and ordinary prepared-runtime receipts SHALL NOT qualify. Repository review SHALL establish supplier origin; pins alone SHALL NOT be described as proof of third-party authorship.

#### Scenario: File without a supplier pin
- **WHEN** an exception names an unpinned file or relies only on an archive preparation stamp or runtime receipt
- **THEN** Build refuses rather than treating a caller-provided digest as independent provenance

#### Scenario: Authored or app file
- **WHEN** app code, plugin source or an author-built binary is declared as excepted
- **THEN** the declaration cannot mint a review capability even if its hash matches

#### Scenario: Forged or remapped capability
- **WHEN** a capability is forged, reused for another build, or moved to an unapproved destination
- **THEN** Build refuses the review without using an ambient global allowlist

#### Scenario: Missing consumer context
- **WHEN** a gate caller supplies no verified review context
- **THEN** existing checks remain active and staged declarations cannot self-authorize relief

### Requirement: Reviewed findings are exact and mandatory

The gate SHALL scan reviewed files normally and excuse only exact approved upstream path occurrences. Wrong hashes, extra or missing occurrences, non-matching destinations and unused exceptions in selected payloads SHALL fail Build. Explicit checked mappings SHALL preserve review identity across package and native-source layouts; prefixes alone SHALL grant no privilege.

#### Scenario: Replaced bytes
- **WHEN** the file digest differs from its reviewed digest or independent supplier pin
- **THEN** Build fails even if the remaining path findings appear identical

#### Scenario: Extra finding
- **WHEN** a matching reviewed file contains an additional unreviewed path finding
- **THEN** Build fails naming the staged file and unreviewed finding

#### Scenario: Stale or unused exception
- **WHEN** an exception in a selected payload has no file or its expected path occurrence is absent
- **THEN** Build fails rather than silently retaining the obsolete exception

#### Scenario: Native source mapping
- **WHEN** reviewed native bytes are exported under an explicit resolver-checked destination mapping
- **THEN** only the same exact file and reviewed findings retain relief and source branding restrictions remain blocking

### Requirement: Supplier reviews never waive protected findings

Supplier reviews SHALL NOT excuse credentials, keys, dot-files, sensitive or unsafe paths, links, collisions, author receipts, prohibited branding, integrity failures or unresolved imports. The author's own home, checkout, workspace, source and preparation roots SHALL remain blocking even if explicitly reviewed. Existing built-in browser-runtime compatibility SHALL remain unchanged.

#### Scenario: Author path explicitly reviewed
- **WHEN** a pinned reviewed file contains an author-owned path included in the exception finding list
- **THEN** Build still fails despite the exact hash and matching occurrence

#### Scenario: Sensitive or branding finding
- **WHEN** an otherwise reviewed binary carries credential/key material or prohibited branding, or its destination is hidden or sensitive
- **THEN** the ordinary safety checks block delivery and no upstream path review waives them

#### Scenario: Legal directory punctuation before traversal
- **WHEN** an author-owned path uses legal Windows or POSIX directory characters before dot segments, in literal, encoded or UTF-16 form
- **THEN** the complete candidate is normalized without a character whitelist and delivery and review generation both refuse it

#### Scenario: Existing browser-runtime compatibility
- **WHEN** an existing built-in reviewed browser-runtime destination retains its pinned bytes
- **THEN** its current compatibility behavior is preserved while replacement bytes receive the existing full path checks

### Requirement: Ordinary package and native-source consumers preserve review authority

Build and native-source export SHALL bind fresh review contexts from original resolver-proven plans and explicit final destinations before target execution. Prepared mesh copies SHALL retain both supplier-pin and generation provenance. Contexts and source plans SHALL NOT enter target options or portable metadata. Native-source hashes alone SHALL NOT recreate authority.

#### Scenario: Ordinary Desktop Build
- **WHEN** the selected provider or prepared CPU runtime declares exact valid supplier reviews
- **THEN** ordinary Build passes its checked vendor bytes through staging and artifact reconciliation with the same SHA-256, with no special Build flag

#### Scenario: Native-source export mapping
- **WHEN** the same reviewed closure is exported under final native paths
- **THEN** the source gate uses a new context mapped from original proof-bearing plans and retains strict source branding and protected-root checks

#### Scenario: Missing or changed review
- **WHEN** a real Build or native-source export has missing, stale, wrong-hash, extra-finding or unused review data, including a sidecar changed after resolution
- **THEN** delivery refuses before publication and preserves existing output

### Requirement: Independent author-root byte backstop

The gate and review generator SHALL reject reviewed files containing protected roots' full spellings or distinctive trailing fingerprints independently of path parsing. Matching SHALL be case-insensitive in UTF-8/ASCII, both UTF-16LE alignments, percent encoding and either separator. Literal finding bytes SHALL remain unchanged for review digests.

#### Scenario: Author identity without a parseable path
- **WHEN** raw bytes contain a protected root fingerprint as a scalar or amid punctuation/traversal that a candidate parser cannot interpret
- **THEN** the independent byte deny filter blocks both delivery and review generation despite matching file and finding digests

#### Scenario: Encoded fingerprint across a scan boundary
- **WHEN** an encoded protected-root fingerprint crosses a stream chunk boundary
- **THEN** sufficient overlap preserves the match and no exact supplier exception can waive it

### Requirement: Independently pinned single-file supplier reviews

Supplier-path review generation and delivery SHALL support dependencies of kind `file` using only the exact declared destination and its own SHA-256 lock entry. A file dependency SHALL NOT authorize siblings, children or directories. Existing review provenance, exact destination/hash/finding/reason checks and all protected-content rules SHALL remain mandatory.

#### Scenario: Generated review through ordinary Build
- **WHEN** a selected file dependency has its own matching lock entry and a generated, repository-reviewed exception matching its exact staged destination and findings
- **THEN** ordinary Build passes those unchanged bytes through the real staging and gate path without a directory alias or special Build waiver

#### Scenario: Wrong hash or findings
- **WHEN** a single-file review has a wrong hash, count or digest, or its file contains extra or missing path occurrences
- **THEN** Build refuses before target execution and preserves prior output

#### Scenario: Unused single-file review
- **WHEN** a selected payload declares a single-file review whose exact destination is absent or whose file has no reviewed findings
- **THEN** Build refuses instead of retaining an unused exception

#### Scenario: Another file or directory cannot inherit authority
- **WHEN** a file dependency review maps to another file, a sibling, a nested child or a directory, even with matching bytes
- **THEN** generation or delivery refuses rather than expanding that dependency's authority

#### Scenario: Protected single-file content
- **WHEN** an exactly reviewed file contains a protected author path, credential, key or protected-root raw-byte fingerprint, or uses a sensitive or dot-file path
- **THEN** generation and delivery retain the existing blocking checks despite matching pins and findings

#### Scenario: One pin in multiple loader locations
- **WHEN** the same independently pinned supplier file is selected at two exact destinations with a separate matching review record for each
- **THEN** each copy is checked independently and neither review authorizes a missing, changed or additional unreviewed copy

#### Scenario: Redistributable runtime libraries
- **WHEN** a selected runtime library has an independent file pin or directory member pin, exact reviewed findings and the required distribution approval and notices
- **THEN** it uses the same supplier-review mechanism without any supplier-name or system-installation exemption

#### Scenario: Prepared copy of a single-file dependency
- **WHEN** a selected prepared runtime maps an exact byte-identical file to an independently pinned file dependency
- **THEN** review admission requires both the original file pin and the existing verified-generation, distribution and destination proofs

### Requirement: Supplier review identities match the dependency contract

Review and dependency identity validation SHALL accept exactly the identities supported by the dependency declaration and lock contract, including dots, without a narrower review-only pattern or a looser replacement. Relief SHALL still require one uniquely matching declared dependency and its independently matching file pin. Identity spelling SHALL NOT relax any source or destination path validation.

#### Scenario: Versioned dotted dependency identity
- **WHEN** a declared file dependency has a supported dotted version identifier and its review names that exact identifier
- **THEN** generation, payload resolution and ordinary Build recognize the same independently pinned dependency

#### Scenario: Identity boundaries
- **WHEN** an identity is invalid under the dependency contract, undeclared, ambiguous or different from the selected dependency
- **THEN** it cannot authorize a review even when the file hash matches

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

### Requirement: Published hand admission is frozen at Build
A hosted online Hand package SHALL freeze a versioned admission record containing canonical published HTTPS URL, exact origin, stable app identity and exact document route alongside its provider/profile/mesh snapshot. The launch URL and admission record SHALL agree. Build SHALL reject credentials, unsafe or ambiguous addresses and inconsistent records without changing previous output. No ephemeral mesh capability SHALL be serialized.

#### Scenario: Canonical published Hand app
- **WHEN** a Hand app with supported CPU mesh is built with Embed off
- **THEN** its selected publication identity and canonical HTTPS URL, origin and exact route are frozen with the same provider/profile/mesh configuration and included in artifact reconciliation
- **AND** the tracker and mesh runtime remain packaged locally

#### Scenario: Snapshot changes after resolution
- **WHEN** publication identity, address or preset settings change after the package snapshot is frozen
- **THEN** the target cannot adopt the new values and retains the resolved identity and matching hand snapshot

#### Scenario: Unsafe or disagreeing metadata
- **WHEN** the online address is non-HTTPS, credential-bearing, ambiguous, or inconsistent with the frozen origin, route, app identity or launch URL
- **THEN** delivery refuses before publication with neutral recovery guidance and preserves prior output

#### Scenario: Credentials are runtime-only
- **WHEN** a published Hand package or web publication is inspected
- **THEN** no host/page/consumer capability, live mesh credential or credential-bearing URL is present

#### Scenario: Embedded and no-Hand packages
- **WHEN** an embedded package or an app without Hand input is built
- **THEN** it retains its current launch and payload behavior without requiring published mesh admission metadata

### Requirement: Neutral runtime binary names

Core-built plugins SHALL be `app_*.dll` files exporting `app_plugin_query` and `app_*_create`, and the host SHALL be built as `app-host.exe` with neutral process object names, window class, environment variables, page messages, page globals, mesh headers and debug file name. The host SHALL load only `app_*` plugins and SHALL read only `app.json`. A packaged host SHALL keep its logs and cache in its own app folder.

#### Scenario: Packaging with core plugins

- **WHEN** a Desktop package is built with a core plugin
- **THEN** it stages `app_*.dll` and a host whose strings name neither the build tool nor its old file names, and the strict gate passes

#### Scenario: A plugin not yet rebuilt

- **GIVEN** a plugin folder holds only an `xrb_*.dll` with the old exports
- **WHEN** the host starts
- **THEN** it does not load that plugin, and the provider is reported as unavailable

#### Scenario: Host built before the rename

- **GIVEN** a machine whose managed host runtime was built before the current host runtime version
- **WHEN** the panel checks the host
- **THEN** it asks for Rebuild, and Rebuild produces `app-host.exe` without any former compatibility name

#### Scenario: Package configuration name

- **GIVEN** a package folder holds `xrb-app.json` and no `app.json`
- **WHEN** its host starts
- **THEN** it does not read `xrb-app.json` and starts with the default configuration

#### Scenario: Core test-built plugin fixture

- **GIVEN** a core test lane builds an ABI test input plugin for the provider worker
- **WHEN** the worker scans that plugin's folder for the selected binary
- **THEN** the fixture is named `app_*.dll`, the catalog finds it, and the test exercises the real provider path

### Requirement: Declared plugin dependencies are prepared before resolving

Before a package job resolves, Build SHALL check every declared dependency projected by the payload of a plugin the app uses against its pins. A missing or mismatched dependency SHALL be prepared in the same job through the declaring plugin's `delivery-dependency-setup` export and checked against its pins again. Without that export, Build SHALL refuse before resolving, naming the dependency, its plugin and the next step.

#### Scenario: Dependency missing and the plugin prepares it
- **WHEN** an app's package needs a plugin dependency that is not present and the plugin declares a dependency preparation
- **THEN** Build logs that it prepares the dependency, runs the plugin's preparation, checks every pinned file and continues to resolve

#### Scenario: Dependency missing and no preparation declared
- **WHEN** an app's package needs a plugin dependency that is not present and the plugin declares no preparation
- **THEN** Build stops before resolving with a message naming the dependency, its plugin and the documented step, not a missing-path error

#### Scenario: Prepared files do not match the pins
- **WHEN** the plugin's preparation finishes but a pinned file is missing or differs
- **THEN** Build fails naming the first mismatching file, and nothing is staged

#### Scenario: Unused plugin
- **WHEN** a plugin with a missing dependency is not used by the app being packaged
- **THEN** Build neither checks nor prepares that dependency

### Requirement: Package builds detect changes to their inputs

Build SHALL refuse a package when a closure source changes between resolution and the end of staging, when a staged file changes between staging and the end of the target, or when a target changes its input tree. Every staged file SHALL be proven by SHA-256 against the resolved inventory after it is written and after the target ran. Checks MAY run in parallel or reuse a digest, but SHALL report failures in inventory order and stop on cancellation.

#### Scenario: Source changes during staging
- **WHEN** a payload file of the closure is rewritten after resolution and before staging ends
- **THEN** staging fails naming the change and no verified tree is passed to the target

#### Scenario: Staged file changes before the target
- **WHEN** a staged file changes after the leak gate checked it and before the target builds
- **THEN** the target's first tree check refuses the build, whether or not the target has an archive adapter

#### Scenario: Target changes its input
- **WHEN** a target or its tool changes, adds or removes a file in its read-only input tree
- **THEN** the build fails naming the target, and no package is published

#### Scenario: Parallel checks fail or are cancelled
- **WHEN** several files fail a parallel check, or the build is cancelled while checks run
- **THEN** the failure reported is that of the first file in inventory order, and cancellation stops every worker before the build ends

### Requirement: Packager targets opt in to an archived mesh runtime

A packager target that declares `meshArchive: { version: 1 }` SHALL receive the mesh runtime as one reproducible stored archive `runtime/hand-mesh/runtime.zip` and a manifest recording its SHA-256, instead of the loose tree. Other targets SHALL keep loose files. The package gates SHALL check every archive member as the file it replaces.

#### Scenario: Opted-in target
- **WHEN** a package with a mesh is built for a target that declares `meshArchive` version 1
- **THEN** the built tree holds the manifest with the archive block, the archive and the supervisor, and no other mesh runtime file

#### Scenario: Target without the flag
- **WHEN** the target does not declare `meshArchive`
- **THEN** the built tree holds the loose mesh runtime exactly as before

#### Scenario: Unknown contract version
- **WHEN** a target declares `meshArchive` with another version or extra keys
- **THEN** Build refuses with update guidance before staging

#### Scenario: Reproducible archive
- **WHEN** the same mesh closure is staged twice with different file times or directory order
- **THEN** both archives are byte-identical and have the same SHA-256

#### Scenario: Gates see archive members
- **WHEN** an archive member contains a reserved build-tool name or an unreviewed vendor path
- **THEN** the verify gate refuses it as it refuses the same loose file

### Requirement: A marker in a file name says how to clear it

When package or source verification finds the build-tool marker in a shipped file's name, the finding SHALL say that the marker is in the file name and that the file is to be renamed, or removed when it is a leftover of an earlier build. A marker found only inside a file SHALL keep the plain finding.

#### Scenario: Leftover plugin library
- **WHEN** a plugin folder still holds a library whose name carries the marker from before a rename
- **THEN** the build fails naming that file and saying to rename it or remove it as a leftover

#### Scenario: Marker inside a file
- **WHEN** a correctly named file contains the marker in its bytes
- **THEN** the build fails with the build-tool marker finding and does not blame the file name

### Requirement: Packages ship only the host's locale

A package SHALL ship only the browser locale the native host sets and that locale's gendered variants, never the other locale files. The shipped locale SHALL match the host's locale setting.

#### Scenario: Station install of many versions
- **WHEN** a station agent installs several versions of an app by linking identical files to one cached copy
- **THEN** each version adds three links for the gendered placeholder instead of 165, so installs stay below the Windows link limit

#### Scenario: Host locale changes
- **WHEN** the native host's locale setting differs from the locale packages ship
- **THEN** the test suite fails until both name the same locale

### Requirement: Fetched core native dependencies live in the ignored cache
`pnpm fetch-deps` SHALL place hash-pinned core native dependencies and their download cache under the git-ignored `.cache/native-deps/`, and every core build, panel and worktree reader SHALL take that root from one helper. Workspace plugins SHALL keep `<workspace>/third_party/`.

#### Scenario: Fresh checkout
- **WHEN** `pnpm fetch-deps` runs in a checkout without native dependencies
- **THEN** `cef/`, `nlohmann/` and the `.downloads/` cache appear under `.cache/native-deps/` and nothing is written to `third_party/`

#### Scenario: Default CMake configure
- **WHEN** the host is configured without `-DXRB_THIRD_PARTY`
- **THEN** it uses `.cache/native-deps`, and fails with a message naming `pnpm fetch-deps` when the dependencies are missing

### Requirement: Existing native dependencies move without a re-download
`pnpm fetch-deps`, `pnpm worktree add` and the panel's native dependency resolution SHALL first move each untracked legacy `third_party/` dependency entry into `.cache/native-deps/` when its target is absent. The move SHALL never delete, never touch tracked files and SHALL recreate a junction as a link.

#### Scenario: Checkout with legacy dependencies
- **WHEN** `third_party/cef` and `third_party/.cache` exist and `.cache/native-deps/` does not
- **THEN** they are renamed to `.cache/native-deps/cef` and `.cache/native-deps/.downloads`, one line is printed for each, and hash verification reuses them without downloading

#### Scenario: Entry in both places
- **WHEN** `third_party/nlohmann` and `.cache/native-deps/nlohmann` both exist
- **THEN** neither is changed or deleted and one warning names both paths

### Requirement: Bounded owned workspace generation retention

After a verified producer commit, managed regenerable workspace output SHALL converge while idle to its current generation plus at most one verified prior rollback, retaining active readers and explicit protection. Working caches SHALL retain current work and at most one latest failed diagnostic until the next success. Package stores SHALL remain only while a retained lock/manager closure requires them. Final packages and user-owned data SHALL not be treated as caches.

#### Scenario: Successful generations repeat
- **WHEN** an owned build or service producer commits many successive verified generations without older readers or protection
- **THEN** only current and one rollback immutable output remain, obsolete unreferenced work/stores are pruned and no current receipt points at removed content

#### Scenario: New generation fails
- **WHEN** a build fails before verified output publication
- **THEN** prior valid output remains usable and at most one latest owned failure diagnostic is retained until a later success

#### Scenario: Working source contains unique edits
- **WHEN** an earlier embedded project generation has user-authored changes, unknown legacy baseline or unproven merge equivalence
- **THEN** retention preserves it as user data with a specific reason rather than deleting it by generation count or age

#### Scenario: Workspace roots include protected state
- **WHEN** build or .xrb contains recordings, proof, keys, tracked or pinned files, KEEP, recovery journals or final packages
- **THEN** the generic retention policy does not enroll that data merely because it lies below an output-looking parent

### Requirement: Temporary delivery inputs have transaction lifetime

Publication, package and source-export staging SHALL belong to an explicit producer lifetime and be removed after its consumers finish, including setup failure and cancellation. Completed temporary stages SHALL not accumulate as retained releases. Cleanup failure SHALL report and retry independently without changing a successfully committed producer result or deleting final output.

#### Scenario: Publisher consumed staged app
- **WHEN** either versioned or unversioned publication completes or fails after its last staged-input read
- **THEN** the stage lifetime closes and removes its owned temporary input while the independently retained publication remains untouched

#### Scenario: Stage construction fails before return
- **WHEN** temporary input creation throws before returning an app path
- **THEN** its registered producer lifetime still cleans the owned partial stage safely

### Requirement: Reader-safe automatic workspace maintenance

Automatic retention SHALL run after producer commit, last reader release or idle startup, outside startup's critical path. It SHALL use producer-specific ownership, immutable references, checked containment and the same locks and leases as readers and writers. Unknown or changed state SHALL refuse mutation with a reason; no successful cleanup claim SHALL hide skipped or failed data.

#### Scenario: Runtime or preview is still reading old output
- **WHEN** a host, service, preview, export, publication or dependency consumer holds a generation lease
- **THEN** retention keeps that generation until its lease safely ends, including an old-client uncertainty fence

#### Scenario: Maintenance races a writer
- **WHEN** catalog, receipt, lock or path identity changes during candidate inspection
- **THEN** cleanup revalidates or refuses that candidate without breaking current routes, references or outside content

#### Scenario: Removal fails after a successful build
- **WHEN** owned obsolete output cannot be fully removed
- **THEN** the build's committed result remains successful, precise maintenance failure and actual removed bytes are reported, and a later idle pass retries safely

### Requirement: Bounded local publication payload history

The local publisher SHALL retain the newest three verified completed releases per publication plus live, requested and active-reader releases. After a successful local catalog mutation it SHALL prune other unprotected owned payloads under its serialized transaction, preserving version high-water and ownership guarantees. This policy SHALL not delete remote or site-repository releases or unreviewed legacy source.

#### Scenario: Local release history grows
- **WHEN** more than three completed local versions exist without protected older readers
- **THEN** newest three payloads and any older live or requested payload remain, obsolete payloads are removed and next-version monotonicity survives

#### Scenario: User unpublishes
- **WHEN** a local live route is withdrawn
- **THEN** the bounded retained history remains available without retaining every historical payload forever

#### Scenario: Remote history or unverified legacy copy exists
- **WHEN** retention encounters production remote history or a legacy import whose completion and exact equivalence are unproven
- **THEN** it leaves that owner untouched rather than turning a local cache policy into a remote or source deletion

### Requirement: Declared download cache does not multiply identical payloads

Managed archive fetching SHALL reuse one verified compressed blob per SHA-256 required by current declared dependency closures, with reader/fetch leases. Successful replacement SHALL retire proven-owned obsolete temporary downloads or unreferenced generated installs. Git or LFS-tracked pins, current declared payloads, active consumers and unknown or licensed source data SHALL remain; duplicate-looking names or sizes SHALL not prove redundancy.

#### Scenario: Same pinned archive is fetched repeatedly
- **WHEN** several fresh generated installs require the same verified archive
- **THEN** the managed download cache holds one reusable blob rather than a full archive per generation, without hardlinking or changing installed runtime file-identity guarantees

#### Scenario: New extraction fails or pin changes
- **WHEN** new archive verification or installation fails before its receipt commits
- **THEN** current usable payload remains, failed partial storage is bounded and a retained consumer's dependencies are not removed

#### Scenario: Three similarly sized vendor directories exist
- **WHEN** candidate copies are only known to have similar names or sizes
- **THEN** automatic retention requires full declared hash, ownership, reference and tracking evidence before removing any, and otherwise reports why each remains

### Requirement: The leak gate finds the short name on its own

Package and source verification SHALL treat the build tool's short name on its own as a build-tool marker wherever a
build carries it as a name: as a string, key, member or camel-case word in text or in a binary's strings, and as a word
of a file or folder name. The same three letters inside another word, or among a binary's other bytes, SHALL NOT be a
marker.

#### Scenario: Configuration key in the host
- **WHEN** a staged host executable holds the short name as a NUL-terminated configuration key
- **THEN** the build fails with the build-tool marker finding and names the host file

#### Scenario: Export or type name in a library
- **WHEN** a staged library exports a camel-case name starting with the short name, or its type descriptors name such a type
- **THEN** the build fails with the build-tool marker finding and names that library

#### Scenario: Name in an app script
- **WHEN** a staged app script or settings file holds the short name as a string, a key or a member
- **THEN** the build fails with the build-tool marker finding and names that file

#### Scenario: Chance letters in a vendor library or minified code
- **WHEN** a staged vendor library holds the three letters among other bytes, or minified code names a variable with them
- **THEN** that occurrence alone is not a build-tool marker

### Requirement: Core binaries pass plugin settings under neutral names

The host and the provider session SHALL pass each plugin its executable, data and plugin folders, its debug image
setting and its view under the configuration key `host`. The native plugin SDK header SHALL tag each struct `App*`
behind its `Xrb*` typedef, so that a plugin binary's type names carry no build-tool name, with the ABI's layout, symbols
and version unchanged.

#### Scenario: Plugin reads its data folder
- **WHEN** the host starts a plugin
- **THEN** the plugin's configuration holds its data folder at `host.dataDir`

#### Scenario: Plugin built against the header
- **WHEN** a C++ plugin uses the SDK types in a lambda or `std::function`
- **THEN** its type descriptors name the `App*` tags and the package check finds no build-tool marker in them

### Requirement: A package keeps its data in a shared folder

A new Windows package SHALL freeze its checked per-app storage identity and explicit domain assignment in its host configuration. The host SHALL resolve the appropriate Windows known folder before opening its log. Existing packages SHALL retain their frozen `dataFolder` behavior.

#### Scenario: Blank setting
- **WHEN** a new package is built without an assigned domain
- **THEN** its configuration selects the Local AppData Apps namespace and its stable package ID

#### Scenario: Unsafe name
- **WHEN** a domain or package ID could escape its root or name a Windows device
- **THEN** Build and native startup refuse it instead of selecting another root

### Requirement: Moving an app's earlier data never loses it

A legacy package with a frozen shared-folder contract SHALL retain its existing migration behavior. A package with the new storage contract SHALL NOT migrate or reuse data from any earlier root.

#### Scenario: Earlier folder
- **WHEN** a legacy package with saved choices starts with a shared folder for the first time
- **THEN** the choices are in the shared folder and the earlier folder is gone

#### Scenario: Conflict or failed move
- **WHEN** the legacy shared folder already holds the app, or its rename fails
- **THEN** both folders keep their files, and a failed move keeps the legacy app on its earlier folder

#### Scenario: New storage contract
- **WHEN** an earlier folder exists and a new package starts with its frozen storage identity
- **THEN** the earlier folder remains untouched and the package uses only its selected root

### Requirement: An eligible delivery node can select one backward-compatible payload variant

A plugin MAY declare `deliveryVariants` in `xrb-plugin.json` to select replacements for an existing payload or runtime node by exact setting values. The base node SHALL stay eligible under its original predicate. Current core SHALL prepare and verify exactly the chosen payload or the base payload, and older core SHALL keep the base graph unchanged.

#### Scenario: The plugin ships a compatible default

- **WHEN** older core ignores the variant declaration or current core has no matching alternative for an eligible node
- **THEN** the package contains its base inventory and no alternative inventory

#### Scenario: Current core matches a single alternative

- **WHEN** an eligible provider's frozen configuration matches the node's alternative
- **THEN** preparation, resolution and staging use that replacement only and preserve the original node's requirements, notices and approvals

#### Scenario: Hidden preferences cannot enable an ineligible node

- **WHEN** the opt-in is still saved as enabled but the base node's existing predicate does not match that provider configuration
- **THEN** the node remains excluded and no payload for that node is prepared or shipped

#### Scenario: No deterministic replacement can be selected

- **WHEN** a declaration is invalid, multiple alternatives match the same eligible snapshot, or eligible snapshots disagree on the alternative for the same node
- **THEN** Build refuses the variant selection without combining inventories or falling back to the base

#### Scenario: The selected alternative does not verify

- **WHEN** the selection declaration or chosen payload changes during staging, or a chosen payload fails the ordinary delivery checks
- **THEN** Build refuses to publish output without trying another payload

### Requirement: Voice asset path findings are reviewed narrowly

Package builds SHALL accept the built-in upstream path reviews for the five pinned voice model and runtime files only at their exact package destinations, with matching file hashes and exact finding counts and digests. Source exports, replacement bytes and other destinations SHALL receive the ordinary path checks. Branding, credentials and protected author roots SHALL remain blocking.

#### Scenario: An exact reviewed voice file is packaged
- **WHEN** a voice file has its pinned bytes, exact package destination and matching reviewed path findings
- **THEN** the upstream findings alone do not block the package
- **AND** branding, credential and protected author-root findings still block it

#### Scenario: A voice file or destination differs
- **WHEN** the file bytes, destination or reviewed finding inventory differ, or the operation is source export
- **THEN** the built-in voice review does not waive the ordinary path checks

### Requirement: Unicode regex ranges do not become author paths

The ordinary path verdict SHALL distinguish generated text regex character classes from UNC paths when a candidate is between `[` or `-` and `]`, contains at least three escaped Unicode code points and consists only of those escapes, dashes, periods and digits. Those candidates SHALL remain in the v1 supplier-review finding inventory. Actual author paths SHALL remain blocking.

#### Scenario: A generated Unicode range resembles a UNC path
- **WHEN** a text regex character class meets the Unicode-range conditions
- **THEN** it alone does not produce an author-path verdict and its v1 finding inventory is unchanged

#### Scenario: A real UNC path is present
- **WHEN** text contains an actual UNC author path rather than such a character class
- **THEN** the ordinary author-path check blocks delivery
