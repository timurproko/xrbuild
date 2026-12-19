## MODIFIED Requirements

### Requirement: Hands post-processing layers

The Layers tab SHALL follow Display and offer one Add layer picker with a Skeleton group (Smoothing, Constraints), a separator, then a Hand mesh group of installed post-processing plugins. A pick SHALL go to its own section and show as a card with settings, a status badge, an on/off switch and a remove action. An added skeleton layer SHALL be greyed in the picker.

#### Scenario: Skeleton layers beside each other
- **WHEN** Smoothing is added and Constraints is picked
- **THEN** Constraints is added as a second card, at most one per place

#### Scenario: One hand mesh layer
- **WHEN** a hand mesh layer is chosen, whether or not any skeleton layer is selected
- **THEN** only one hand mesh layer runs at a time, and the picker names plugins without repeating "hand mesh"

#### Scenario: Card status
- **WHEN** a layer's card is shown
- **THEN** it carries a live status badge beside its on/off switch and remove action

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
- **THEN** both cards show, Smoothing first, both entries are greyed in the picker, and removing one card keeps the other and makes its picker entry available again

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Smoothing card
- **WHEN** Smoothing is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, the remove action after the switch, and a Color swatch

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Layers tab in an app's Hands dialog
- **THEN** it offers the same picker, cards and removal for that app's preset

### Requirement: Constraints layer card

The Add layer picker SHALL offer Constraints in its Skeleton group, and its card SHALL show six settings: Finger hinge, Joint limits, Spread limit, DIP follows PIP, Thumb hinges and Fingertip hold. A finished edit SHALL apply to the running layer without resetting tracked hands.

#### Scenario: Constraints in the picker
- **WHEN** the person opens Add layer on the Layers tab
- **THEN** Constraints is offered and picking it adds a card with the six settings at their defaults: Finger hinge 1, Joint limits on, Spread limit 20 degrees, DIP follows PIP 0.3, Thumb hinges on and Fingertip hold 1

## ADDED Requirements

### Requirement: Display names the last skeleton layer and offers Joint axes

While a skeleton layer is enabled, Display SHALL keep the provider's skeleton as the uncorrected row and show one corrected-skeleton row named after the last enabled skeleton layer in run order. While Constraints is enabled, Display SHALL also offer a Joint axes checkbox that draws each joint's frame as short x, y and z axes in the Hands preview. Joint axes SHALL be drawn in the preview only and SHALL NOT reach apps, recordings or presets.

#### Scenario: Both layers on
- **WHEN** Smoothing and Constraints are both enabled
- **THEN** the corrected row reads Constraints and Joint axes is offered

#### Scenario: Constraints removed
- **WHEN** the Constraints card is removed
- **THEN** the corrected row reads Smoothing and Joint axes is no longer offered

#### Scenario: Joint axes in the preview
- **WHEN** the person checks Joint axes while a hand is tracked
- **THEN** each of the hand's joints shows three short coloured axes in the preview, and an app running at the same time receives the same joints without them
