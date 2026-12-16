## MODIFIED Requirements

### Requirement: The project list has one even gap

The project sidebar SHALL keep one gap, the card's inline inset, from the tab line to the first item, on both sides of the cards and below the last item, identically in the Active and Archive tabs. Where New project is present, it SHALL keep its existing styling and spacing in a footer below the scrollable list.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

#### Scenario: Projects overflow the sidebar

- **WHEN** the project list is taller than the available space and New project is present
- **THEN** New project stays visible at the bottom of the card while the list scrolls, with a subtle separator or fade when list content continues below its visible area
- **AND** the final project can be fully scrolled into view above New project, and the action follows the list controls in keyboard order
