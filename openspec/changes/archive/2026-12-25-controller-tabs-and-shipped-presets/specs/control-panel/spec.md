## MODIFIED Requirements

### Requirement: Shared thin tab and search indicators

Text, activity, compact, icon and legacy tabs, not secondary tabs, SHALL use one rounded accent underline on the divider, 1px in whole device pixels. Search underlines SHALL use the same thickness. Selection changes SHALL animate consistently even without DOM IDs, entry and resize SHALL snap to the selected tab, and reduced motion SHALL disable transitions. Icon tab strips SHALL align their first visible icon and trailing action icon with equal optical insets, including after overflow changes.

#### Scenario: Consistent underline geometry
- **WHEN** tabs or search render on any core page
- **THEN** their indicator has the same 1-pixel height, colour, edge shape and divider alignment

#### Scenario: Compact icon edges
- **WHEN** tabs switch to icons or the visible overflow selection changes
- **THEN** leading and trailing icon frames remain equally inset using shared component geometry

#### Scenario: Same thickness at a fractional display scale

- **WHEN** the panel shows several tab bars at a fractional display scale such as 150% or 187.5%, each bar at its own sub-pixel position
- **THEN** every selected-tab underline covers the same whole number of device pixel rows, 1px rounded to the nearest device pixel: two at 150% and 187.5%, one at 100% and 125%

## ADDED Requirements

### Requirement: Secondary tabs switch the views of one section

The design system SHALL offer secondary tabs for a few views of one section, such as Left and Right: ARIA tabs drawn like the status bar's console tabs, with muted labels, the chosen one on a subtle filled pill, a soft fill on hover and keyboard focus, and no underline. Their order SHALL be the owner's and never dragged. Arrow keys SHALL choose the next or previous tab, and Home and End the first or last. The design gallery SHALL show them.

#### Scenario: Choose a secondary tab
- **WHEN** the person clicks a secondary tab or moves to it with an arrow key
- **THEN** that tab is selected on the filled pill with the primary text colour, the others are muted, and no underline shows

#### Scenario: Secondary tabs keep their order
- **WHEN** the person drags a secondary tab
- **THEN** the tabs keep the order their owner gave
