## RENAMED Requirements

- FROM: `### Requirement: Display names the last skeleton layer and offers Joint axes`
- TO: `### Requirement: Display lists each skeleton layer and Joint axes is in the Constraints card`

## MODIFIED Requirements

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. Each enabled skeleton layer SHALL add its own row; only the final skeleton's row SHALL affect app drawing.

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
- **THEN** Hands draws the same tracked frames smoothed with correction Off, sampled at the same display moment as the corrected skeleton, with the preset's full appearance and without its pinch/grab indicator, and the corrected skeleton with the same appearance in the last layer's colour, both with the same user transform and scene mapping
- **AND** the correction-Off comparison skeleton is filtered by a separate viewer-only SDK filter and never feeds interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

#### Scenario: Corrective colour
- **WHEN** the person picks a colour with a skeleton layer card's swatch
- **THEN** only that layer's skeleton joints and bones change colour in Hands, and the choice is remembered in this browser for that layer
- **AND** Smoothing defaults to orange and Constraints to violet, so no two layers share a colour
- **AND** presets and app drawing stay unchanged

### Requirement: Hands post-processing layers

The Layers tab SHALL follow Display and offer one Add layer picker with a Skeleton group (Smoothing, Constraints), a separator, then a Hand mesh group of installed post-processing plugins. A pick SHALL go to its own section and show as a card under a Skeleton or Hand mesh heading, named by the layer alone, with settings, a status badge before any Install, an on/off switch and a remove action. An added skeleton layer SHALL be greyed in the picker.

#### Scenario: Skeleton layers beside each other
- **WHEN** Smoothing is added and Constraints is picked
- **THEN** Constraints is added as a second card, at most one per place

#### Scenario: One hand mesh layer
- **WHEN** a hand mesh layer is chosen, whether or not any skeleton layer is selected
- **THEN** only one hand mesh layer runs at a time, and the picker and the card name plugins without repeating "hand mesh"

#### Scenario: Card status
- **WHEN** a layer's card is shown
- **THEN** it carries a live status badge, such as Prerequisite, Starting or Running, before any Install or Retry action, then its on/off switch and remove action

#### Scenario: Headings
- **WHEN** skeleton and hand mesh layers are added
- **THEN** their cards show under a Skeleton heading and then a Hand mesh heading, and a heading without a card is hidden

#### Scenario: Missing runtime
- **WHEN** a chosen layer has no installed runtime
- **THEN** it stays selectable and shows Install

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
- **THEN** the list shows Skeleton with Smoothing and Constraints, a separator, then Hand mesh with MANO and SOMA, and the button keeps reading Add layer

#### Scenario: Both skeleton layers
- **WHEN** the person adds Smoothing and then Constraints
- **THEN** both cards show in the order added, both entries are greyed in the picker, and removing one card keeps the other and makes its picker entry available again

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Smoothing card
- **WHEN** Smoothing or Constraints is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, its colour swatch in the header just before the switch with no Color title, and the remove action after the switch

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Layers tab in an app's Hands dialog
- **THEN** it offers the same picker, headings, cards, reordering, collapsing and removal for that app's preset

### Requirement: Display lists each skeleton layer and Joint axes is in the Constraints card

While a skeleton layer is enabled, Display SHALL list the provider's skeleton, then one row per enabled skeleton layer in run order, the last being the final skeleton; the first layer's row SHALL be off by default and preview-only. Joint axes SHALL be a Show checkbox in the Constraints card, not in Display, enabled while Constraints is the last enabled layer, drawing each joint's frame as short axes in the preview only, never reaching apps, recordings or presets.

#### Scenario: Both layers on
- **WHEN** Smoothing and then Constraints are both enabled
- **THEN** Display lists the provider's skeleton, Smoothing and Constraints, and the Constraints card's Joint axes is enabled

#### Scenario: First layer's own skeleton
- **WHEN** both layers are enabled and the person checks the first layer's row
- **THEN** the preview also draws that layer's own skeleton in its colour beside the final one, and apps keep receiving only the final skeleton

#### Scenario: Constraints first
- **WHEN** Constraints runs before Smoothing
- **THEN** Display lists Constraints, then Smoothing, and Joint axes is disabled in the Constraints card

#### Scenario: Constraints removed
- **WHEN** the Constraints card is removed
- **THEN** Display lists only the provider's skeleton and Smoothing

#### Scenario: Joint axes in the preview
- **WHEN** the person checks Joint axes in the Constraints card while a hand is tracked
- **THEN** each of the hand's joints shows three short coloured axes in the preview, and an app running at the same time receives the same joints without them

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Constraints card in an app's Hands dialog
- **THEN** it shows no Show row, because the dialog has no preview
