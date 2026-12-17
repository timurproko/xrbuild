# Hand input delta

## MODIFIED Requirements

### Requirement: Logical Hand input

The app Input selector SHALL show logical Hand alongside Mouse and Keyboard, not individual skeleton providers. A new Hand choice SHALL require an installed, enabled compatible source. A previously selected but incompatible Hand value SHALL stay selected as unavailable.

#### Scenario: Installed native source
- **WHEN** an enabled native skeleton provider is installed for a native application
- **THEN** Input offers Hand and does not offer that provider as a separate input kind

#### Scenario: No compatible source
- **WHEN** no installed enabled source supports the application's execution context
- **THEN** Hand is not offered as a new choice, but previously selected Hand remains selected as unavailable until corrected or supported again

### Requirement: One global selected source

Standalone Hands SHALL retain its workspace base choice. App operations SHALL resolve the current platform's Hands reference or applicable unset default and pin at most one source in the admitted operation. An unset source MAY use the unique installed, enabled, compatible real source; otherwise Hand requires a choice. Resolution SHALL NOT write Hands settings, and changes SHALL NOT switch live acquisition.

#### Scenario: Two logical-Hand applications
- **WHEN** two apps share a Hands library preset and the user saves a different source in that preset
- **THEN** both apps' next launches use that source, and an existing running app retains its original source

#### Scenario: Unique real source initially
- **WHEN** no source is set and exactly one real source is installed and enabled in the execution context
- **THEN** the launch pins that source in its snapshot before starting without saving it as a new Hands choice

#### Scenario: Zero or multiple real sources initially
- **WHEN** no source is set and zero or several real sources qualify
- **THEN** Hand requires an explicit choice and synthetic or replay sources are not automatically selected

#### Scenario: Adjustment after source Save
- **WHEN** a different source was saved during a managed run and the user applies adjustments
- **THEN** the current run receives the adjustments while retaining its original source and policy

### Requirement: Consistent execution and package resolution

Managed native runs, Browser previews and packages SHALL resolve logical Hand before execution or dependency staging. Only one source SHALL feed logical Hand. An incompatible source SHALL block managed Run, including built and dev Browser preview. Headset delivery SHALL retain its own WebXR input policy. Packages SHALL freeze a portable resolution without the author's workspace or panel at runtime.

#### Scenario: Native built and dev runs
- **WHEN** the same Hand-enabled app is launched in built and development modes
- **THEN** both receive the same selected concrete provider and effective provider settings

#### Scenario: Browser context mismatch
- **WHEN** a managed Browser built or dev Run requests Hand with a native-only tracker
- **THEN** the action refuses with the platform mismatch reason before admitting a preview, with no reduced-input launch, native worker or substitute WebXR source

#### Scenario: WebXR source
- **WHEN** the selected browser source is WebXR
- **THEN** hand delivery uses the existing joint adapter only in an explicitly entered supported session

#### Scenario: Offline package
- **WHEN** a native package is built and the workspace selection subsequently changes
- **THEN** the package retains its checked concrete provider/configuration snapshot and runs without reading workspace preferences

### Requirement: Normalize all provider inputs to Hand

Saved concrete hand-provider inputs SHALL be read as logical Hand, including unknown names and arrays naming several providers. Historical names SHALL NOT select individual sources; the admitted Hands reference or applicable unset default supplies the source. Reads SHALL NOT rewrite manifests; the next applicable input Save SHALL preserve plugin configuration.

#### Scenario: Old application names another provider
- **WHEN** an application's saved input names a different provider from its resolved Hands reference or unset default
- **THEN** Run uses the resolved source and does not rewrite the app manifest to match it

#### Scenario: Several old names
- **WHEN** an input list names several concrete hand providers
- **THEN** they are represented as one Hand and at most one resolved source launches

#### Scenario: Next settings save
- **WHEN** inputs for an old application are explicitly saved
- **THEN** the new working values hold canonical logical inputs and the app's unrelated plugin configuration is retained

### Requirement: Per-platform Hand availability

The panel, Run and delivery SHALL compute Hand availability from the same declared source facts for the relevant platform. Managed Run SHALL refuse an incompatible selected Hand source. Only a non-Headset Publish with an otherwise resolved native-only source MAY project browser Hand Off and log the mismatch once; it SHALL NOT substitute a source or modify saved intent.

#### Scenario: Shared answer for every caller
- **WHEN** panel inventory, Run and delivery ask whether Hand is available for the same execution context
- **THEN** they receive the same availability, provider identity and reason from the shared rule, without treating a Publish projection as a valid managed Run

#### Scenario: Panel offers Hand per platform
- **WHEN** a saved Hand selection's source does not support the app's current Run platform
- **THEN** it remains selected and visibly unavailable, and a fresh compatible choice can be made without replacing the saved preset

#### Scenario: Incompatible non-Headset publication
- **WHEN** a non-Headset app is published with Hand selected and a resolved tracker whose only problem is that it supports native execution but not Browser
- **THEN** the publisher stages and serves Hand Off and logs the mismatch once, without starting a native worker, choosing WebXR, changing publication identity or rewriting the saved input or reference

#### Scenario: Missing reference is not a Publish mismatch
- **WHEN** a non-Headset Publish cannot resolve an explicit applicable Hands reference or the saved source is missing or disabled
- **THEN** the operation reports that failure rather than treating it as a native-only source or choosing a fallback
