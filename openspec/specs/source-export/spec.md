# source-export Specification

## Purpose

Defines portable app-source exports, their verified dependency boundary and standalone browser/native launchers.

## Requirements

### Requirement: Source export through the pipeline

The panel SHALL export an app as a zip produced by the source target from the verified staged tree. The zip SHALL contain the app source, its lockfile, the neutral runtime package and the runtime payloads of the plugins the app resolves to, and nothing from the build tool.

#### Scenario: Export a hand app
- **WHEN** the person exports an app that uses hands
- **THEN** the zip contains the app, the runtime package, the bundled host and the selected provider's payload under neutral names

#### Scenario: Native export with the real host and a provider
- **WHEN** the person exports a native app whose host and selected provider DLL were built from current sources
- **THEN** both pass strict source verification without any exception and the zip is written

#### Scenario: Hidden and compiled dependency payloads
- **WHEN** a selected local dependency needs concrete or wildcard entries and sibling assets under a dot-prefixed folder or a compiled output folder
- **THEN** those payload files are present in the staged tree and ZIP and the exported app installs and builds with its frozen dependency closure

#### Scenario: Entry into excluded state
- **WHEN** a declared entry points into Git metadata, installed dependencies, caches or secret files
- **THEN** export fails with the package, manifest field and target before returning a verified tree or ZIP

#### Scenario: One materialization plan
- **WHEN** the pipeline verifies local package entry completeness
- **THEN** it checks the same planned destinations used for copying and checks the actual materialized declaration before verification, with no additional dot-file exclusion

#### Scenario: Leak finding
- **WHEN** a staged file contains a build-tool marker
- **THEN** the export fails, names the file and writes no zip

### Requirement: One start script runs the export

The zip root SHALL contain start scripts that install pinned dependencies and run the app in a browser, or with the bundled host when the app needs native input or display.

#### Scenario: Unpacked on another machine
- **WHEN** the client unpacks the zip on a machine with Node and runs the start script
- **THEN** the app starts without the build tool installed

### Requirement: Source payload omits tests

Source payloads SHALL leave out test folders, test and spec files and the READMEs of bundled dependencies, which are not needed to run or rebuild the app. The app's own README SHALL remain as README.app.md.

#### Scenario: App with tests and a vendored package

- **WHEN** an app with a test folder and a vendored package README is exported or embedded
- **THEN** neither file is in the payload and the app README is delivered as README.app.md

### Requirement: Desktop export resolves the same native CPU hand prerequisites

Desktop-native export SHALL resolve the same frozen hand provider/profile, supported CPU mesh and prerequisites as embedded hosted delivery through the shared resolver. Native payload bytes SHALL retain their verified inventory independently of app-source pruning. Unsupported mode/context, missing distributed prerequisites or non-neutral native content SHALL block export rather than claim a degraded working hand.

#### Scenario: Supported hand export
- **WHEN** a Desktop-native export requests a supported CPU mesh
- **THEN** its selected native closure requires the provider/config/calibration/libraries, distributable CPU mesh runtime and notices with relative launch metadata
- **AND** unavailable or nonportable distributed prerequisites prevent publishing a ZIP

#### Scenario: Correction-enabled export
- **WHEN** a Desktop-native export has enabled correction
- **THEN** it proceeds without correction and explicitly reports that omission instead of refusing or claiming correction active

#### Scenario: Non-CPU export
- **WHEN** a Desktop-native export requests a non-CPU mesh preset
- **THEN** the shared resolver refuses with CPU/other-preset guidance without projecting settings

#### Scenario: Export is not online packaging
- **WHEN** the saved package Embed setting is off
- **THEN** Desktop-native export resolves an embedded local context independent of that package choice

#### Scenario: Runtime operational folders
- **WHEN** an approved verified native runtime requires test/build-folder files
- **THEN** app-source pruning does not remove them after verification

#### Scenario: Renamed branded binary
- **WHEN** a native binary is renamed but retains prohibited author paths/markers
- **THEN** export still fails without binary patching or a source-branding waiver

#### Scenario: Source rebuild versus offline runtime
- **WHEN** export reports prerequisite readiness
- **THEN** included runtime prerequisites and separate JavaScript rebuild requirements remain distinct, without claiming a fresh registry install is offline

### Requirement: Exports carry the app's name and the Run settings

Source export SHALL keep `<App name>-<generation>.zip` and `<App name>.cmd`/`<App name>.sh`. It SHALL consume the current Run platform's admitted snapshot through the shared delivery projection, but remain a local portable source delivery, independent of Publish, package Embed and signing. The same rules SHALL apply to source requested by a packager.

#### Scenario: Export an app
- **WHEN** the person exports an app named Demo
- **THEN** the export is `Demo-<generation>.zip` with `Demo.cmd` and `Demo.sh`, and starts with the applicable admitted settings

#### Scenario: Native launch config and browser source
- **WHEN** an export needs a native host or its browser-only source is rebuilt
- **THEN** native config carries the supported provider selection, fullscreen, camera projection, display fallback, cursor and applicable portable runtime settings; browser HTML carries only supported web settings
- **AND** author sources stay unchanged and unsupported settings do not become paths, machine bindings or credentials in the archive

#### Scenario: Headset source is not the live publication
- **WHEN** Export or a Headset target stages source with controller input selected
- **THEN** staged HTML uses the admitted web input and app-owned mapping within supported source capabilities, retaining the simple-model substitution where source does not include realistic assets
- **AND** an export changes neither the live page nor the launcher and has no signing requirement

### Requirement: Source payload omits agent scratch

Source payloads SHALL leave out `.artifacts` folders at any depth, which hold agent and tool scratch such as proof builds, captures, browser profiles and logs. A file under `.artifacts` that changes while an export stages the source SHALL NOT fail the export.

#### Scenario: An agent rewrites its proof during an export

- **WHEN** a file under the app's `.artifacts` folder changes while the export stages the source
- **THEN** the export finishes, and neither the staged tree nor the ZIP contains `.artifacts`
