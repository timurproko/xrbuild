# Spec Delta

## ADDED Requirements

### Requirement: Headset run-preset start mode

Headset run settings SHALL accept `headset.startMode` as `immersive` or `framed`, defaulting to `immersive` when absent. Named presets SHALL store it with their Headset values; Custom values SHALL use the manifest's existing Headset settings. Build SHALL freeze the selected preset's resolved mode with its other run values, without a separate build-level or application-settings policy.

#### Scenario: Existing values without a mode

- **WHEN** an existing Headset input record or preset has no start mode
- **THEN** it remains readable with its input choices unchanged and resolves Immersive without rewriting saved data or refusing Embedded

#### Scenario: Selected preset wins

- **WHEN** a Headset build selects a Framed preset while the app's Custom values say Immersive
- **THEN** the frozen build mode is Framed and agrees with the selected preset's run summary
- **AND** changing Embedded does not change it

#### Scenario: Custom and older clients

- **WHEN** a build uses Custom run values or an older client supplies no Headset override
- **THEN** Custom resolves its supplied mode or the saved manifest mode respectively, with Immersive as the absent default

#### Scenario: Invalid mode

- **WHEN** a manifest or Headset run-preset request supplies a mode outside the two enum values
- **THEN** validation reports its field before build work instead of selecting another presentation

#### Scenario: UI ownership boundary

- **WHEN** the field and summary integration supplied by the Headset run UI is present
- **THEN** it uses the same stored mode and resolved selected preset as the backend
- **AND** no independent App Settings or Build mode value exists

### Requirement: Headset content and shell are independent

Headset packaging SHALL compose a content source chosen only by Embedded with a launch shell chosen only by start mode. Both bundled and published content SHALL support both Immersive and Framed. Bundled content SHALL be available on first launch without publication or network; online content SHALL use the selected canonical published route. Unsupported device behavior SHALL be reported honestly rather than silently changing either axis.

#### Scenario: Embedded and Immersive

- **WHEN** a headset build selects bundled content and Immersive
- **THEN** its APK contains the verified app inventory and starts that content through the immersive-capable browser shell without contacting a published copy

#### Scenario: Embedded and Framed

- **WHEN** a headset build selects bundled content and Framed
- **THEN** its APK contains the same verified app inventory and initially opens it as a windowed app without automatic immersive entry

#### Scenario: Online and Immersive

- **WHEN** a headset build selects published content and Immersive
- **THEN** its APK opens the canonical published route through the immersive-capable browser shell without embedding built-app assets

#### Scenario: Online and Framed

- **WHEN** a headset build selects published content and Framed
- **THEN** its APK opens the same canonical route as a windowed app without automatic immersive entry or embedded built-app assets

#### Scenario: Earlier package and signing identity

- **WHEN** any supported combination is built
- **THEN** the package ID, signing-identity handling, source inventory verification and previous version protection retain their existing behavior

### Requirement: Immersive browser launch contract

An Immersive headset APK SHALL declare the immersive launch category and application mode and route to the compatible browser's immersive WebXR activity. Framed SHALL use the browser's windowed mode. URL auto-entry, headtracking declarations or fullscreen Android themes alone SHALL NOT count as immersive support. A missing compatible browser SHALL produce an explicit unavailable result, not a local-shell or windowed fallback.

#### Scenario: Launch routing follows mode only

- **WHEN** two packages differ only in Embedded
- **THEN** their mode classification and browser activity route are identical, while their content-source selection differs

#### Scenario: Native binary manifest readback

- **WHEN** all four synthetic projects are compiled or linked into APKs with explicitly provisioned native tools
- **THEN** actual binary manifest and referenced-resource readback distinguishes the two shell modes and the two content configurations
- **AND** launch-contract tests separately check the executable browser routing rather than inferring it from a category

#### Scenario: Device capability evidence

- **WHEN** only synthetic APK, protocol and desktop tests have passed
- **THEN** their results are not described as proof of cold-launch immersive rendering, browser trust, activation transfer or service survival on a headset

### Requirement: Bundled content is scoped and lifecycle-owned

A bundled browser-backed package SHALL expose only its inventoried app assets through a device-loopback content source owned by that app. It SHALL not expose source-export assets, arbitrary files, native control endpoints or non-loopback listeners. Content SHALL stay available while the browser uses the app and have explicit bounded cleanup; failure SHALL not substitute online content.

#### Scenario: Local content request

- **WHEN** the owning launch requests a valid inventoried app path
- **THEN** the local source returns its exact bytes with the correct media type and no external content dependency

#### Scenario: Unsafe or unrelated request

- **WHEN** a request traverses paths, uses an invalid launch namespace, names an unlisted file, requests source-export assets or uses a disallowed method
- **THEN** the local source refuses it without reading another file or changing app state

#### Scenario: Fresh local launch origin

- **WHEN** a bundled app starts a new content-service instance
- **THEN** its browser origin has an unpredictable fresh localhost hostname rather than relying on a recycled port as an app identity
- **AND** the app does not promise persistent browser storage or permissions across fresh launches

#### Scenario: Browser takes foreground

- **WHEN** the browser becomes foreground and loads further app assets or resumes the app
- **THEN** the app-owned content source remains available for the active launch and eventually stops under its documented explicit-stop or idle-cleanup policy
