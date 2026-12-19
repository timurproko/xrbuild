## RENAMED Requirements

- FROM: `### Requirement: Corrective skeleton settings adjust live`
- TO: `### Requirement: Smoothing settings adjust live`

## REMOVED Requirements

### Requirement: Post-processing layers

**Reason**: The Corrective skeleton card scenario cannot be renamed by a modification; the requirement is added again as Hands post-processing layers, with the layer called Smoothing.

**Migration**: None. The new requirement keeps every scenario, with the card scenario named Smoothing card.

## MODIFIED Requirements

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. A corrective layer SHALL add a viewer-only Smoothing row beside the provider's skeleton row, never affecting app drawing, adjustments or layer execution.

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
- **THEN** Hands draws the same tracked frames smoothed with correction Off, sampled at the same display moment as the corrected skeleton, with the preset's full appearance and without its pinch/grab indicator, and the corrected skeleton with the same appearance in the corrective colour, both with the same user transform and scene mapping
- **AND** the correction-Off comparison skeleton is filtered by a separate viewer-only SDK filter and never feeds interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

#### Scenario: Corrective colour
- **WHEN** the person picks a colour in the Smoothing card
- **THEN** only the corrected skeleton's joints and bones change colour in Hands, the choice is remembered in this browser, and the default is yellow
- **AND** presets and app drawing stay unchanged

### Requirement: Smoothing settings adjust live

The Smoothing layer card SHALL show the engine's eight declared settings (palm steadiness, finger steadiness, responsiveness, prediction, bone length lock, palm rigidity, finger hinge and outlier rejection). A finished edit SHALL redraw the corrected skeleton within half a second without resetting tracked hands or learned lengths. Edits SHALL save to the current Hands preset when idle and stay run-only during a managed app run.

#### Scenario: Dragging a slider while hands are tracked
- **WHEN** the person drags a setting while a hand is tracked
- **THEN** the corrected skeleton changes within 0.5 s and the hand is not re-learned or briefly drawn raw

#### Scenario: Managed run
- **WHEN** a setting is edited while a managed app runs
- **THEN** the running app's correction changes and the saved preset stays unchanged

## ADDED Requirements

### Requirement: Hands post-processing layers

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
- **AND** progress follows one core contract for every plugin: the title counts the steps the plugin's plan declares, such as Install prerequisites (2/3), never backwards and never past the total, and names the current step below it; a plan without declared steps shows no counter, and no title shows a time or a percentage

#### Scenario: One picker for both layer kinds
- **WHEN** the person opens Add layer with correction modules and mesh plugins installed
- **THEN** the list shows Filters with Smoothing, a separator, then Hand mesh with MANO and SOMA, and the button keeps reading Add layer

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Smoothing card
- **WHEN** Smoothing is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, the remove action after the switch, and a Color swatch
