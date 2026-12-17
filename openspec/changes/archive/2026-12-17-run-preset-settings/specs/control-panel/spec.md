# Control panel delta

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

### Requirement: Collapsed Settings shows sections as tabs

Collapsed Settings SHALL show one section at a time. Default order SHALL be GENERAL, MOUSE, HANDS, DEBUG, RENDER, then APP after a divider. Only the first five are reorderable. Expanded Settings SHALL stack the same visible sections in the same order. Only the chevron SHALL toggle collapse.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible movable Settings tab and reloads
- **THEN** browser-local order is restored in both views, App stays after the divider and neither the divider nor App is a drag source or drop target
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Settings remains present and uses the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Settings and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the ends including App, the divider never receives focus, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal

### Requirement: Headset apps omit the Hands settings

The Hands group SHALL be shown only when the current Run platform uses an applicable Hands preset and hand input. It SHALL NOT appear for self-tracking Headset or a Browser unable to use the chosen tracker. Hiding the group SHALL NOT remove unavailable Hand intent from General.

#### Scenario: Headset selected
- **WHEN** a hand-input app's Run platform becomes Headset
- **THEN** Settings omits the Hands preset group and only applicable Headset input controls are offered

#### Scenario: Browser with native-only hands
- **WHEN** a Browser app retains Hand input with a native-only tracker
- **THEN** the Hands tab is absent, General retains the unavailable choice, and switching to a compatible Desktop platform shows its own applicable Hands group

### Requirement: Locked surfaces while components are pending

While components need a rebuild, Publish and Build SHALL show “Locked until rebuild.” and a Rebuild toast in place of their own content. Lower Settings SHALL continue to show sections for the current Run platform. The toast SHALL hide while rebuild or update is queued or running and return only if rebuild is still needed.

#### Scenario: Plugin changed
- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build shows “Locked until rebuild.” and a toast offers Rebuild

#### Scenario: Rebuild already running
- **WHEN** a rebuild starts while Build shows “Locked until rebuild.”
- **THEN** the toast closes and only returns if the rebuild ends with components still unready

#### Scenario: Locked Build on a Headset choice
- **WHEN** Build is locked with Headset as the Build target while Browser is the Run platform
- **THEN** Build keeps its choice and the lower Settings card continues to show applicable Browser settings

### Requirement: Controllers settings section for headset apps

When Headset Controllers apply, App SHALL contain their mappings and one controller schema selector. It SHALL preserve schema selection, Duplicate, Rename, Delete and reorder in the controller store, with the established run lock and deletion warning. Run presets SHALL NOT change a controller schema or app-owned binding.

#### Scenario: Headset app
- **WHEN** an app selects Headset and Controllers
- **THEN** App shows the controller subgroup, and it disappears when Controllers or the platform no longer applies

#### Scenario: Duplicate a built-in for this app
- **WHEN** the app uses Default and the person duplicates it through the schema control
- **THEN** the editable copy is selected for that app, without modifying a Run preset

#### Scenario: Delete a schema in use
- **WHEN** the person deletes a schema two apps use
- **THEN** the confirmation says two apps will use Default and those apps subsequently resolve Default

#### Scenario: Other preset menus unchanged
- **WHEN** Run presets or standalone Hands presets are opened
- **THEN** their Custom, Save preset and Reset to defaults behavior remains independent of controller schemas

### Requirement: Console Debug shows the running app

The console Debug tab SHALL show the running app's live widgets for the resolved layouts regardless of the app selected in Apps or the in-app overlay's visibility. It SHALL have no single-choice profile chips or other editor for the app's selected layouts; lower Settings owns that selection. The existing diagnostic timeline SHALL remain available where supported.

#### Scenario: Nothing running
- **WHEN** no app runs
- **THEN** the tab shows “No debug yet.” and no widgets

#### Scenario: Another app selected
- **WHEN** an app runs and the person selects a different app on Apps
- **THEN** the console keeps the running app's widgets, independent of the selected app's saved settings

#### Scenario: Choosing a profile
- **WHEN** the person wants to select layout IDs for an app
- **THEN** the app's lower Debug Settings provides a keyboard-accessible multi-select, and the console has no competing profile chips or picker
- **AND** the running widgets follow the admitted layout set and any authorized session-only change, not an unrelated settings edit

### Requirement: Debug overlay app setting

On supported platforms, Debug Settings SHALL show Overlay enablement from revisioned app-local state, outside Run presets and browser preferences. Authorized edits during a run SHALL affect only that session. An empty saved layout set SHALL disable Overlay and clear saved enablement so selecting a layout later does not turn it on. Console widgets SHALL remain independent of visibility.

#### Scenario: Overlay off
- **GIVEN** the accepted saved setting is On with a nonempty layout selection
- **WHEN** the person turns Overlay Off during an authorized active run
- **THEN** only that run's overlay turns Off, the console keeps its widgets, and the next launch uses the saved On value unless it was independently changed

#### Scenario: Where it shows
- **WHEN** Browser or Headset is the current Run platform, or Debug is unavailable
- **THEN** Settings shows no DEBUG section

#### Scenario: Empty to nonempty across reload
- **GIVEN** Overlay is saved On with one selected layout
- **WHEN** the last layout is removed from the working selection or deleted in standalone Debug, then the panel reloads and the person selects a new layout
- **THEN** the accepted app-local enablement is Off and the next admitted operation keeps it Off until an explicit toggle On
- **AND** there is no rewrite of a previously admitted run or delivery snapshot

#### Scenario: Overlay off while idle
- **WHEN** the person explicitly saves Off while the app is idle with a nonempty layout selection
- **THEN** another client and subsequent supported Run and Build use Off without erasing the selected layouts

### Requirement: The Perspective switch says what on means

Desktop and Browser General SHALL show a plain Perspective switch without side labels. On SHALL mean perspective camera projection; Off SHALL mean orthographic projection. Its accessible checked state and tooltip SHALL express the same meaning. The saved working setting SHALL be positive Perspective intent; authorized running edits SHALL be temporary. There SHALL be no 2D/3D Run summary chips.

#### Scenario: On is perspective
- **WHEN** General shows Perspective for an app using perspective projection
- **THEN** the switch is on, without position labels, and looks like Fullscreen turned on

#### Scenario: Camera projection help
- **WHEN** the person hovers over the Perspective label or switch before or during a run, including on a 3D display
- **THEN** the tooltip explains in one sentence that On uses perspective and Off uses orthographic (flat) projection

#### Scenario: Off stores the flat run
- **WHEN** the person turns Perspective Off at idle and reloads the panel
- **THEN** the switch stays Off and the saved portable value is `perspective: false`, not a saved `flat` field or a summary chip

#### Scenario: Temporary projection change
- **WHEN** the app supports an authorized Perspective edit during a run
- **THEN** it changes only that run and Stop restores the saved switch, with no change to saved intent, preset matching or the next package

## ADDED Requirements

### Requirement: Unavailable runtime choices stay selected

An applicable saved but unavailable display, monitor, tracker/input or other runtime option SHALL remain selected and read as its name followed by “(not available)”. After capability discovery, the panel SHALL explain why Run is blocked until an available choice is made. It SHALL NOT substitute, fall back or offer a bypass confirmation.

#### Scenario: Provider or monitor disappears
- **WHEN** a selected display provider or monitor disappears after capabilities have loaded
- **THEN** General still displays that choice, the disabled Start action explains the blocker and a new Run is not admitted from any workflow tab
- **AND** no working or library value is rewritten merely because availability changed

#### Scenario: Choose a newly enumerated monitor
- **WHEN** the person chooses a newly enumerated screen from General
- **THEN** the panel verifies the current choice before binding and saving it; a stale selection is refused with refresh guidance, without changing the saved choice or rebinding a preset

#### Scenario: Remove a missing choice
- **WHEN** Hand input becomes unavailable or the person replaces a selected unavailable value
- **THEN** an unavailable selected item can be removed or replaced but not newly chosen from available options
- **AND** fixing the working copy clears the blocker and leaves the saved preset unchanged; the menu shows Custom unless another preset matches
