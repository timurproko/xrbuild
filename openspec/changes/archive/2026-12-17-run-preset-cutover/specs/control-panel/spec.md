# Control panel delta

## ADDED Requirements

### Requirement: Workflow actions share the saved settings receipt

Workflow actions SHALL wait for owned pending platform and working-copy saves and submit the acknowledged revision for the selected app and Run platform. The server SHALL validate that receipt independently. No action SHALL accept an old preset identifier, raw old Run settings or browser-observed runtime controls as authority for portable settings.

#### Scenario: Settings save in progress
- **WHEN** a person chooses a platform or changes a preset-backed field and immediately presses an action on Run, Build, Publish or Export
- **THEN** the action waits for that app's owned save and uses the acknowledged state, or reports the save failure without starting an operation

#### Scenario: Repeated queued action
- **WHEN** an action attaches to an existing queued operation
- **THEN** the existing snapshot and job identity are not replaced with the second request's settings

#### Scenario: Mid-preflight confirmation
- **WHEN** package replacement or preparation needs confirmation and the accepted settings receipt has become stale before an operation is admitted
- **THEN** the retry refuses stale settings rather than treating the confirmation as permission to substitute new settings

## MODIFIED Requirements

### Requirement: Debug overlay app setting

The existing DEBUG section SHALL have one Overlay switch saved in revisioned app settings shared by panel clients. An idle edit SHALL affect later supported launches and builds. An authorized running edit SHALL affect only that run and be discarded on Stop; console widgets SHALL remain independent. Browser, Headset or an unavailable Debug module SHALL hide the section.

#### Scenario: Overlay off
- **WHEN** an app with saved Overlay On is running and the person turns Overlay off
- **THEN** only the running app drops its overlay and the console keeps its widgets
- **AND** after Stop the saved On is restored, and the next Run and supported Build still use it

#### Scenario: Where it shows
- **WHEN** Browser or Headset is selected or Debug is unavailable
- **THEN** Settings shows no DEBUG section

#### Scenario: Overlay off while idle
- **WHEN** the person explicitly saves Off while the app is idle
- **THEN** another client and subsequent supported Run and Build use Off without erasing the selected layouts

### Requirement: Workspace Run presets

The panel SHALL use the separate platform-scoped workspace library and app working copy in existing Run controls. Custom SHALL mean no matching normalized preset on that platform, using previous choice only as a tie-breaker before stable order. Edits SHALL NOT change a named preset until explicit Save. Deleting the last preset SHALL be allowed without losing the app's working values.

#### Scenario: Edit a preset value
- **WHEN** the person changes a working value so no preset on the current platform matches
- **THEN** the section shows Custom and the saved record is unchanged until explicit Save

#### Scenario: Delete the preset in use
- **WHEN** the person deletes the preset the app uses
- **THEN** the app keeps its values, shows another matching preset or Custom, and any admitted operation keeps its original snapshot

#### Scenario: Build from a preset
- **WHEN** a package is built while the current Run platform's values match a preset
- **THEN** the package carries those values where supported by the selected target, independent of Build-only choices

#### Scenario: Identical presets
- **WHEN** more than one preset in the current platform list matches the working values
- **THEN** the previous choice wins only if it matches; otherwise stable list order decides, without writing any preset

### Requirement: Per-app hand preset choice

In an applicable app's existing Hands Settings, the Preset control SHALL save its stable reference in the current Run platform's working copy and be locked during that app's run. Named options SHALL follow the standalone Hands library's order, with no separate Default entry. A missing explicit reference SHALL remain selected and unavailable.

#### Scenario: App without a choice
- **WHEN** no Hands reference has been chosen in the new working copy
- **THEN** the control shows and operations use the first named preset visible in Hands, or the editable base profile when none exist
- **AND** opening settings or resolving the profile does not create or rewrite app settings

#### Scenario: Choosing a preset
- **WHEN** the person chooses a different listed Hands preset
- **THEN** its stable id is saved in this app's current-platform working copy and displayed after reload

#### Scenario: App without component settings
- **WHEN** an app exposes no component settings but supports Hands Settings
- **THEN** its Settings tab still contains the Hands Preset choice

#### Scenario: Chosen preset no longer exists
- **WHEN** the working copy references a deleted named preset
- **THEN** it remains selected as unavailable and does not resolve to the first preset or the base profile

#### Scenario: Embedded app
- **WHEN** the person chooses a preset for a read-only embedded app
- **THEN** only that app's private working copy changes and product sources remain untouched

#### Scenario: Matching Hands order
- **WHEN** Hands has named presets in a persisted order, regardless of the hidden base entry's position
- **THEN** the app dropdown lists the named presets with the same names and order and no separate Default entry, plus its own unavailable reference when applicable

#### Scenario: Legacy or missing reference
- **WHEN** the app still has a legacy app-level choice but no current-platform working reference
- **THEN** the legacy selection is not imported, and the absence of a new choice uses the normal unset default without rewriting the manifest or personal settings

#### Scenario: No named presets
- **WHEN** no named presets exist and no explicit reference is selected
- **THEN** the dropdown has no selectable entries and shows a disabled No presets placeholder, while operations retain the editable base-profile default

#### Scenario: Live tuning after legacy resolution
- **WHEN** an app with no new reference starts with the normal unset default
- **THEN** Hands controls the resolved launch profile and its disabled icon-only preset control identifies the concrete preset and app through its accessible name, not visible name text

### Requirement: App preset applies at start to run, publish and package

Run, Publish, Build and Export SHALL consume the applicable Hands reference resolved once at admission. Managed desktop runs SHALL also use admitted post-processing. Built outputs SHALL keep their frozen skeleton snapshot within the existing target processing boundaries, regardless of later preset edits.

#### Scenario: Direct run
- **WHEN** an app with a chosen Hands reference starts from Apps
- **THEN** it uses that preset's skeleton provider and values rather than the idle editor's selection

#### Scenario: Package for a station platform
- **WHEN** an app with a chosen preset is packaged for a host platform plugin
- **THEN** the package freezes its skeleton provider and Transform and Display values for use without the panel

#### Scenario: Preset edited after packaging
- **WHEN** the preset changes or is deleted after packaging
- **THEN** that package retains its build-time snapshot

#### Scenario: Packaged app opened from a packaged Launcher
- **WHEN** a packaged app opens from a packaged Launcher
- **THEN** it uses its own package's embedded preset snapshot

#### Scenario: Publish
- **WHEN** an app with a chosen, applicable Hands preset is published
- **THEN** the published app carries that preset's Transform and Display values without enabling mesh processing in web builds

#### Scenario: Missing preset at start
- **WHEN** a new explicit Hands preset is absent at admission and applicable to the operation
- **THEN** the operation refuses with the chosen reference's unavailable reason, without substitution or settings rewrite

### Requirement: Live run settings are temporary for the run

A run SHALL start with the admitted Perspective, Render and cursor intent. Authorized live changes, including supported Hands and Debug changes, SHALL affect only that run and SHALL NOT be saved or used for delivery. Stop, failure and replacement SHALL discard overrides and restore saved controls. Reported mono or stereo state SHALL NOT change the camera choice.

#### Scenario: A 3D display that starts mono keeps Perspective on
- **WHEN** Perspective is on and the app starts on a 3D display that first reports mono
- **THEN** the switch stays on and the run keeps the Perspective camera

#### Scenario: Run starts with the switches as set
- **WHEN** Perspective and Dev server are on and the app starts on a 3D display using new saved intent
- **THEN** it starts with the Perspective camera and both switches retain their settings while it starts, runs and after Stop; Dev server is not stored in the preset

#### Scenario: A change during the run is gone when it ends
- **WHEN** the user turns Perspective off and changes Render scale and Anti-aliasing while the app runs, then the run ends
- **THEN** the running app applied the changes, nothing was saved, and the controls show the saved values again

#### Scenario: A change still on the way at Stop is never saved
- **WHEN** the user picks FXAA during a run and the run ends before that change reaches the panel
- **THEN** the change is refused for the ended run and the app's saved settings are unchanged

#### Scenario: A reload during the run keeps the run's choices
- **WHEN** the user picks FXAA during a run, reloads the panel and then changes Render scale
- **THEN** the controls show FXAA after reload and the run keeps FXAA with the new scale

#### Scenario: Live edits show the newest request
- **WHEN** the user picks Glass then Hardware for a live UI Kit setting and the run accepts Hardware while Glass is still pending
- **THEN** the setting stays on Hardware when Glass is answered
