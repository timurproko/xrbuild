## MODIFIED Requirements

### Requirement: Paired numeric adjustment rows

Each numeric adjustment SHALL have its label above one row with a number input on the left and synchronized slider on the right, all sliders in a tab sharing one width. Both controls SHALL retain existing bounds, steps and validation. Color swatches SHALL sit at the row end, aligned with the panel's content edge. The panel SHALL fit narrow widths without horizontal scrolling in light and dark themes.

#### Scenario: Display checkboxes
- **WHEN** the person opens the Display tab
- **THEN** joints, bones and the pinch/grab indicator are checkboxes shown directly, each saved on change

#### Scenario: Every numeric setting has paired controls
- **WHEN** the person opens Transform or Display
- **THEN** X (mm), Y (mm), Z (mm), Size, Joint diameter (mm), Bone diameter (mm), Skeleton opacity, Skeleton shininess, Indicator diameter (mm) and Indicator opacity each show one labelled number-and-slider row

#### Scenario: Number and slider stay synchronized
- **WHEN** the person edits either control of a numeric setting
- **THEN** its paired control reflects that setting's finite valid value without changing other settings
- **AND** the number input still accepts every value valid under the existing bounds and steps

#### Scenario: Existing commit timing and validation remain
- **WHEN** the person types a number or drags a slider
- **THEN** typing does not save until committed by change or Enter, while slider drags apply live without duplicate saves
- **AND** invalid number values retain field errors without changing saved or running state

#### Scenario: Compact sidebar in both themes
- **WHEN** adjustments are displayed in light or dark at the normal panel width or in a 320-pixel-wide panel
- **THEN** each number and slider remain beside one another, color swatches stay at their row end, and the content requires no horizontal scrolling

### Requirement: Permanent Default preset

Hands SHALL always keep its base settings: the workspace's existing global skeleton provider, Transform, Display and Mesh values, which apply whenever no added preset is selected. Like Debug, the preset menu SHALL list only presets the person added; the base settings SHALL NOT be renamed, deleted or listed. Introducing presets SHALL NOT rewrite or move those existing values.

#### Scenario: Managing added presets
- **WHEN** the person renames, reorders or deletes an added preset
- **THEN** the change applies, a delete asks for confirmation, and deleting the selected preset returns to the base settings

#### Scenario: Existing workspace
- **WHEN** a workspace with saved Hands values is opened after this change
- **THEN** the base settings apply with nothing checked in the preset menu, showing exactly those values, and no file is rewritten by opening the page

#### Scenario: Default cannot be removed
- **WHEN** a rename or delete is requested for the base settings
- **THEN** it is refused and the base settings are unchanged

#### Scenario: No presets yet
- **WHEN** the person opens the preset menu before adding any preset
- **THEN** it offers only Add preset and Reset to defaults

## ADDED Requirements

### Requirement: Skeleton shininess

The hand appearance SHALL include a portable Skeleton shininess from 0 (matte) to 1 (glossy), default 0.9, saved with the other Display adjustments and applied live to running apps. It SHALL change only the skeleton material, scaling a built-in studio reflection owned by the hand material, and the native host SHALL accept it within the same 0..1 bounds.

#### Scenario: Matte and glossy
- **WHEN** shininess is 0 or 1
- **THEN** bones use roughness 1 minus shininess with joints softer than bones, so a matte skeleton reflects nothing and a glossy one shows a clear reflection in any app scene

#### Scenario: Adjusting shininess
- **WHEN** the person moves Skeleton shininess on the Display tab
- **THEN** the skeleton in the preview and in running apps becomes glossier or more matte while its colours, opacity and sizes stay unchanged

#### Scenario: Default look
- **WHEN** a profile has no shininess override
- **THEN** joints keep roughness 0.5 and bones 0.1 as before, with the studio reflection at 0.9

### Requirement: Synthetic hands

The Hands provider list SHALL offer the built-in Synthetic hands beside installed trackers. Started from the Hands page, it SHALL show two hands held still in an open pose without opening any device, so the person can adjust Display settings against them. The built-in simulated input SHALL keep its scripted motion by default and hold still only when asked.

#### Scenario: Adjusting the look with synthetic hands
- **WHEN** the person chooses Synthetic hands and presses Start on the Hands page
- **THEN** two still hands appear in the viewport and Display changes apply to them immediately

### Requirement: Viewport starts uncluttered

The Hands viewport SHALL show the grid and axes by default; the monitor frame and the test object SHALL start hidden until turned on from View.

#### Scenario: Opening Hands
- **WHEN** the person opens the Hands page
- **THEN** the viewport shows the grid and axes only

### Requirement: Synthetic hand animations

Synthetic hands SHALL offer built-in looping clips authored in the core, with no external motion data: Still, Wave, Pinch, Grab, Point and tap, Count and the original Circle. The Hands page SHALL show an Animation choice only while Synthetic hands is the provider, remember it per browser, send it with Start, and restart a running synthetic session when it changes. The server SHALL refuse an unknown clip.

#### Scenario: Choosing a clip
- **WHEN** the person selects Wave with Synthetic hands running
- **THEN** the session restarts and both hands wave in front of the panel

### Requirement: Mesh prerequisite package progress

While a post-processing plugin's Python packages install from their index, the install dialog SHALL show progress in bytes against the declared size of the package set, never reaching 100% before the install finishes, so a large single package does not appear stuck.

#### Scenario: GPU runtime install
- **WHEN** the GPU runtime's multi-gigabyte package downloads
- **THEN** the packages line shows growing megabytes of the total instead of 0 of 1

### Requirement: Post-processing activity in the viewport

While the selected post-processing layer is preparing, starting or has failed, the Hands viewport's Display box SHALL show its state (such as Preparing and its percentage) as a small badge after the layer's name, visible on every tab, and hide it once the layer runs, is off or only needs Install. The viewport's Display choice SHALL hide a running mesh layer even while it keeps producing surfaces.

#### Scenario: Preparing while on another tab
- **WHEN** SOMA hand mesh is preparing and the person switches to the Display tab
- **THEN** the Display box shows Preparing with its percentage after SOMA hand mesh

#### Scenario: Mesh unchecked in Display
- **WHEN** a mesh layer is running and its Display checkbox is cleared
- **THEN** the mesh disappears from the viewport and stays hidden while frames arrive

### Requirement: Grouped Display box

The viewport's Display box SHALL group its choices under Skeleton, showing the selected skeleton provider's name, and Hand mesh, showing the active mesh layer by its short name (its label without a trailing Hand mesh, such as SOMA or MANO) followed by the layer's state badge, whose space is always reserved so the box keeps one width as states come and go; the full layer name SHALL remain in the hover text.

#### Scenario: A tracker with SOMA
- **WHEN** a tracker is the provider and SOMA hand mesh is the active layer
- **THEN** Display shows SKELETON with the tracker's name and HAND MESH with SOMA

### Requirement: Display rows carry their states

Each Display row SHALL be a shaded band across the card with its state badge at the right edge: the skeleton row shows tracking (Running in green while hands are tracked, No hands in grey, Waiting, Stalled or Dropped in yellow) while a session runs, and the mesh row always shows its layer state (Running in green, Ready in grey, Preparing or Starting in yellow, Failed in red). The layer card SHALL show Ready in grey as well.

#### Scenario: Session running without hands in view
- **WHEN** a Hands session runs and no hands are seen while SOMA is ready
- **THEN** the run control reads Running, the skeleton row shows No hands and the mesh row shows Ready in grey

### Requirement: Compact collapsed Display box

Collapsing the Display box SHALL keep its title row and its checkboxes with their names, without group headings, state badges, row bands or a count, so the person can still toggle what is drawn.

#### Scenario: Collapsed Display
- **WHEN** the person collapses Display
- **THEN** it shows the skeleton and mesh checkboxes with their names only, and expanding restores the headings and badges
