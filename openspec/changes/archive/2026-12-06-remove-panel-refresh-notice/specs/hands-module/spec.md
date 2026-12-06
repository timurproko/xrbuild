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
- **AND** progress follows one core contract for every plugin: the title counts the steps the plugin's plan declares, such as Install prerequisites (2/3), never backwards and never past the total, and names the current step below it; a plan without declared steps shows no counter, and no title shows a time or a percentage

#### Scenario: One picker for both layer kinds
- **WHEN** the person opens Add layer with correction modules and mesh plugins installed
- **THEN** the list shows Filters with Corrective skeleton, a separator, then Hand mesh with MANO and SOMA, and the button keeps reading Add layer

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Corrective skeleton card
- **WHEN** Corrective skeleton is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, the remove action after the switch, and a Color swatch
