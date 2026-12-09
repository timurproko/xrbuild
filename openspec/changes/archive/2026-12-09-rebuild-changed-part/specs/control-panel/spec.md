## ADDED Requirements

### Requirement: Application components follow plugin inputs

Application components SHALL count as changed only when a file of an embedded plugin package, of a package it depends on, or a shared input changed. A change confined to an embedded app SHALL NOT ask for Rebuild, lock Publish or Build, or require a restart. A component rebuild SHALL build only plugin packages and their dependencies.

#### Scenario: Embedded app edited
- **WHEN** a source file of one embedded app changes and nothing else does
- **THEN** no Rebuild needed notice appears, Publish and Build stay usable for every app, and plugin services stay loaded

#### Scenario: Plugin edited
- **WHEN** a file of an embedded plugin package changes
- **THEN** application components need a rebuild, and that rebuild runs no app's build script

### Requirement: Embedded app builds follow their own inputs

An embedded app's cached web build and working copy SHALL count as outdated only when that app's own files, a workspace package it depends on, or a shared input changed.

#### Scenario: Another app changed
- **WHEN** one embedded app's source changes
- **THEN** every other embedded app's cached build and working copy stay current

#### Scenario: A dependency changed
- **WHEN** a package that an embedded app depends on changes
- **THEN** that app's cached build is outdated, and its rebuild builds the dependency first

### Requirement: Unattributed inputs invalidate everything

A file that belongs to no workspace package, the lock file, the dependency pins and the build recipe version SHALL be inputs of application components and of every embedded app build. A setting SHALL restore one fingerprint for everything. Results prepared for a part SHALL equal the results of a build from zero.

#### Scenario: Lock file changed
- **WHEN** the embedded lock file changes
- **THEN** application components and every embedded app build are outdated

#### Scenario: Single fingerprint restored
- **WHEN** the setting selects one fingerprint for everything
- **THEN** any embedded change makes components and every embedded app build outdated, as before this change

#### Scenario: Recipe changed without a decision
- **WHEN** a panel source file of the build recipe changes and neither the recipe version nor its recorded hash is updated
- **THEN** the guard test fails
