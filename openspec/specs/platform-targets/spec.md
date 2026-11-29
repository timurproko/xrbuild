# platform-targets Specification

## Purpose

Defines how platform packagers consume verified read-only built and optional source trees through the shared delivery pipeline, keeping package content independent of author and plugin source folders.

## Requirements

### Requirement: Platform packagers are pipeline targets

Every platform packager SHALL implement the target contract, receive only verified read-only staged trees and write only to its output folder.

#### Scenario: Station package
- **WHEN** the person builds a station package
- **THEN** its content comes only from the verified staged tree

### Requirement: Staged source tree for targets

A target SHALL be able to request the staged source tree as a second read-only input, built by the same stages as the source export.

#### Scenario: Headset app with embedded source
- **WHEN** the person builds a headset package for an app
- **THEN** the package embeds the same app source that a source export of that app contains
