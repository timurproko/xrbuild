# Spec Delta

## MODIFIED Requirements

### Requirement: Preset edits reach only runs started with that preset

While a managed app runs, Hands SHALL edit a volatile override initialized from that app's launch snapshot, independently of the idle editor's selected preset. Adjustment and mesh edits SHALL target that run without writing presets or app settings. Stop or replacement SHALL discard overrides and restore the idle editor. Acquisition SHALL retain its launch source; saved preset changes SHALL NOT retarget a running app.

#### Scenario: Editing the running app's preset
- **WHEN** an app runs with a preset and the person edits its displayed Hands controls
- **THEN** only that app's volatile override changes and delivery targets the owning run without saving the preset

#### Scenario: Editing another preset
- **WHEN** an app runs with one preset while a different idle preset was selected, or a separate editor saves another preset
- **THEN** Hands controls remain bound to the app's launch snapshot and the saved other-preset edit does not reach that app or claim live application

#### Scenario: Deleting the running app's preset
- **WHEN** the preset used at launch is deleted or renamed by another writer
- **THEN** the app retains its launch snapshot and current run-only overrides, without being redirected to another preset or receiving later saved-preset edits

#### Scenario: Editor preset differs from the app
- **WHEN** an app starts while another preset was selected in the idle editor
- **THEN** every Hands tab reflects the app's launch profile and current runtime overrides without changing either saved preset

#### Scenario: Run stops or changes
- **WHEN** the app stops or a later app starts
- **THEN** retired overrides, unfinished drafts and old callbacks cannot save into idle state or affect the later run
- **AND** the next launch resolves its saved preset again

#### Scenario: Idle editor
- **WHEN** no managed app runs
- **THEN** existing preset persistence, revision handling, preview and explicit-session behavior remain available

### Requirement: Grouped adjustment controls and explicit Apply

Hands SHALL keep Transform and Display tabs with a shared presets menu. Valid finished edits, slider drags and resets SHALL apply without an Apply button, persisting into the selected preset while idle and using volatile overrides while controlling an app. Validation, coalescing and exact untouched values SHALL remain intact.

#### Scenario: Reset one group
- **WHEN** Reset to defaults is chosen from the idle presets menu
- **THEN** geometry returns to offset zero and size one and saves immediately without changing the source or provider calibration

#### Scenario: Appearance reset
- **WHEN** Reset to defaults is chosen from the idle presets menu
- **THEN** standard drawing and geometry defaults save together while the source stays unchanged

#### Scenario: Drag without Apply
- **WHEN** a slider is dragged or a color preview changes
- **THEN** values apply during the drag, with at most one save in flight ending on the latest value and no Apply action
- **AND** a managed run writes only its override, not a saved preset

#### Scenario: Committed field and switch
- **WHEN** a valid number is committed or a switch toggled
- **THEN** the finished change saves to the active editor and delivers once, retaining validation and exact untouched linear colors

#### Scenario: Choosing a preset
- **WHEN** the person chooses a preset while idle and changes a value
- **THEN** only that selected preset changes and stays checked

#### Scenario: Selection changes during a save
- **WHEN** idle selection changes during a pending save
- **THEN** the save stays bound to its original preset and cannot be redirected into a later run

### Requirement: Honest Apply delivery status

Valid adjustments SHALL persist into the selected preset while idle, or update only the managed run's volatile override while driving an app. Both modes SHALL retain validation, revision discipline, ordered run-bound acknowledgement, geometry cleanup and retry safety. Disk writes and HTTP responses alone SHALL NOT imply application. Success SHALL remain quiet, failures recoverable through existing feedback, and navigation passive.

#### Scenario: No running app
- **WHEN** adjustments are committed without a managed run
- **THEN** they save silently for future launches without starting capture or showing a saved-for-next-launch line

#### Scenario: Running app disconnected
- **WHEN** the owning app cannot acknowledge a runtime adjustment
- **THEN** Hands reports a delivery failure and offers retry without requiring another edit, modifying saved presets or claiming successful application

#### Scenario: Unsaved source draft
- **WHEN** a provider save is pending or failed and an adjustment is committed
- **THEN** neither saved nor running acquisition source changes and the failed source intention remains recoverable

#### Scenario: Geometry is delivered
- **WHEN** committed changed geometry reaches the owning app
- **THEN** held interactions release without click and filters reset before the next adjusted frame
- **AND** appearance-only, drawing-only or equivalent geometry changes retain non-reset behavior

#### Scenario: Active live view
- **WHEN** an explicit standalone Hands session owns the view and an idle-editor adjustment saves
- **THEN** only that session applies and acknowledges its profile at a frame boundary, without idle preview polling taking ownership

#### Scenario: Notifications or responses arrive out of order
- **WHEN** own notifications race responses, revisions return to an old hash or an old poll completes after another save or retry
- **THEN** stale results cannot erase conflicts, revert the profile or report success for the wrong delivery

#### Scenario: Idle adjustment
- **WHEN** a valid adjustment is committed without a managed app
- **THEN** preset persistence and explicit-session delivery remain unchanged without starting capture

#### Scenario: Runtime adjustment
- **WHEN** a valid adjustment is committed while controlling the current app
- **THEN** only that run receives the change and failed delivery leaves saved presets unchanged

#### Scenario: Geometry and appearance
- **WHEN** geometry, appearance or drawing changes are delivered to a managed run
- **THEN** only changed geometry releases held interactions and resets filters, while appearance/drawing changes preserve acquisition and processing configuration generation

#### Scenario: Retired delivery response
- **WHEN** a delayed acknowledgement or failure belongs to an older envelope or retired run
- **THEN** it cannot replace newer feedback or affect a later run

### Requirement: Next-run selection and context notice

Mesh changes SHALL use the active editor's revision discipline independently of source and adjustment drafts: idle edits persist, app-run edits remain volatile. Supported processing contexts SHALL remain unchanged. Mesh SHALL omit its static supported-context footer and any reserved gap. Opening the tab SHALL start no capture, processing or installation; stage-order and bypass controls SHALL remain absent.

#### Scenario: Save independently
- **WHEN** mesh selection or settings change while source or adjustment drafts are unfinished
- **THEN** those drafts and running acquisition remain unchanged and only the active editor's mesh change and supported delivery are attempted

#### Scenario: Context limitation
- **WHEN** Mesh is displayed
- **THEN** Hands sessions, managed desktop runs and existing offline package targets retain their supported processing behavior while browser previews and published web builds remain excluded
- **AND** the page does not add a static context paragraph or placeholder to explain those unchanged limits

#### Scenario: Footer omitted
- **WHEN** Mesh is opened with an installed layer
- **THEN** only layer controls and actual status/recovery UI occupy layout space, without a supported-context footer or empty gap

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton and active mesh visibility, plus view-only opaque mesh color and brightness. During managed runs these controls SHALL also reach the app's standard drawing through acknowledged run-bound overrides without changing saved profiles, browser preferences, acquisition, gestures or mesh-layer settings. Outside managed runs existing browser-local view preferences SHALL remain available; reference-scene controls SHALL remain local.

#### Scenario: Hiding the skeleton
- **WHEN** Skeleton is unchecked while a mesh runs
- **THEN** only mesh drawing remains in the viewer, saved joint/bone settings stay unchanged, and an owning managed app receives the same independent runtime visibility override

#### Scenario: Mesh hidden with skeleton visible
- **WHEN** the active mesh is unchecked while skeleton stays checked during a desktop run
- **THEN** the app hides mesh drawing while preserving skeleton drawing and input
- **AND** rechecking restores valid mesh drawing independently of skeleton visibility

#### Scenario: Fresh mesh after hiding
- **WHEN** new valid geometry arrives while runtime mesh visibility is off
- **THEN** it stays hidden and retired messages cannot undo current visibility

#### Scenario: Drawing and saved profile independence
- **WHEN** visibility, mesh color or brightness change while an app runs
- **THEN** saved portable profiles and browser drawing preferences stay unchanged and the override disappears when that app stops

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from an outlined-sliders icon at the end of the side-panel tab bar on Setup, Transform, Display and Mesh only. Idle presets SHALL persist the skeleton provider and all Transform, Display and Mesh values in the selected workspace. Browser legacy presets SHALL import once while idle, never while an app owns the editor. During managed runs the control SHALL follow the run-bound preset contract.

#### Scenario: Where the presets menu shows
- **WHEN** side-panel tabs change while idle
- **THEN** the shared icon shows on Setup, Transform, Display and Mesh, stays hidden on Log and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the idle page has legacy browser presets, including per-tab presets
- **THEN** they import once into workspace storage, use numbered suffixes for existing names and leave browser storage only after import

#### Scenario: Another browser
- **WHEN** idle Hands opens for the same workspace in another browser
- **THEN** the same stored presets and idle selected preset are available

#### Scenario: Browser import during a run
- **WHEN** legacy browser presets exist while a managed app owns Hands
- **THEN** import is deferred and no preset file is created or rewritten by opening the page

### Requirement: Viewer reference scene

View SHALL offer only Grid, Axes and Object, with no monitor overlay or resolution controls. Hands SHALL appear in physical screen-relative coordinates, independently of app Transform offsets. Orbit, pan and zoom SHALL remain unsmoothed; Reset SHALL restore the default workspace. Legacy monitor preferences SHALL be ignored without migrating or rewriting saved hand settings.

#### Scenario: Hands relative to the screen
- **WHEN** a Transform offset is set and a tracked hand is in front of the screen plane
- **THEN** the viewer draws its physical screen-relative position without applying the app Transform offset to that drawing

#### Scenario: Existing monitor preferences
- **WHEN** old resolution preferences or extra saved legacy metadata exist
- **THEN** the page and remaining viewer controls work without a monitor overlay or rewriting saved settings

#### Scenario: Reference controls
- **WHEN** View controls or camera gestures are used
- **THEN** Grid is the endless z-zero plane, Axes the bottom-left orientation widget and Object the central test object, with left-drag orbit, middle-drag pan and right-drag zoom

### Requirement: Viewport starts uncluttered

Hands SHALL initially show Grid and Axes, with Object hidden until selected from View. There SHALL be no Monitor option.

#### Scenario: Opening Hands
- **WHEN** Hands opens
- **THEN** the viewport shows Grid and Axes only

## ADDED Requirements

### Requirement: Run-bound preset control

While a managed app owns Hands, its preset control SHALL remain disabled and icon-only, with the exact idle icon markup and dimensions, no visible preset-name text and tooltip Locked while app runs. Its accessible name SHALL identify the launch preset and app. Tab positions SHALL remain stable across run boundaries, and no extra running-app header indicator SHALL appear.

#### Scenario: Preset control across run boundaries
- **WHEN** an app starts or stops while Hands stays open
- **THEN** icon markup, 28px control width and tab positions remain unchanged while disabled state, tooltip and accessible metadata follow the active run

#### Scenario: Default and named launch profiles
- **WHEN** a run uses either the base profile or a named preset
- **THEN** its selected identity remains available to assistive technology and the checked menu state without adding visible preset-name text

#### Scenario: Return to idle
- **WHEN** the owning app stops
- **THEN** the ordinary enabled icon control and Presets tooltip return without saving runtime overrides or unfinished drafts
