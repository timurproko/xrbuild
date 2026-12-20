## MODIFIED Requirements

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
- **WHEN** Smoothing is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, the remove action after the switch, and a Color swatch

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Layers tab in an app's Hands dialog
- **THEN** it offers the same picker, headings, cards, reordering, collapsing and removal for that app's preset

### Requirement: Display names the last skeleton layer and offers Joint axes

While a skeleton layer is enabled, Display SHALL keep the provider's skeleton as the uncorrected row and show one corrected-skeleton row named after the last enabled skeleton layer in run order. While Constraints is the last enabled skeleton layer, Display SHALL also offer a Joint axes checkbox that draws each joint's frame as short x, y and z axes in the Hands preview. Joint axes SHALL be drawn in the preview only and SHALL NOT reach apps, recordings or presets.

#### Scenario: Both layers on
- **WHEN** Smoothing and then Constraints are both enabled
- **THEN** the corrected row reads Constraints and Joint axes is offered

#### Scenario: Constraints first
- **WHEN** Constraints runs before Smoothing
- **THEN** the corrected row reads Smoothing and Joint axes is not offered

#### Scenario: Constraints removed
- **WHEN** the Constraints card is removed
- **THEN** the corrected row reads Smoothing and Joint axes is no longer offered

#### Scenario: Joint axes in the preview
- **WHEN** the person checks Joint axes while a hand is tracked
- **THEN** each of the hand's joints shows three short coloured axes in the preview, and an app running at the same time receives the same joints without them

## ADDED Requirements

### Requirement: Skeleton card order and collapsing cards

Skeleton cards SHALL stand in run order, and dragging one by its grip, or moving it with the grip's Up and Down keys, SHALL save the new run order in the preset. Every layer card SHALL collapse to its header, which keeps its status, switch and remove action, and SHALL stay collapsed for that layer across reloads and in every app's Hands dialog.

#### Scenario: Drag to reorder
- **WHEN** both skeleton cards show and the person drags Constraints by its grip above Smoothing
- **THEN** Constraints' card comes first, the preset saves Constraints then Smoothing, and the run applies Constraints first

#### Scenario: Grip keys
- **WHEN** the person focuses a skeleton card's grip and presses Up or Down
- **THEN** the card moves one place, the new order is saved and the grip keeps the focus

#### Scenario: One skeleton card
- **WHEN** only one skeleton card shows
- **THEN** it has no grip

#### Scenario: Refused reorder
- **WHEN** saving a new order is refused
- **THEN** the cards go back to the saved order and the reason is shown

#### Scenario: Collapse a card
- **WHEN** the person presses a card's chevron
- **THEN** its settings hide, its header stays with the status, switch and remove action, and the other cards stay as they were

#### Scenario: Collapsed card remembered
- **WHEN** the page reloads or an app's Hands dialog shows the same layer
- **THEN** that layer's card is collapsed or expanded as it was left
