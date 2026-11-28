## ADDED Requirements

### Requirement: Per-app hand preset choice

Every app SHALL show a Settings tab with a Hands group holding a Hand preset choice, offering Default and every saved preset by name, above any component settings. The choice SHALL be stored with the app's settings by preset identifier: in the project manifest for workspace apps and in personal run settings for embedded apps. It SHALL be unavailable while the app runs.

#### Scenario: App without a choice
- **WHEN** an app has never had a Hand preset chosen
- **THEN** the control shows Default and the app uses Default

#### Scenario: Choosing a preset
- **WHEN** the person chooses a saved preset for an app
- **THEN** the choice is saved with the app's settings and is shown again after reload

#### Scenario: App without component settings
- **WHEN** an app exposes no component settings
- **THEN** its Settings tab is still present and shows the Hand preset choice

#### Scenario: Chosen preset no longer exists
- **WHEN** an app refers to a preset that was deleted
- **THEN** the control shows Default, the app's settings stay valid, and the app uses Default

#### Scenario: Embedded app
- **WHEN** the person chooses a preset for a read-only embedded app
- **THEN** the choice is saved in that app's personal run settings without changing product sources

### Requirement: App preset applies at start to run, publish and package

Starting, publishing or packaging an app SHALL resolve its Hand preset once to a concrete skeleton provider and Transform and Display values and use them for that operation. A managed desktop run SHALL also use that preset's Mesh layer and settings. A missing preset SHALL resolve to Default without a message. Published and packaged output SHALL embed the resolved values at build time, SHALL keep using them whatever happens to the preset afterwards, and SHALL remain without mesh processing.

#### Scenario: Direct run
- **WHEN** an app with a chosen preset is started from the Apps page
- **THEN** it runs with that preset's skeleton provider and values, not with Default's

#### Scenario: Package for a station platform
- **WHEN** an app with a chosen preset is packaged for a platform plugin
- **THEN** the package freezes that preset's skeleton provider and carries its Transform and Display values, and runs with them without the panel

#### Scenario: Preset edited after packaging
- **WHEN** the preset is edited or deleted after a package was built
- **THEN** that package keeps the values embedded at build time

#### Scenario: Packaged app opened from a packaged Launcher
- **WHEN** a packaged app is opened from a packaged Launcher
- **THEN** it uses the preset embedded in its own package

#### Scenario: Publish
- **WHEN** an app with a chosen preset is published
- **THEN** the published app carries that preset's Transform and Display values

#### Scenario: Missing preset at start
- **WHEN** the chosen preset does not exist when the operation starts
- **THEN** Default's values are used and no message, toast or log line is shown

### Requirement: Apps opened from Launcher follow Launcher's preset

An app opened from a Launcher run started by the panel SHALL use the hand source and values of that Launcher run, regardless of the app's own Hand preset choice. The same app started directly SHALL use its own choice.

#### Scenario: Child with a different preset
- **WHEN** Launcher runs with one preset and opens an app whose own choice is another preset
- **THEN** the app shows hands with the Launcher run's values

#### Scenario: Same app started directly
- **WHEN** that app is started from the Apps page
- **THEN** it uses its own Hand preset
