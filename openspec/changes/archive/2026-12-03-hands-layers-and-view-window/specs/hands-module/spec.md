## MODIFIED Requirements

### Requirement: Post-processing layers

The Layers tab SHALL follow Display and offer one Add layer picker with a Filters group of installed correction modules, a separator, then a Hand mesh group of installed post-processing plugins named without repeating "hand mesh". A pick SHALL go to its own section; one hand-mesh layer runs at a time. Each chosen layer SHALL show as a card with its settings, a live status badge, an on/off switch and a remove action, and a missing runtime SHALL stay selectable with Install.

#### Scenario: Adding a layer that needs prerequisites
- **WHEN** the person adds a post-processing plugin whose runtime is not installed
- **THEN** it becomes the saved layer with an Install action instead of an unavailable label

#### Scenario: Switching a layer off
- **WHEN** the person turns off a layer's switch in its card corner
- **THEN** the layer and its settings stay saved, no mesh runs, and turning it on again resumes it

#### Scenario: Cancelling an install
- **WHEN** the person presses Cancel while an install runs
- **THEN** the install stops, its downloads are kept, and the next Install continues where it stopped

#### Scenario: Installing prerequisites
- **WHEN** the person presses Install and accepts the shown downloads, sizes and licences
- **THEN** the plugin's setup runs as a panel job with live output, Restart waits for it, and the layer becomes ready when it finishes
- **AND** progress follows one core contract for every plugin, showing each step's percent or running time

#### Scenario: One picker for both layer kinds
- **WHEN** the person opens Add layer with correction modules and mesh plugins installed
- **THEN** the list shows Filters with Corrective skeleton, a separator, then Hand mesh with MANO and SOMA, and the button keeps reading Add layer

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Corrective skeleton card
- **WHEN** Corrective skeleton is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, the remove action after the switch, and a Color swatch

### Requirement: Resizable side panel

Hands and Debug SHALL share a 340-pixel default sidebar width independent of initial stacked layout measurements and retain independent saved widths, with the shared 270-pixel compact minimum. Hands tabs SHALL use labels when they fit, then gear, 3D-axes, eye and layers icons for Setup, Transform, Display and Layers. Only when icons cannot fit SHALL tabs overflow into the more menu, retaining the selected tab and accessible names.

#### Scenario: Narrow side panel
- **WHEN** the person drags the splitter until not every tab fits
- **THEN** labels first become icons, and only further narrowing moves tabs into the more menu; choosing one there selects it while preserving accessible names

#### Scenario: Icon identities
- **WHEN** Hands tabs switch from labels to icons
- **THEN** Setup uses a gear, Transform uses 3D axes, Display uses an eye and Layers uses stacked layers

#### Scenario: Compact tabs
- **WHEN** the sidebar narrows past the space needed by text labels
- **THEN** all four icons remain available without a more button until even the icons cannot fit

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. A corrective layer SHALL add a viewer-only Corrective skeleton row beside the provider's skeleton row, never affecting app drawing, adjustments or layer execution.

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

#### Scenario: Raw comparison
- **WHEN** correction is enabled and both skeleton rows are checked
- **THEN** Hands draws the matched provider capture with the preset's full appearance, without its pinch/grab indicator, and the corrected skeleton with the same appearance in the corrective colour, both with the same user transform and scene mapping
- **AND** provider overlay joints never feed interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

#### Scenario: Corrective colour
- **WHEN** the person picks a colour in the Corrective skeleton card
- **THEN** only the corrected skeleton's joints and bones change colour in Hands, the choice is remembered in this browser, and the default is yellow
- **AND** presets and app drawing stay unchanged

### Requirement: Concise empty Mesh state

The Hands Layers tab SHALL say exactly "No plugins installed." when no correction modules or post-processing plugins are installed, without changing saved settings or provider selection.

#### Scenario: No installed mesh plugins
- **WHEN** the Layers tab opens without installed correction modules or post-processing plugins
- **THEN** its empty note reads "No plugins installed." and no installation or settings write is implied

### Requirement: Viewport starts uncluttered

Hands SHALL initially hide Grid, Axes and Object until selected from View, and SHALL say "View disabled." while nothing is drawn. There SHALL be no Monitor option. The viewport SHALL fit the window as the browser resizes.

#### Scenario: Opening Hands
- **WHEN** Hands opens
- **THEN** the viewport shows no Grid, Axes or Object until chosen from View

#### Scenario: Resizing the browser
- **WHEN** the browser window shrinks
- **THEN** the viewport shrinks with it and the Display widget at its bottom stays fully visible

## ADDED Requirements

### Requirement: View on another display

The fullscreen button SHALL open the 3D view fullscreen on the chosen display, by default the primary one. Its right-click menu SHALL list connected displays and an option to show only the 3D view in its own window there, leaving the panel in place. A menu item SHALL add or remove this site in Chrome's automatic-fullscreen policy, refreshing policy at once and confirming with a toast that can open Chrome's policy page.

#### Scenario: Only the 3D view on a second display
- **WHEN** the person chooses another display with only the 3D view
- **THEN** the view moves into a window covering that display without restarting, fills it on the first click or at once when the policy allows, and pressing the button again brings it back

#### Scenario: Allowing automatic fullscreen
- **WHEN** the person turns on the automatic-fullscreen item and accepts the elevation prompt
- **THEN** the site is added to the policy, Chrome reloads policy without a restart, and a toast says so with an Open Chrome policies action that opens the policy page in a new tab

#### Scenario: Policy change refused
- **WHEN** elevation is refused or the policy write fails
- **THEN** the policy stays as it was and an error toast explains the failure
