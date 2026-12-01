## MODIFIED Requirements

### Requirement: Per-app hand preset choice

Every app SHALL show Settings with a Hands group and Preset choice above component settings. Its entries SHALL exactly match the named presets visible in the Hands menu, preserving their names and persisted order and omitting the separate base Default entry. An absent, deleted or legacy `default` reference SHALL display and resolve to the first visible preset for launch, publication and packaging without rewriting saved app settings. An actual selection SHALL save its stable id in the workspace app manifest or the embedded app's personal run settings. The choice SHALL remain locked while the app runs.

#### Scenario: Matching Hands order
- **WHEN** Hands has named presets in a persisted order, regardless of the hidden base entry's position
- **THEN** the app's Preset dropdown lists exactly those named presets in that order with no separate Default entry

#### Scenario: Legacy or missing reference
- **WHEN** an app has no saved choice, has the legacy `default` id, or refers to a deleted preset
- **THEN** its dropdown shows and its next operation uses the first named preset visible in Hands
- **AND** opening settings or resolving the profile does not create, migrate or rewrite project manifests or personal run settings

#### Scenario: Choosing a preset
- **WHEN** the person actually chooses a different listed preset
- **THEN** that id is saved with the app's settings and displayed after reload

#### Scenario: Embedded app
- **WHEN** a listed preset is chosen for a read-only embedded app
- **THEN** only personal run settings change and product source stays untouched

#### Scenario: No named presets
- **WHEN** the Hands menu has no added presets
- **THEN** the app's dropdown has no selectable entries and shows a disabled No presets placeholder
- **AND** the existing editable base profile remains the operation fallback without an automatic settings write

#### Scenario: Live tuning after legacy resolution
- **WHEN** an app with a legacy or unset reference starts using its resolved named preset
- **THEN** Hands reflects that actual launch profile and identifies the concrete preset in the accessible name of its disabled icon-only control, not the legacy Default alias
