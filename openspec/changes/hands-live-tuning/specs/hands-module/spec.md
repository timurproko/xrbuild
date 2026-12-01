## MODIFIED Requirements

### Requirement: Preset edits reach only runs started with that preset

While a managed app runs, Hands SHALL edit a volatile override initialized from that app's launch snapshot, independently of the workspace editor's selected preset. Adjustment and mesh-layer edits SHALL target that run without writing its preset, the selected editor preset or project settings. Stopping or replacing the run SHALL discard its overrides and restore the ordinary idle preset editor. Acquisition SHALL retain its launch source.

#### Scenario: Editor preset differs from the app
- **WHEN** an app runs with one preset while another preset was selected in Hands
- **THEN** Hands shows and controls the running app's hands without changing either preset
- **AND** all tabs reflect the launch profile and its runtime edits, the disabled preset control remains icon-only with tooltip "Locked while app runs" and an accessible name identifying the active launch preset and app, without an extra header indicator

#### Scenario: Run stops or changes
- **WHEN** the current app stops or a later app starts
- **THEN** runtime overrides and unfinished run-bound edits cannot become saved preset values or affect the later run
- **AND** the next launch resolves its original saved preset again

#### Scenario: Idle editor
- **WHEN** no managed app runs
- **THEN** Hands retains its existing preset persistence, revision handling, preview and explicit-session behavior

### Requirement: Honest Apply delivery status

Committed valid adjustments SHALL persist into the selected preset when idle, or update only the current run's volatile override when controlling an app. Both modes SHALL retain validation, revision discipline, ordered run-bound acknowledgement, geometry release/filter reset and retry safety. Neither a disk write nor an HTTP response alone SHALL imply application. Navigation SHALL remain passive.

#### Scenario: Idle adjustment
- **WHEN** a valid adjustment is committed without a managed app
- **THEN** the existing preset save and explicit-session delivery behavior remains unchanged without starting capture

#### Scenario: Runtime adjustment
- **WHEN** a valid adjustment is committed while controlling the current app
- **THEN** only that run receives the change and failed delivery is reported without changing saved presets

#### Scenario: Geometry and appearance
- **WHEN** a runtime geometry change is applied
- **THEN** held interactions release without click and filters reset before the next adjusted frame
- **AND** appearance-only and drawing-only edits do not release held interactions or switch acquisition

#### Scenario: Retired delivery response
- **WHEN** a delayed acknowledgement or transport failure belongs to an older envelope or retired run
- **THEN** it cannot replace newer delivery feedback or affect a subsequent run

### Requirement: Next-run selection and context notice

The mesh selector SHALL change only mesh selection/settings under the active editor's revision discipline, independently of source and adjustment drafts. Idle edits SHALL retain preset persistence; edits while driving an app SHALL remain runtime-only. Supported processing contexts SHALL remain unchanged, but the Mesh tab SHALL NOT render a static supported-context description, empty paragraph or reserved footer gap. Opening the tab SHALL start no capture, processing or installation.

#### Scenario: Footer omitted
- **WHEN** the person opens Mesh with an installed layer
- **THEN** only the layer controls and any actual status/recovery UI occupy layout space, without the static supported-context footer or a placeholder for it

#### Scenario: Save independently
- **WHEN** the person changes mesh selection/settings while source or adjustment drafts are unfinished
- **THEN** those drafts remain unchanged and only the active editor's mesh change and supported delivery are attempted

### Requirement: Viewer display menu

The viewer DISPLAY menu SHALL retain independent skeleton and active mesh visibility controls. During a managed run those controls SHALL also reach the app's standard drawing immediately through run-bound runtime control, without altering saved appearance, acquisition, gestures or mesh-layer settings. Mesh color and brightness SHALL likewise be runtime drawing overrides while driving the app. The locked preset control SHALL keep the identical icon-only content and dimensions used while idle, without added preset-name text or shifting the tab row across run boundaries; its accessible name SHALL identify the active launch preset and app. No additional running-app indicator SHALL appear in the header. Viewport reference-scene controls SHALL remain local.

#### Scenario: Preset control across run boundaries
- **WHEN** an app starts or stops while Hands remains open
- **THEN** the preset control's icon markup, dimensions and tab positions remain unchanged while its disabled state, tooltip and accessible name follow the active run

#### Scenario: Mesh hidden with skeleton visible
- **WHEN** the person unchecks the active hand mesh while the skeleton remains checked during a desktop run
- **THEN** the app hides mesh drawing while preserving skeleton drawing and input
- **AND** rechecking the mesh restores valid mesh drawing independently of the skeleton

#### Scenario: Fresh mesh after hiding
- **WHEN** new valid mesh geometry arrives after the mesh visibility override is off
- **THEN** the geometry stays hidden and late retired control messages cannot undo the current run's visibility

#### Scenario: Drawing and saved profile independence
- **WHEN** visibility, mesh color or brightness change while an app runs
- **THEN** neither the saved portable profile nor browser drawing preferences change and the override disappears when that app stops
