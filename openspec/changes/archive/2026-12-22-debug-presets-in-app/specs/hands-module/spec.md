## MODIFIED Requirements

### Requirement: Skeleton card order and collapsing cards

Skeleton cards SHALL stand in run order, and dragging one by its grip, or moving it with the grip's Up and Down keys, SHALL save the new run order in the preset. Visible reorder grips SHALL sit at the top center of their cards, level with the header row, without shifting the chevrons or titles horizontally. Every layer card SHALL collapse to its header, which keeps its status, switch and remove action, and SHALL stay collapsed for that layer across reloads and in every app's Hands dialog.

#### Scenario: Drag to reorder
- **WHEN** both skeleton cards show and the person drags Constraints by its grip above Smoothing
- **THEN** Constraints' card comes first, the preset saves Constraints then Smoothing, and the run applies Constraints first

#### Scenario: Reorder grip alignment
- **WHEN** more than one skeleton layer makes a grip available
- **THEN** each grip sits at its card's top center, level with the title, color, switch and remove action, and the chevrons and titles align with the layers that have no grip

#### Scenario: Layer title
- **WHEN** the Layers tab shows a layer card
- **THEN** its title is uppercase, semibold and muted like a Debug widget title, and a title too long for its row ends with an ellipsis before the grip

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

## ADDED Requirements

### Requirement: Layer card headers match Debug widget headers

A layer card's header SHALL keep its title, grip, color, switch and remove action on one row, as a Debug widget keeps its title, grip and remove action. The title SHALL read like a Debug widget title: uppercase, semibold, small and muted. A title too long for its row SHALL end with an ellipsis before the grip, and a state badge or Install SHALL take the row below while the grip shows.

#### Scenario: One row
- **WHEN** the Layers tab shows two skeleton cards
- **THEN** each card's chevron, title, grip, color, switch and remove action share one row, with the grip at the card's center

#### Scenario: Layer title
- **WHEN** the Layers tab shows a layer card
- **THEN** its title is uppercase, semibold and muted like a Debug widget title

#### Scenario: Long title
- **WHEN** a skeleton layer's name is too long for its row
- **THEN** the title ends with an ellipsis before the grip and nothing overlaps
