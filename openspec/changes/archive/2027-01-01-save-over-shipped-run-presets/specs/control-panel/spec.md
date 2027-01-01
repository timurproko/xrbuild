## MODIFIED Requirements

### Requirement: Workspace Run presets

The lower Settings header SHALL have exactly one Run preset menu, using a sliders icon, on Run, Publish and Build. The menu SHALL show the named match or Custom and offer Save preset… and Reset to defaults. It SHALL list only the active Run platform's records. No lower Run tab, Run preset dropdown, Run adjustment modal or Run summary SHALL remain.

#### Scenario: Edit a preset value
- **WHEN** an idle edit changes a normalized portable value so that no preset matches
- **THEN** the menu shows Custom and the library is unchanged until an explicit Save preset
- **AND** if the values instead match a different preset, that preset is shown without a write to its record

#### Scenario: Delete the preset in use
- **WHEN** a selected preset, including the last record, is deleted through the library
- **THEN** its working values remain and the menu shows another matching record or Custom, without changing an admitted run

#### Scenario: Build from a preset
- **WHEN** the person builds from a named match or Custom
- **THEN** Build takes only target-supported Run values from the accepted saved snapshot for the current Run platform, without reading controls or live overrides or moving package-only fields into the preset
- **AND** if the current run temporarily displays FXAA over a different saved AA choice, the next package uses the saved choice

#### Scenario: Two matching records
- **WHEN** several records match the same saved portable values
- **THEN** a previously chosen matching record wins, otherwise the first match in stable menu order wins
- **AND** forced values, unavailable runtime values and session overrides do not affect the match

#### Scenario: Save to mirrors the preset menu
- **WHEN** the person opens Save to from the Run presets menu
- **THEN** the dialog lists New preset… and every named preset the menu shows, including shipped presets, in the same relative order
- **AND** Custom is not a named target

#### Scenario: Apply, save and reset
- **WHEN** a person chooses a preset, explicitly saves a new or existing preset, or resets to defaults
- **THEN** Apply copies the checked named record from the accepted library revision only into the accepted working-copy revision, Save updates only the explicitly chosen library record for that platform, and reset restores applicable portable defaults without changing the library
- **AND** a reset that matches a record shows that name; platform, Dev server, local device bindings, App values and delivery choices are not overwritten

#### Scenario: Preset changed or deleted before Apply
- **WHEN** a named record was changed or removed after the menu read, or the destination working revision changed
- **THEN** Apply is refused without changing the saved library, working copy or app-local Overlay document and revision, even if the requested replacement would empty the layout selection
- **AND** the person can reload and choose again, rather than copying stale values or switching records automatically

#### Scenario: Refresh finishes after a menu action
- **GIVEN** the menu or Save dialog still shows an older revision while a refresh is pending
- **WHEN** the person chooses a row or confirms Save and the refresh returns a newer revision
- **THEN** the action uses only the displayed revision or requires a fresh selection; it does not apply or overwrite the newer record from the old controls

#### Scenario: Saved contribution is unavailable
- **WHEN** a person applies a current, structurally checked record whose plugin contribution has no installed matching owner or schema version
- **THEN** its opaque contribution is copied to working intent without changing the library or authorizing runtime or delivery use
- **AND** ordinary Save still requires its own admission checks

#### Scenario: Platform switch during a write
- **WHEN** a mutation overlaps navigation or a stale revision is refused
- **THEN** it cannot apply to the newly selected app or platform, and the menu shows the accepted state and a recoverable error for a refused write

#### Scenario: Run session present
- **WHEN** the app is running and a supported lower control changes live
- **THEN** the control shows that authorized run's value, the match still uses saved portable intent, and Stop restores the saved value even if an old response arrives late
- **AND** actions changing or saving portable settings in the library are locked for the running app, without disabling Stop

#### Scenario: Identical presets
- **WHEN** more than one preset in the current platform list matches the working values
- **THEN** the previous choice wins only if it matches; otherwise stable list order decides, without writing any preset
