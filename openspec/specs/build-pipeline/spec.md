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

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string outside reviewed host/ABI exceptions. Blocking findings SHALL name the staged path and reason and leave output unchanged. Completeness and all non-app leak checks SHALL remain blocking.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker outside the reviewed host exception list
- **THEN** the build fails, names that file, and leaves the output folder unchanged

### Requirement: Temporary SDK app-branding compatibility

Until roadmap step 2 (`neutral-app-runtime`, PR #79), app-file branding under `app/` SHALL emit visible job-output warnings naming the staged path and reason, without blocking an otherwise valid current SDK app package. Step 2 SHALL remove this window and restore blocking app-branding checks. No other gate SHALL be relaxed.

#### Scenario: Marker in current SDK app output
- **WHEN** a staged current SDK app file contains a build-tool marker before roadmap step 2 lands
- **THEN** job output warns with that file and the reason, and the target receives the verified tree if no blocking finding exists
