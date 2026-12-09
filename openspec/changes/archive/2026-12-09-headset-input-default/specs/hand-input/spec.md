## ADDED Requirements

### Requirement: Headset builds receive WebXR hands by default

An app built for the headset SHALL resolve Hand to the core WebXR hands source, whatever its Input list and Hands preset name, unless its headset setting turns hands off. Its WebXR session SHALL request hand tracking as an optional feature. Resolving it SHALL NOT change the workspace Hands choice.

#### Scenario: Fresh app built for the headset
- **WHEN** a new app whose inputs are only Mouse is packaged or published for the headset
- **THEN** its page uses WebXR hands and its session requests the optional hand-tracking feature

#### Scenario: Hands preset names a desktop tracker
- **WHEN** a headset app is built while the Hands preset selects a native-only provider
- **THEN** the build uses WebXR hands, reports no skipped Hand notice and leaves the Hands preset unchanged

#### Scenario: Author turns hands off
- **WHEN** a headset app's headset setting turns hands off
- **THEN** its page runs without Hand and its session does not request hand tracking

#### Scenario: Host target unchanged
- **WHEN** an app with the host target and inputs of only Mouse is previewed, run or packaged
- **THEN** Hand stays off exactly as before

## MODIFIED Requirements

### Requirement: Consistent execution and package resolution

Managed native runs, development runs, browser previews and packages SHALL resolve logical Hand before execution or dependency staging. Only one source SHALL feed logical Hand. A native context with a source that does not support it SHALL fail explicitly; a browser context SHALL follow per-platform Hand availability, except headset builds, which follow the headset default. Packages SHALL freeze a portable resolved selection without requiring the author's panel or workspace at runtime.

#### Scenario: Native built and dev runs
- **WHEN** the same Hand-enabled app is launched in built and development modes
- **THEN** both receive the same selected concrete provider and effective provider settings

#### Scenario: Browser context mismatch
- **WHEN** a Hand-enabled browser preview or publication of an app not built for the headset selects a native-only source
- **THEN** it runs without Hand input, logs once that the selected source does not run in the browser, and neither starts a native worker nor selects WebXR

#### Scenario: WebXR source
- **WHEN** the selected browser source is WebXR
- **THEN** hand delivery uses the existing joint adapter only in an explicitly entered supported session

#### Scenario: Offline package
- **WHEN** a native package is built and the workspace selection subsequently changes
- **THEN** the package retains its checked concrete provider/configuration snapshot and runs without reading workspace preferences
