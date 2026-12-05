## ADDED Requirements

### Requirement: Apps and services are stale only for their own inputs

A managed app SHALL be stale only when its own files, a package it depends on, its recipe, its pinned dependencies or a build setting it consumes changed. Activated services SHALL have their own input set and SHALL build only their own recipes and prerequisites. An input that cannot be determined SHALL count as changed. Explicit app Rebuild SHALL stay forced and Publish SHALL build fresh.

#### Scenario: Style edit in one app
- **WHEN** a stylesheet of one embedded app changes and nothing else does
- **THEN** activated services and every other app stay ready, and no install, bundle or native command runs for them

#### Scenario: Shared package edit
- **WHEN** a source file of a package that two apps depend on changes
- **THEN** both apps are stale and an app that does not depend on it stays ready

#### Scenario: Output was modified
- **WHEN** an app's inputs are unchanged but its recorded output is missing or differs
- **THEN** the app is not reused and is built again

#### Scenario: Dependency cannot be resolved
- **WHEN** an app references a package whose location cannot be resolved
- **THEN** the app uses the whole-tree inputs, and the job output names the reason

### Requirement: Native preparation builds only changed units

The host, each native plugin and each declared native contribution SHALL have a separate readiness decision from source bytes and membership, compiler and generator, configuration, SDK headers and pinned dependencies, with output integrity checked separately. Rebuild, Run preparation and Update SHALL build only units that are not ready. A contribution with undeclared inputs SHALL be built whenever its plugin is selected. The explicit host build command SHALL stay forced.

#### Scenario: Nothing changed
- **WHEN** Rebuild runs and no native input changed since the last successful build
- **THEN** no compiler command runs

#### Scenario: Timestamp-only change
- **WHEN** a native source file gets a newer timestamp with identical contents
- **THEN** its unit stays ready and no compiler command runs

#### Scenario: One plugin changed
- **WHEN** a source file of one plugin changes
- **THEN** only that plugin is built, and the host and other plugins are not

#### Scenario: SDK header changed
- **WHEN** a plugin SDK header changes
- **THEN** the host and every plugin built against it are built

#### Scenario: Output missing or build interrupted
- **WHEN** a unit's output is missing or changed, or its last build failed or was cancelled
- **THEN** the unit is not ready and is built again
