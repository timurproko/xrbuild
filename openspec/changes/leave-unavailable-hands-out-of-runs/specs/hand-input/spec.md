## MODIFIED Requirements

### Requirement: Consistent execution and package resolution

Managed native runs, Browser previews and packages SHALL resolve logical Hand before execution or dependency staging. Only one source SHALL feed logical Hand. A managed Run, including built and dev Browser preview, whose source cannot run SHALL start without Hand and log why once. Headset delivery SHALL retain its own WebXR input policy. Packages SHALL freeze a portable resolution without the author's workspace or panel at runtime.

#### Scenario: Native built and dev runs
- **WHEN** the same Hand-enabled app is launched in built and development modes
- **THEN** both receive the same selected concrete provider and effective provider settings

#### Scenario: Browser context mismatch
- **WHEN** a managed Browser built or dev Run requests Hand with a native-only tracker
- **THEN** the preview starts with Hand off and one log line naming the platform mismatch, with no native worker or substitute WebXR source

#### Scenario: WebXR source
- **WHEN** the selected browser source is WebXR
- **THEN** hand delivery uses the existing joint adapter only in an explicitly entered supported session

#### Scenario: Offline package
- **WHEN** a native package is built and the workspace selection subsequently changes
- **THEN** the package retains its checked concrete provider/configuration snapshot and runs without reading workspace preferences

### Requirement: Per-platform Hand availability

The panel, Run and delivery SHALL compute Hand availability from the same declared source facts for the relevant platform. Managed Run SHALL leave out a Hand source that cannot run and log why once. Of the other operations, only a non-Headset Publish with an otherwise resolved native-only source MAY project browser Hand Off and log the mismatch once. Neither SHALL substitute a source or modify saved intent.

#### Scenario: Shared answer for every caller
- **WHEN** panel inventory, Run and delivery ask whether Hand is available for the same execution context
- **THEN** they receive the same availability, provider identity and reason from the shared rule, without treating a Publish projection as a valid managed Run

#### Scenario: Panel offers Hand per platform
- **WHEN** a saved Hand selection's source does not support the app's current Run platform
- **THEN** Run's Input does not list Hands, the selection stays saved for a platform that runs it, and a fresh compatible choice can be made without replacing the saved preset

#### Scenario: Managed Run without an available source
- **WHEN** a managed native Run or Browser preview has Hand selected and its source is missing, disabled, not chosen or runs on another platform only
- **THEN** the app starts without Hand and its log names the reason once, with no error dialog and no substitute source, while a deleted Hands preset still refuses

#### Scenario: Incompatible non-Headset publication
- **WHEN** a non-Headset app is published with Hand selected and a resolved tracker whose only problem is that it supports native execution but not Browser
- **THEN** the publisher stages and serves Hand Off and logs the mismatch once, without starting a native worker, choosing WebXR, changing publication identity or rewriting the saved input or reference

#### Scenario: Missing reference is not a Publish mismatch
- **WHEN** a non-Headset Publish cannot resolve an explicit applicable Hands reference or the saved source is missing or disabled
- **THEN** the operation reports that failure rather than treating it as a native-only source or choosing a fallback
