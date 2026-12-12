# app-runtime Specification

## Purpose

Defines the standalone neutral app runtime, its package entries and dependency boundary, and explicit migration of legacy app sources and manifests without automatic rewrites.

## Requirements

### Requirement: Neutral standalone runtime package

Apps SHALL get the SDK, React bindings and UI kit from one standalone package with neutral package names, export names, globals, storage keys and log prefixes. The package SHALL not import from core sources outside itself.

#### Scenario: App imports
- **WHEN** an app created from the template is inspected
- **THEN** it imports only the neutral runtime package and ordinary third-party packages

### Requirement: App projects do not reference the core

An app's project file, Vite config and source SHALL not reference the core checkout path, the core path variable or the build tool's name. The panel SHALL supply what it needs at run time without writing it into app files.

#### Scenario: App folder without core
- **WHEN** an app folder is copied to a machine without the core and its dependencies are installed
- **THEN** its development server starts and the app runs with browser emulation

### Requirement: Explicit migration of older apps

The panel SHALL read apps that use the previous project file and packages, and SHALL migrate an app only on an explicit request, listing every change in the job log.

#### Scenario: Older workspace app
- **WHEN** an older workspace app is opened
- **THEN** it runs unchanged and offers migration without rewriting files on its own

### Requirement: Host info carries the app version

The runtime's host info SHALL carry `appVersion` when one is known: a built package's version, or for a panel Run the manifest version of the app's current Build platform. The value SHALL be 1 to 32 letters, digits, `.`, `-` or `+`, starting with a letter or digit; anything else SHALL be dropped, and no version SHALL be shown when none is known.

#### Scenario: Built package
- **WHEN** a package built as version 0.1.7 starts
- **THEN** `getHostInfo()?.appVersion` is `0.1.7`

#### Scenario: Panel run
- **WHEN** the panel runs an app whose Build platform's manifest version is 0.1.6
- **THEN** `getHostInfo()?.appVersion` is `0.1.6`

#### Scenario: Unknown version
- **WHEN** no version is known, the page runs in a plain browser or the host is older
- **THEN** `appVersion` is absent

### Requirement: A published page reports its release version

Publication with a version SHALL stamp that version into the published page, and `getAppVersion()` SHALL return it on that page in a plain browser. Inside the native host `getAppVersion()` SHALL return the host info's `appVersion`. `getHostInfo()` SHALL stay null outside the host. An invalid or missing version SHALL give no version.

#### Scenario: Published release
- **WHEN** a release published as 0.1.1 is opened from its public address in a plain browser
- **THEN** `getAppVersion()` is `0.1.1` and `getHostInfo()` is null

#### Scenario: Older release activated
- **WHEN** 0.1.0 and then 0.1.1 are published and 0.1.0 is activated again
- **THEN** the live page's `getAppVersion()` is `0.1.0`

#### Scenario: Inside the native host
- **WHEN** a page carrying a stamped version runs in the native host whose host info gives `appVersion` 0.1.7
- **THEN** `getAppVersion()` is `0.1.7` and the page runs hosted exactly as before

#### Scenario: No version
- **WHEN** a page has no stamped version or an invalid one and no host
- **THEN** `getAppVersion()` is undefined

### Requirement: Native recorded-input consumer bridge
The runtime SHALL bind normalized recorded-input transactions to its actual serialized consumer through the current native document bridge. Cancellation and controls SHALL run independently of rendering, with generation checks before effects. The bridge SHALL register only actual implemented kind/schema/mode sinks and SHALL NOT infer replay support from codecs or ordinary host metadata.

#### Scenario: A paused renderer receives control
- **WHEN** frame rendering is paused and an authorized reset or release arrives
- **THEN** the consumer applies and acknowledges it without a render tick
- **AND** a staged event is not falsely consumed

#### Scenario: A context is replaced
- **WHEN** the old context or one of its delayed callbacks replies after replacement
- **THEN** no old event or acknowledgement reaches the replacement consumer or reopens retired data authority

### Requirement: Packaged XR startup follows the resolved Headset run mode

A generated headset launch SHALL convey its frozen Headset run mode to the runtime. Immersive SHALL request a supported immersive session after initialization using existing session machinery. Framed SHALL suppress all automatic immersive entry, including URL requests, source auto-entry options and session-grant callbacks, but SHALL retain explicit Enter on capable browsers. AR versus VR session kind SHALL remain a separate choice.

#### Scenario: Immersive launch

- **WHEN** a generated Immersive launcher opens bundled or published app content in a capable browser
- **THEN** the runtime requests the supported immersive session without requiring an in-page Enter click
- **AND** duplicate startup or session-grant signals do not create concurrent requests

#### Scenario: Framed overrides automatic requests

- **WHEN** a generated Framed launch loads app code that requests automatic entry or receives a session-grant event
- **THEN** no automatic immersive session request is made

#### Scenario: Explicit entry remains available

- **WHEN** a person explicitly chooses Enter after a Framed launch in a capable browser
- **THEN** the runtime may start an immersive session through the existing explicit-entry path

#### Scenario: Preset-specific online launch

- **WHEN** the same published app is opened by packages built from different Headset start-mode presets
- **THEN** each generated launcher conveys its own frozen initial mode and the page follows that mode without republishing solely to change the preset

#### Scenario: Unmarked browser or native host run

- **WHEN** an ordinary Browser page has no packaged start-mode metadata or the app runs inside the native host
- **THEN** its prior startup behavior is unchanged

#### Scenario: Unsupported or denied immersive session

- **WHEN** the requested immersive session is unavailable or refused
- **THEN** the app reports the actual capability or permission failure and does not report successful immersive entry
