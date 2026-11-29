# source-export Specification

## Purpose

Defines portable app-source exports, their verified dependency boundary and standalone browser/native launchers.

## Requirements

### Requirement: Source export through the pipeline

The panel SHALL export an app as a zip produced by the source target from the verified staged tree. The zip SHALL contain the app source, its lockfile, the neutral runtime package and the runtime payloads of the plugins the app resolves to, and nothing from the build tool.

#### Scenario: Export a hand app
- **WHEN** the person exports an app that uses hands
- **THEN** the zip contains the app, the runtime package, the bundled host and the selected provider's payload under neutral names

#### Scenario: Leak finding
- **WHEN** a staged file contains a build-tool marker
- **THEN** the export fails, names the file and writes no zip

### Requirement: One start script runs the export

The zip root SHALL contain start scripts that install pinned dependencies and run the app in a browser, or with the bundled host when the app needs native input or display.

#### Scenario: Unpacked on another machine
- **WHEN** the client unpacks the zip on a machine with Node and runs the start script
- **THEN** the app starts without the build tool installed
