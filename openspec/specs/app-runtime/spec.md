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

### Requirement: Automatic managed mouse adapter binding

The runtime SHALL bind a managed mouse adapter only after its current app policy, surface mapping and cancellation hooks are ready and the compiled native backend supports the same route. Discovery SHALL not infer support from a codec or copied metadata. Runtime teardown SHALL retire mouse work and preserve the exact cleanup-only path. Older and unmanaged peers SHALL retain ordinary live input without receiving replay authority.

#### Scenario: Compatible current Desktop app
- **WHEN** an authorized managed Desktop document has a ready runtime surface and matching real mouse backend
- **THEN** its current consumer advertises the implemented mouse route with core-owned enabled policy and proven state-record support
- **AND** keyboard, text and managed hand adapters are not advertised by that mouse registration

#### Scenario: Mouse is disabled or sink unavailable
- **WHEN** a supported mouse route is disabled by launch policy or loses its required sink or mapping
- **THEN** adoption refuses the supported track rather than silently omitting it or inventing another target

#### Scenario: Missing native implementation or older runtime
- **WHEN** only the generic codec, native lane or older runtime is present
- **THEN** no real mouse replay capability is inferred and ordinary live input remains compatible

### Requirement: Source-scoped runtime mouse cancellation

Runtime interaction and component-pointer handling SHALL distinguish leased mouse cancellation from ordinary pointer release. It SHALL clear owned press, drag and capture without activation, preserve unrelated input ownership and suppress stale follow-on clicks. A cancellation notification SHALL not be described as rollback of arbitrary application side effects.

#### Scenario: Cancel at a pressed target
- **WHEN** a replay discontinuity cancels a pressed interaction or component target
- **THEN** the runtime emits cancellation rather than normal release activation and a delayed old up or click cannot activate it

#### Scenario: Fresh eligible gesture after cancellation
- **WHEN** cancellation is followed by observed neutral state and a later new eligible down and up
- **THEN** ordinary mouse interaction and supported browser defaults work again without permanent suppression

#### Scenario: Rendering stays paused
- **WHEN** the current app has paused animation callbacks and receives mouse reset or release
- **THEN** cancellation and applied acknowledgement complete without advancing rendering, app simulation or unrelated input state

### Requirement: Automatic managed hands adapter binding

The runtime SHALL bind managed hands only to an authorized current document with matching native support and enabled hand policy. It SHALL reuse its existing hand ingress, processing, interaction and mesh seams, fence live observations during ownership, and support control/cancellation without rendering. Teardown or failed cleanup SHALL end replay muting within the shared wall deadline. Older/unmanaged peers and standalone Hands SHALL retain ordinary behavior.

#### Scenario: Current app with hands enabled
- **WHEN** a managed app has an initialized native hand pipeline and a matching implemented backend
- **THEN** its consumer advertises the hands raw route with core-owned enabled policy and applied ordered acknowledgements
- **AND** replay observations enter the same processing path and visible-capture contact barrier as the existing hand pipeline

#### Scenario: App rendering is paused or lane is lost
- **WHEN** an authorized release or kind-loss cleanup reaches a paused app, or its receipt/caller is lost
- **THEN** cleanup does not wait for a render tick, stale callbacks cannot reassert ownership, and replay muting ends by the shared deadline without activating held gestures

#### Scenario: Ordinary mouse or standalone Hands runs alongside the change
- **WHEN** an app uses mouse replay or the standalone Hands module uses its existing replay protocol
- **THEN** their existing packets, processing, clocks, cancellation and support behavior remain unchanged by managed hands registration

### Requirement: Mouse buttons are app input

The runtime SHALL keep the browser context menu off the app page in every run, press and release interaction targets
with the left mouse button only, and report each mouse button press and release over the app to listeners by button
name, including buttons pressed or released while another is held.

#### Scenario: A right click reaches the app without a context menu

- **WHEN** the user right-clicks over a running app
- **THEN** no context menu opens and `onMouseButton` listeners hear a right `down` and then a right `up`

#### Scenario: Right and middle buttons do not press UI

- **WHEN** the user presses the right or middle button over an interaction target
- **THEN** the target is neither pressed nor released

#### Scenario: Chorded buttons are reported

- **GIVEN** the left button is held
- **WHEN** the user presses and releases the right button
- **THEN** listeners hear right `down` and `up` with left still listed as held
